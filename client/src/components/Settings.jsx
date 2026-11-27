import { useState } from 'react';
import {
  Cpu,
  GitPullRequest,
  History,
  KeyRound,
  PlayCircle,
  RefreshCw,
  SlidersHorizontal,
  Volume2,
  Waves,
} from 'lucide-react';
import ActivityLog from './ActivityLog.jsx';
import { TTS_PERSONAS } from '../lib/languages.js';
import { Badge, Card, ErrorBanner, SectionHeading, Spinner, Toggle } from './ui.jsx';
import { relativeTime } from '../lib/ui.js';

export default function Settings({
  health,
  voice,
  logs = [],
  logsLoading = false,
  onRefreshLogs,
  onRefreshHealth,
  onGithubImport,
  onTestCall,
  ttsPersona = 'female',
  onTtsPersonaChange,
}) {
  const [section, setSection] = useState('preferences');
  const [repo, setRepo] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const importIssues = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await onGithubImport(repo.trim()));
    } catch (caught) {
      setError(caught.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight text-ink">Settings</h1>
        <p className="mt-1 text-[12px] leading-5 text-muted">
          Voice, model and integrations. Secrets live only in <code className="text-body">server/.env</code>.
        </p>
      </header>

      <div className="inline-flex items-center gap-0.5 rounded-2xl border border-line bg-active/25 p-0.5">
        {[
          { id: 'preferences', label: 'Preferences', icon: SlidersHorizontal },
          { id: 'activity', label: 'Activity', icon: History },
        ].map((option) => {
          const Icon = option.icon;
          const active = section === option.id;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => setSection(option.id)}
              aria-pressed={active}
              className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] transition-colors duration-150 ${
                active ? 'bg-active/40 text-ink shadow-sm' : 'text-muted hover:text-body'
              }`}
            >
              <Icon className="size-3.5" aria-hidden="true" />
              {option.label}
            </button>
          );
        })}
      </div>

      {section === 'activity' ? (
        <ActivityLog logs={logs} loading={logsLoading} onRefresh={onRefreshLogs} />
      ) : (
        <>
      <Card className="p-4">
        <SectionHeading
          title="Voice"
          description="Natural neural speech from your own server, with the browser voice as an offline fallback."
          action={<Waves className="mt-1 size-4 text-accent-soft" aria-hidden="true" />}
        />

        <div className="flex flex-wrap gap-2">
          <Badge tone={voice.sttSupported ? 'good' : 'warn'}>
            {voice.sttSupported ? 'Speech-to-text available' : 'No mic support in this browser'}
          </Badge>
          <Badge tone={voice.ttsSupported ? 'good' : 'bad'}>
            {voice.ttsSupported ? 'Text-to-speech available' : 'No speech output'}
          </Badge>
        </div>

        <div className="mt-4 space-y-4">
          <Toggle
            label="Speak agent replies"
            hint="Reads each answer aloud with the selected neural voice."
            checked={voice.autoSpeak}
            onChange={voice.setAutoSpeak}
            disabled={!voice.ttsSupported}
          />

          <label className="block">
            <span className="mb-1 block text-xs text-muted">Offline fallback voice</span>
            <select
              value={voice.voiceName}
              onChange={(event) => voice.setVoiceName(event.target.value)}
              disabled={!voice.ttsSupported || voice.voices.length === 0}
              className="w-full rounded-2xl border border-line bg-active/25 px-3 py-2 text-[12px] text-body transition-colors duration-300 focus:border-line-strong focus:outline-none disabled:opacity-50"
            >
              <option value="">Automatic</option>
              {voice.voices.map((candidate) => (
                <option key={candidate.name} value={candidate.name}>
                  {candidate.name} ({candidate.lang})
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs text-muted">
              Neural voice persona
            </span>
            <select
              value={ttsPersona}
              onChange={(event) => onTtsPersonaChange?.(event.target.value)}
              className="w-full rounded-2xl border border-line bg-active/25 px-3 py-2 text-[12px] text-body transition-colors duration-300 focus:border-line-strong focus:outline-none"
            >
              {TTS_PERSONAS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label} — {option.hint}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] leading-4 text-muted">
              Natural neural speech from <code className="text-body">/api/tts</code>
              (Pallavi / Valluvar for Tamil, Neerja / Prabhat for English). The browser voice is used
              only when the server is unreachable.
            </p>
            {voice.ttsError ? (
              <p className="mt-1 text-[11px] text-ink">{voice.ttsError}</p>
            ) : null}
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!voice.ttsSupported}
              onClick={() => voice.speak('SILAN voice check. Your schedule is up to date.')}
              className="tap inline-flex items-center gap-1.5 rounded-2xl border border-line bg-active/25 px-3 py-1.5 text-[12px] text-body transition-colors duration-150 hover:border-line-strong hover:bg-active/40 disabled:opacity-40"
            >
              <PlayCircle className="size-4" aria-hidden="true" />
              Test voice
            </button>
            <button
              type="button"
              onClick={voice.stopSpeaking}
              disabled={!voice.speaking}
              className="tap inline-flex items-center gap-1.5 rounded-2xl border border-line px-3 py-1.5 text-[12px] text-muted transition-colors duration-150 hover:text-ink disabled:opacity-40"
            >
              Stop speaking
            </button>
            {onTestCall ? (
              <button
                type="button"
                onClick={onTestCall}
                className="tap inline-flex items-center gap-1.5 rounded-2xl border border-line px-3 py-1.5 text-[12px] text-muted transition-colors duration-150 hover:text-ink"
              >
                Preview call card
              </button>
            ) : null}
          </div>

          {!voice.sttSupported ? (
            <p className="text-xs leading-5 text-muted">
              This browser (typically iOS Safari) does not expose <code>SpeechRecognition</code>, so the
              microphone is hidden. Typing and spoken replies keep working, and the mic appears
              automatically on Chrome, Edge and Brave.
            </p>
          ) : null}
        </div>
      </Card>

      <Card className="p-4">
        <SectionHeading
          title="Model"
          description="Gemini routes your request; tools always run on this machine."
          action={<Cpu className="mt-1 size-4 text-accent-soft" aria-hidden="true" />}
        />

        <dl className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-[11px] text-muted">Active model</dt>
            <dd className="mt-0.5 font-mono text-sm text-ink">{health?.model ?? 'unknown'}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-muted">Provider</dt>
            <dd className="mt-0.5 text-sm text-body">{health?.provider ?? 'gemini'}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-[11px] text-muted">Fallback chain</dt>
            <dd className="mt-1 flex flex-wrap gap-1.5">
              {(health?.modelFallbacks ?? []).length ? (
                health.modelFallbacks.map((name) => (
                  <span
                    key={name}
                    className="rounded-md border border-line bg-raised px-1.5 py-0.5 font-mono text-[11px] text-muted"
                  >
                    {name}
                  </span>
                ))
              ) : (
                <span className="text-xs text-muted">none</span>
              )}
            </dd>
          </div>
        </dl>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Badge tone={health?.geminiKeyConfigured ? 'good' : 'bad'}>
            <KeyRound className="size-3" aria-hidden="true" />
            {health?.geminiKeyConfigured ? 'GEMINI_API_KEY set' : 'GEMINI_API_KEY missing'}
          </Badge>
          <Badge tone={health?.githubPatConfigured ? 'good' : 'neutral'}>
            {health?.githubPatConfigured ? 'GITHUB_PAT set' : 'GITHUB_PAT empty'}
          </Badge>
          <Badge tone={health?.database === 'ok' ? 'good' : 'bad'}>
            SQLite {health?.database ?? 'unknown'}
          </Badge>
          <button
            type="button"
            onClick={onRefreshHealth}
            className="tap inline-flex items-center gap-1.5 rounded-2xl border border-line px-2.5 py-1 text-[11px] text-muted transition-colors duration-150 hover:text-ink"
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Recheck
          </button>
        </div>

        {health ? (
          <p className="mt-3 break-all text-[11px] text-line-strong">
            {health.dbPath} · uptime {health.uptimeSeconds}s · checked {relativeTime(health.time)}
          </p>
        ) : null}
      </Card>

      <Card className="p-4">
        <SectionHeading
          title="GitHub issues"
          description="Sync open issues into your task list. Leave the repo empty to sync everything assigned to your GITHUB_PAT account."
          action={<GitPullRequest className="mt-1 size-4 text-muted" aria-hidden="true" />}
        />

        <ErrorBanner message={error} onDismiss={() => setError(null)} />

        <form onSubmit={importIssues} className="flex flex-col gap-2 sm:flex-row">
          <input
            value={repo}
            onChange={(event) => setRepo(event.target.value)}
            placeholder="owner/repo (optional)"
            aria-label="Repository to sync, owner/repo"
            className="flex-1 rounded-2xl border border-line bg-active/25 px-3 py-2 font-mono text-[12px] text-body placeholder:text-line-strong transition-colors duration-300 focus:border-line-strong focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy}
            className="tap inline-flex items-center justify-center gap-1.5 cta rounded-2xl px-3 py-2 text-[12px] font-semibold disabled:opacity-40 disabled:shadow-none"
          >
            {busy ? <Spinner className="size-4" /> : <GitPullRequest className="size-4" aria-hidden="true" />}
            {busy ? 'Syncing' : 'Sync GitHub Issues'}
          </button>
        </form>

        {result ? (
          <div className="mt-3 rounded-lg border border-good/30 bg-surface px-3 py-2 text-xs text-ink">
            <p>
              Imported {result.imported} new issue{result.imported === 1 ? '' : 's'}
              {result.scope === 'repo'
                ? ` from ${result.repo}`
                : ` assigned to @${result.account ?? 'you'}`}
              {result.skipped ? ` · ${result.skipped} already synced` : ''}
            </p>
            {result.truncated ? (
              <p className="mt-1 text-ink">Only the first 100 open issues were checked.</p>
            ) : null}
            {result.tasks?.length ? (
              <ul className="mt-1 space-y-0.5 font-mono text-[11px] leading-4 opacity-80">
                {result.tasks.slice(0, 5).map((task) => (
                  <li key={task.id} className="truncate">
                    #{task.id} {task.title}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {!health?.githubPatConfigured ? (
          <p className="mt-3 text-xs leading-5 text-muted">
            Add <code className="text-body">GITHUB_PAT</code> to{' '}
            <code className="text-body">server/.env</code> (a classic token with <code>repo</code> or{' '}
            <code>public_repo</code> scope) and restart the server to enable this.
          </p>
        ) : null}
      </Card>

      <Card className="p-4">
        <SectionHeading title="About" description="SILAN — autonomous task and daily execution agent." />
        <ul className="space-y-1 text-xs text-muted">
          <li>Tasks, schedules and audit logs stay in local SQLite on this machine.</li>
          <li>Microphone audio is transcribed by the browser, not by a paid speech API.</li>
          <li>API keys are read only by the Express server and never reach this page.</li>
          <li>Install the PWA from the browser menu to use SILAN full-screen on Android or iOS.</li>
        </ul>
        <div className="mt-3 flex items-center gap-2 text-[11px] text-line-strong">
          <Volume2 className="size-3.5" aria-hidden="true" />
          {voice.speaking ? 'Speaking now' : 'Idle'}
        </div>
      </Card>
        </>
      )}
    </div>
  );
}
