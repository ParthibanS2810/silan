#!/usr/bin/env bash
# SILAN launcher — backend + Vite + Cloudflare quick tunnel in one terminal.
#
#   ./start.sh              # full stack + public trycloudflare.com URL
#   ./start.sh --no-tunnel  # local only (http://127.0.0.1:5173)
#
# One Ctrl+C stops all three processes. Ports can be overridden with
# SERVER_PORT / CLIENT_PORT for parallel testing.
set -uo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR" || exit 1

SERVER_PORT="${SERVER_PORT:-5000}"
CLIENT_PORT="${CLIENT_PORT:-5173}"
TUNNEL_MODE=1

for arg in "$@"; do
  case "$arg" in
    --no-tunnel) TUNNEL_MODE=0 ;;
    -h | --help)
      printf 'usage: ./start.sh [--no-tunnel]\n'
      exit 0
      ;;
    *)
      printf 'unknown option: %s\n' "$arg" >&2
      exit 1
      ;;
  esac
done

LOG_DIR="$ROOT_DIR/.logs"
mkdir -p "$LOG_DIR"
SERVER_HEALTH="http://127.0.0.1:${SERVER_PORT}/api/tts/voices"
CLIENT_URL="http://127.0.0.1:${CLIENT_PORT}"

SERVER_PID=""
CLIENT_PID=""
TUNNEL_URL=""

log() { printf '\033[38;5;209m▸ %s\033[0m\n' "$*"; }
ok() { printf '\033[38;5;114m✓ %s\033[0m\n' "$*"; }
warn() { printf '\033[38;5;214m! %s\033[0m\n' "$*"; }
fail() { printf '\033[38;5;203m✗ %s\033[0m\n' "$*" >&2; }

cleanup() {
  status=$?
  trap - EXIT INT TERM

  printf '\n'
  log "shutting down SILAN"
  if [ -n "$CLIENT_PID" ] && kill -0 "$CLIENT_PID" 2>/dev/null; then
    kill "$CLIENT_PID" 2>/dev/null || true
  fi
  if [ -n "$SERVER_PID" ] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill "$SERVER_PID" 2>/dev/null || true
  fi
  pkill -f "cloudflared tunnel --url http://127.0.0.1:${CLIENT_PORT}" 2>/dev/null || true
  fuser -k "${SERVER_PORT}/tcp" "${CLIENT_PORT}/tcp" 2>/dev/null || true
  wait 2>/dev/null || true

  ok "all processes stopped"
  exit "$status"
}
trap cleanup EXIT INT TERM

if ! command -v fuser >/dev/null 2>&1; then
  warn "fuser not found — stale ports may need killing by hand"
fi

log "freeing ports ${SERVER_PORT} and ${CLIENT_PORT}"
fuser -k "${SERVER_PORT}/tcp" "${CLIENT_PORT}/tcp" 2>/dev/null || true
sleep 0.5

# ---------------------------------------------------------------- backend
log "starting backend (server/)"
(
  cd "$ROOT_DIR/server" || exit 1
  PORT="$SERVER_PORT" npm start
) >"$LOG_DIR/server.log" 2>&1 &
SERVER_PID=$!

ready=0
for _ in $(seq 1 40); do
  if curl -sf --max-time 2 "$SERVER_HEALTH" >/dev/null 2>&1; then
    ready=1
    break
  fi
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    break
  fi
  sleep 1
done

if [ "$ready" -ne 1 ]; then
  fail "backend did not become healthy at ${SERVER_HEALTH}"
  tail -n 25 "$LOG_DIR/server.log" 2>/dev/null
  exit 1
fi
ok "backend healthy on http://127.0.0.1:${SERVER_PORT}"

# ----------------------------------------------------------------- client
log "starting client (client/)"
VITE_ARGS=(--port "$CLIENT_PORT" --strictPort)
if [ "${SILAN_VITE_BYPASS_LOCK:-0}" = "1" ]; then
  # Only needed when another Vite instance for this project is already running.
  VITE_ARGS+=(--bypass-lock)
fi
(
  cd "$ROOT_DIR/client" || exit 1
  npm run dev -- "${VITE_ARGS[@]}"
) >"$LOG_DIR/client.log" 2>&1 &
CLIENT_PID=$!

client_ready=0
for _ in $(seq 1 40); do
  if curl -sf --max-time 2 "$CLIENT_URL" >/dev/null 2>&1; then
    client_ready=1
    break
  fi
  if ! kill -0 "$CLIENT_PID" 2>/dev/null; then
    break
  fi
  sleep 1
done

if [ "$client_ready" -ne 1 ]; then
  fail "client did not start on ${CLIENT_URL}"
  tail -n 25 "$LOG_DIR/client.log" 2>/dev/null
  exit 1
fi
ok "client on ${CLIENT_URL}"

# ----------------------------------------------------------------- tunnel
if [ "$TUNNEL_MODE" -eq 0 ]; then
  ok "tunnel disabled (--no-tunnel)"
  printf '  open %s\n' "$CLIENT_URL"
  wait "$CLIENT_PID"
  exit 0
fi

if ! command -v cloudflared >/dev/null 2>&1; then
  fail "cloudflared is not installed"
  printf '  install it, or run: ./start.sh --no-tunnel\n' >&2
  exit 1
fi

log "opening Cloudflare quick tunnel — Ctrl+C stops everything"
cloudflared tunnel --url "$CLIENT_URL" --no-autoupdate 2>&1 |
  tee -a "$LOG_DIR/tunnel.log" |
  while IFS= read -r line; do
    printf '%s\n' "$line"
    case "$line" in
      *trycloudflare.com*)
        candidate="$(printf '%s' "$line" | grep -Eo 'https://[A-Za-z0-9.-]+\.trycloudflare\.com' | head -n1)"
        if [ -n "$candidate" ] && [ "$candidate" != "$TUNNEL_URL" ]; then
          TUNNEL_URL="$candidate"
          printf '\n  \033[1;38;5;114mSILAN is live:  %s\033[0m\n\n' "$TUNNEL_URL"
        fi
        ;;
    esac
  done
