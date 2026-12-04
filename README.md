# SILAN — KAREN Mark II

<img src="client/public/favicon.svg" width="96" height="96" alt="SILAN emblem — angular geometric spider-Tamil mark" />

**Autonomous Voice-First Personal Task & Execution Agent PWA (Next-Generation Evolution of [Project-Karen — Mark I](https://github.com/ParthibanS2810/Project-Karen))**

*Every thread. Every task. Connected.*

SILAN (**KAREN Mark II**) evolves the original local-first **KAREN Mark I** desktop companion into an autonomous, tool-executing personal productivity OS. It turns messy natural language — typed or spoken, in English, Tamil (Colloquial, Madurai, Tanglish, Formal, Classical), or Indic languages — into real, validated changes in a local SQLite database: tasks created, priorities re-ranked, days scheduled conflict-free, GitHub issues synced, and a spoken briefing read back in a natural neural voice.

It is not a chatbot with a to-do list attached. The language model never writes SQL, shell or JavaScript. It can only call **nine validated tools**, each of which checks its arguments before touching SQLite.

---

## Evolution: KAREN Mark I → Mark II (SILAN)

| Generation | Focus | Core Stack |
| :--- | :--- | :--- |
| **[Mark I (`Project-Karen`)](https://github.com/ParthibanS2810/Project-Karen)** | Local-first desktop companion, 3D ice-hologram HUD, live CPU/GPU/Battery telemetry, persistent fact memory, app launcher, local Whisper + Piper/Edge Tamil voice | Electron · Three.js · FastAPI · Ollama · Faster-Whisper · Piper ONNX |
| **Mark II (`SILAN`)** | Autonomous multi-intent task execution, conflict-free daily planner, 9 validated LLM tools, multi-register Tamil/Indic voice, GitHub issue sync & `.ics` calendar export | React 19 · Vite · Tailwind v4 · Express 5 · SQLite · Gemini Tool Calling · `msedge-tts` |

---

## Architecture

```mermaid
flowchart LR
  subgraph Browser["React + Vite + Tailwind PWA"]
    UI["Workspace · Tasks · Planner · GitHub · Settings"]
    STT["Web Speech STT<br/>continuous · 3.5s pause buffer"]
    TTS["Neural TTS player<br/>audio.playbackRate = 1.0"]
  end

  subgraph Server["Express (0.0.0.0:5000)"]
    AGENT["Gemini tool loop<br/>max 6 iterations"]
    TOOLS["9 validated tools"]
    GH["GitHub sync<br/>dedupe by source_ref"]
    DB[("SQLite<br/>silan.db")]
  end

  subgraph External["External services"]
    GEM["Google Gemini<br/>2.5-flash + fallback chain"]
    EDGE["Microsoft Edge voices<br/>msedge-tts · no API key"]
    GITHUB["GitHub REST API<br/>read/write via PAT"]
  end

  STT --> UI
  UI -- "/api/agent/chat" --> AGENT
  UI -- "/api/tts" --> EDGE
  TTS --> UI
  AGENT -- "functionDeclarations" --> GEM
  GEM -- "functionCalls" --> AGENT
  AGENT --> TOOLS
  TOOLS --> DB
  GH --> GITHUB
  GH --> DB
  UI -- "/api/schedule/export.ics" --> DB
```

```
voice / text ──▶ Gemini (tool calling) ──▶ validated tool ──▶ SQLite
                                              │
                                              ├─▶ agent_logs (audit trail)
                                              └─▶ reply + fresh tasks/schedule ──▶ UI + neural speech
```

**Stack:** React 19 · Vite 8 · Tailwind v4 · Express 5 · better-sqlite3 · `@google/genai` · `msedge-tts`

**Design:** dual-theme (Abyssal Dark / Mist White) steel-abyssal neumorphic system, Plus Jakarta Sans + JetBrains Mono, spring-based motion with staggered entrances.

---

## Key capabilities

### Conversation is execution
- **Multi-intent commands** — "Finish project, study 2 hours, 3 PM meeting, submit assignment tomorrow. Plan my day." becomes four `createTask` calls plus a `generateDailyPlan`, in one turn.
- **Conflict-free scheduling** — pending tasks are slotted into hourly blocks; `deep-work` mode runs long blocks with no breaks, `balanced` mode inserts breaks.
- **Prioritisation and intelligence** — `prioritizeTasks` re-ranks by urgency and deadline proximity; the Workspace shows a *Daily Focus* guard for overdue work, unscheduled GitHub issues and an overloaded day, with one-click **Auto-Rebalance Day**.

### Two languages, deliberately decoupled
| Control | Governs | Options |
| --- | --- | --- |
| **Reply language** | What you hear/read back | `auto`, `en`, `ta`, `hi`, `ml`, `te` |
| **Tamil register** | The Tamil *used in the reply* | Colloquial · Madurai · Tanglish · Formal · Classical |
| **Board task language** | Task titles, descriptions, plan labels stored in SQLite | `en` (default) · `ta` · `te` |

`auto` resolves from the **script of your actual message** before the model is called: an English prompt gets 100% English with Tamil/Tanglish explicitly banned, a Tamil prompt gets Tamil in your chosen register. You can chat in Madurai slang while your stored task titles stay clean English.

### Voice, both directions
- **Input:** browser `SpeechRecognition` with `continuous = true`, one reused engine instance, accumulated finals + interim, and a 3.5 s silence debounce. Partial words stream into the visible textarea, so the mic stopping never blanks your sentence. On browsers without recognition (iOS Safari) the mic is hidden and typing/TTS still work.
- **Output:** natural neural speech via `POST /api/tts` using free Microsoft Edge voices — `en-IN-NeerjaNeural` / `en-IN-PrabhatNeural`, `ta-IN-PallaviNeural` / `ta-IN-ValluvarNeural`, `te-IN-ShrutiNeural`, `hi-IN-SwaraNeural`, `ml-IN-SobhanaNeural`. Markdown is stripped before synthesis, prosody is paced at `-5%` / `-1Hz`, and Tamil text always routes to a Tamil voice even if `language` says otherwise. The browser voice is used only when the server is unreachable — and that fallback is announced, never silent.

### GitHub and calendar, without leaving the app
- **Live issue inspector** — `checkGitHubIssues` agent tool and a dedicated GitHub view: open/closed pills, `#number`, comment counts, and every card links to the exact issue in a new tab.
- **Deduplicated import** — issues become tasks with the issue URL stored in `tasks.source_ref`; re-syncing the same repo never creates duplicates. Omit the repo to sync everything assigned to the PAT account.
- **Calendar** — one-click `.ics` export (RFC 5545) and per-block Google Calendar deep links with prefilled local start/end times.

---

## The nine agent tools

| Tool | Purpose |
| --- | --- |
| `createTask` | Insert a task (title, priority, due date, estimate) |
| `getTasks` | Read tasks with status/priority filters |
| `updateTask` | Patch selected fields on an existing task |
| `deleteTask` | Remove a task (cascade to its schedule blocks) |
| `completeTask` | Mark done |
| `prioritizeTasks` | Re-tier pending work by urgency + deadline proximity |
| `generateDailyPlan` | Write conflict-free hourly blocks into `daily_schedule` |
| `checkGitHubIssues` | Live GitHub open/closed counts, comment counts, latest comment snippets |
| `getProductivitySummary` | Completion rate, overdue count, high-priority load |

Every execution is written to `agent_logs` (prompt, tool, args, result, provider) and is visible under **Settings → Activity**.

---

## Project structure

```text
silan/
├── start.sh                    # one-command launcher (backend + Vite + tunnel)
├── README.md
├── LICENSE
├── PRD.md                      # original design document
├── server/
│   ├── index.js                # Express entrypoint, binds 0.0.0.0:5000
│   ├── .env.example
│   ├── db/database.js          # SQLite schema + additive migrations
│   ├── services/
│   │   ├── llmAgent.js         # Gemini tool loop, language purity, audit logging
│   │   └── githubApi.js        # GitHub REST access + pagination
│   ├── tools/
│   │   ├── taskTools.js        # 8 task tools + registry + executeTool
│   │   ├── githubTools.js      # checkGitHubIssues
│   │   └── toolErrors.js       # shared validation errors
│   └── routes/
│       ├── agentRoutes.js      # POST /api/agent/chat, GET /api/logs
│       ├── taskRoutes.js       # /api/tasks CRUD
│       ├── scheduleRoutes.js   # /api/schedule, .ics, GitHub sync/issues, watchdog
│       └── ttsRoutes.js        # POST /api/tts, GET /api/tts/voices
└── client/
    ├── index.html              # PWA meta + Plus Jakarta Sans / JetBrains Mono
    ├── vite.config.js          # Tailwind, host: true, /api proxy → :5000
    ├── public/manifest.webmanifest
    └── src/
        ├── App.jsx             # layout, routing, shared state
        ├── components/         # Workspace, TaskBoard, DailyPlanner, GitHubRail, …
        ├── hooks/useVoice.js   # STT + neural TTS with offline fallback
        └── lib/                # api client, language metadata, formatting
```

---

## Quick start

**Prerequisites:** Node.js 20+ (tested on Node 26), npm, and optionally `cloudflared` for the public tunnel.

```bash
git clone https://github.com/ParthibanS2810/silan.git
cd silan

# 1. Backend dependencies
cd server && npm install
cp .env.example .env          # then fill in GEMINI_API_KEY (and GITHUB_PAT)
cd ..

# 2. Frontend dependencies
cd client && npm install
cd ..

# 3. Run everything
./start.sh                    # backend + Vite + trycloudflare public URL
# or
./start.sh --no-tunnel        # local only → http://127.0.0.1:5173
```

`start.sh` frees ports `5000`/`5173`, waits for `/api/tts/voices` to answer healthy, starts the Vite dev server, and prints the live `https://….trycloudflare.com` URL. One `Ctrl+C` stops all three processes.

Open `http://127.0.0.1:5173` (or the tunnel URL on your phone) and use "Add to Home Screen" to install the PWA.

### Environment variables (`server/.env`)

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `PORT` | no | `5000` | Express port (Vite proxies `/api` here) |
| `GEMINI_API_KEY` | **yes** | — | Google Gemini key; chat returns `503` without it |
| `GITHUB_PAT` | no | — | Classic token with `repo` / `public_repo`; enables sync and the issue inspector |
| `GEMINI_MODEL` | no | `gemini-2.5-flash` | Overrides the head of the model fallback chain |
| `SILAN_DB_PATH` | no | `server/db/silan.db` | Alternative SQLite file (useful for tests) |

The model chain falls back automatically (`gemini-2.5-flash → 3.8-flash → 3.5-flash-lite → 3.1-flash-lite → 2.5-flash-lite`) when a model is retired or overloaded — but only *before* a tool has run, so a retry can never duplicate your tasks.

---

## API surface

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/agent/chat` | `{message, replyLanguage?, tamilStyle?, taskLanguage?}` → reply, tool calls, tasks, schedule |
| `GET` | `/api/logs` | Latest 50 tool executions |
| `GET` `POST` | `/api/tasks` | List / create |
| `PATCH` `DELETE` | `/api/tasks/:id` | Update / delete |
| `POST` | `/api/tasks/:id/complete` | Mark done |
| `GET` | `/api/schedule?date=` | Blocks for a day |
| `GET` | `/api/schedule/export.ics?date=` | RFC 5545 calendar download |
| `POST` | `/api/integrations/github` | `{repo?, token?}` → save GitHub connection |
| `POST` | `/api/integrations/github/import` | `{repo?}` → import open issues (deduped) |
| `GET` | `/api/integrations/github/issues` | Live issues for the GitHub view |
| `GET` | `/api/agent/watchdog` | Overdue / idle tasks for the proactive call card |
| `POST` | `/api/tts` | `{text, language?, voice?}` → `audio/mpeg` |
| `GET` | `/api/tts/voices` | Persona → voice mapping |
| `GET` `POST` | `/api/integrations` · `/api/integrations/email` | Connected accounts: email, ICS feed, reminder lead time |
| `GET` `POST` | `/api/meetings` | Upcoming meetings with join links |
| `GET` | `/api/health` | Model, key presence, DB path, uptime |

---

## Security & privacy

- `server/.env`, `*.db`, `*.db-wal`, `*.db-shm`, `.logs/`, `node_modules/` and `dist/` are git-ignored; the repo history contains no credentials.
- API keys are read **only** by the Express process. They are never sent to the browser.
- The model cannot execute raw SQL or shell. Tool arguments are validated (types, enums, real calendar dates, positive ids) before any query runs.
- All tasks, schedules and audit logs live in a local SQLite file. Only the prompt text you send goes to Gemini; only the text you speak goes to Edge TTS.
- `POST /api/agent/chat` is intentionally **not** idempotent-safe to auto-retry — tools may have already run. The UI submits single-flight and never retries automatically.

---

## Deployment (split: Cloudflare Pages + Node backend)

The frontend and API can live on different hosts. Locally nothing changes — Vite proxies `/api` to `:5000`.

**Frontend (Cloudflare Pages)**
- Build command `npm run build`, output `dist/` (root `client/`).
- Set `VITE_API_BASE_URL=https://your-backend.example.com` (no trailing slash required) so every `apiUrl()` call targets the API. Leave it empty for same-origin/dev.
- `client/public/_redirects` (`/* /index.html 200`) is copied into the build, so SPA routes resolve.

**Backend (any Node host)**
- Start `npm start` in `server/`; it listens on `process.env.PORT || 5000`.
- Set `CORS_ORIGIN=https://your-site.pages.dev` (comma-separated for several origins). Unset reflects any origin, which is what local dev and tunnels rely on.
- `GEMINI_API_KEY` is required; `GITHUB_PAT` is optional.

---

## License

MIT © 2026 S. Parthiban — see [LICENSE](./LICENSE).
