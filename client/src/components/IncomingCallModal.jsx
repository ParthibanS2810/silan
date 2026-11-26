import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, BellRing, CheckCheck, Clock, PhoneOff } from 'lucide-react';
import BrandEmblem from './BrandEmblem.jsx';
import { Spinner } from './ui.jsx';
import { api } from '../lib/api.js';
import { relativeTime } from '../lib/ui.js';

const POLL_MS = 60_000;
const SNOOZE_MS = 30 * 60_000;

/** Two-tone ring built with the Web Audio API — no audio file, no dependency. */
function startRingtone() {
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return () => {};

  let context;
  try {
    context = new AudioCtor();
  } catch {
    return () => {};
  }

  const gain = context.createGain();
  gain.gain.value = 0;
  gain.connect(context.destination);

  const tone = (frequency, at, duration) => {
    const oscillator = context.createOscillator();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    oscillator.connect(gain);
    oscillator.start(at);
    oscillator.stop(at + duration);
  };

  const now = context.currentTime;
  for (let ring = 0; ring < 2; ring += 1) {
    const base = now + ring * 1.1;
    tone(880, base, 0.35);
    tone(660, base + 0.4, 0.35);
  }

  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(0.11, now + 0.06);
  gain.gain.setValueAtTime(0.11, now + 1.9);
  gain.gain.linearRampToValueAtTime(0, now + 2.05);

  // Autoplay policies can leave the context suspended until a gesture.
  context.resume?.().catch(() => {});
  const closeTimer = setTimeout(() => {
    context.close?.().catch(() => {});
  }, 2600);

  return () => {
    clearTimeout(closeTimer);
    context.close?.().catch(() => {});
  };
}

export default function IncomingCallModal({ testSignal, voice, onCompleteTask }) {
  const [alerts, setAlerts] = useState([]);
  const [counts, setCounts] = useState(null);
  const [checkedAt, setCheckedAt] = useState(null);
  const [pollError, setPollError] = useState(null);
  const [dismissedSignature, setDismissedSignature] = useState('');
  const [snoozed, setSnoozed] = useState(false);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(null);

  const snoozeTimer = useRef(null);
  // `voice` changes identity when it starts/stops speaking; keep a stable ref so
  // the ring/speak effect below only fires when the call actually appears.
  const speakRef = useRef(voice.speakIfEnabled);

  useEffect(() => {
    speakRef.current = voice.speakIfEnabled;
  }, [voice.speakIfEnabled]);

  const refresh = useCallback(async () => {
    try {
      const data = await api.watchdog();
      setAlerts(data.alerts ?? []);
      setCounts(data.counts ?? null);
      setCheckedAt(data.checkedAt ?? null);
      setPollError(null);
    } catch (error) {
      setPollError(error.message);
    }
  }, []);

  // Poll the watchdog every 60 s — the agent "calls" you when work slips.
  useEffect(() => {
    let alive = true;
    const tick = () => {
      if (alive) refresh();
    };
    tick();
    const id = setInterval(tick, POLL_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [refresh]);

  useEffect(() => {
    if (!testSignal) return;
    setPreview(true);
    setActionError(null);
    refresh();
  }, [testSignal, refresh]);

  useEffect(() => () => clearTimeout(snoozeTimer.current), []);

  const signature = alerts.map((alert) => `${alert.taskId}:${alert.level}:${alert.message}`).join('|');
  const primary = alerts[0] ?? null;
  const shouldShow = preview || (Boolean(primary) && signature !== dismissedSignature && !snoozed);

  // Ring + speak when the call card appears.
  useEffect(() => {
    if (!shouldShow) return undefined;
    const stop = startRingtone();
    const reminder = preview
      ? (primary?.message ?? 'SILAN here. Nothing is overdue, and your schedule is up to date.')
      : primary?.message;
    if (reminder) speakRef.current(reminder);
    return stop;
  }, [shouldShow, preview, primary?.message]);

  if (!shouldShow) return null;

  const close = () => {
    setPreview(false);
    setDismissedSignature(signature);
  };

  const markDone = async () => {
    if (!primary) return close();
    setBusy(true);
    setActionError(null);
    try {
      await onCompleteTask(primary.taskId);
      setDismissedSignature(signature);
      setPreview(false);
      await refresh();
    } catch (error) {
      setActionError(error.message);
    } finally {
      setBusy(false);
    }
  };

  const snooze = () => {
    setSnoozed(true);
    setPreview(false);
    clearTimeout(snoozeTimer.current);
    snoozeTimer.current = setTimeout(() => setSnoozed(false), SNOOZE_MS);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Incoming call from SILAN"
        className="glass w-full max-w-sm animate-rise rounded-3xl p-4 shadow-2xl sm:p-5"
      >
        <div className="flex items-center gap-3">
          <span className="relative inline-flex size-11 items-center justify-center rounded-full bg-amethyst/15 animate-ring">
            <BrandEmblem className="size-7" glow={false} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink">SILAN</p>
            <p className="text-xs text-muted">
              {preview ? 'Agent call · test' : 'Agent call · watchdog'}
              {counts ? ` · ${counts.overdue} overdue, ${counts.idle} idle` : ''}
            </p>
          </div>
          <BellRing className="size-5 shrink-0 text-accent-soft" aria-hidden="true" />
        </div>

        <div className="mt-3 rounded-2xl border border-white/[0.07] bg-black/25 p-3">
          {primary ? (
            <>
              <p className="text-sm text-body">{primary.message}</p>
              <ul className="mt-2 space-y-1">
                {alerts.slice(1, 4).map((alert) => (
                  <li key={`${alert.taskId}-${alert.message}`} className="flex items-start gap-1.5 text-[11px] text-muted">
                    <AlertTriangle className="mt-0.5 size-3 shrink-0 text-warn" aria-hidden="true" />
                    <span className="line-clamp-2">{alert.message}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-sm text-body">
              Nothing is overdue and no task has gone quiet. This is what a proactive check-in looks
              like.
            </p>
          )}

          {checkedAt ? (
            <p className="mt-2 text-[10px] text-line-strong">checked {relativeTime(checkedAt)}</p>
          ) : null}
          {pollError ? <p className="mt-2 text-[11px] text-warn">Watchdog: {pollError}</p> : null}
          {actionError ? <p className="mt-2 text-[11px] text-bad">{actionError}</p> : null}
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={markDone}
            disabled={busy || !primary}
            className="tap inline-flex flex-col items-center justify-center gap-1 rounded-2xl border border-good/35 bg-good/10 py-2 text-[10px] font-medium text-good transition-all duration-300 hover:bg-good/20 disabled:opacity-40"
          >
            {busy ? <Spinner className="size-4" /> : <CheckCheck className="size-4" aria-hidden="true" />}
            Mark done
          </button>
          <button
            type="button"
            onClick={snooze}
            className="tap inline-flex flex-col items-center justify-center gap-1 rounded-2xl border border-white/[0.08] bg-white/[0.03] py-2 text-[10px] font-medium text-body transition-all duration-300 hover:bg-white/[0.07]"
          >
            <Clock className="size-4" aria-hidden="true" />
            Snooze 30m
          </button>
          <button
            type="button"
            onClick={close}
            className="tap inline-flex flex-col items-center justify-center gap-1 rounded-2xl border border-white/[0.08] bg-white/[0.03] py-2 text-[10px] font-medium text-muted transition-all duration-300 hover:text-ink"
          >
            <PhoneOff className="size-4" aria-hidden="true" />
            Dismiss
          </button>
        </div>

        <p className="mt-2 text-center text-[10px] text-line-strong">
          Watchdog re-checks every 60 seconds.
        </p>
      </div>
    </div>
  );
}
