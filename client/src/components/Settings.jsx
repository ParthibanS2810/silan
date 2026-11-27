import { useState } from 'react';
import {
  Bell,
  Cpu,
  ExternalLink,
  GitPullRequest,
  History,
  KeyRound,
  Mail,
  PlayCircle,
  RefreshCw,
  SlidersHorizontal,
  Volume2,
  Waves,
} from 'lucide-react';
import ActivityLog from './ActivityLog.jsx';
import { TTS_PERSONAS } from '../lib/languages.js';
import { getGithubPat, getGeminiKey, setGeminiKey, setGithubPat, setUserName } from '../lib/profile.js';
import { Badge, Card, ErrorBanner, SectionHeading, Spinner, Toggle } from './ui.jsx';
import { relativeTime } from '../lib/ui.js';


/** Local date key for a SQLite UTC timestamp. */
function localDayKey(value) {
  if (!value) return '';
  const iso = String(value).replace(' ', 'T');
  const date = new Date(iso.endsWith('Z') ? iso : `${iso}Z`);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function ActivityCharts({ logs = [] }) {
  const rows = Array.isArray(logs) ? logs.filter(Boolean) : [];
  const toolCounts = new Map();
  for (const log of rows) {
    const name = log?.tool_name ?? 'unknown';
    toolCounts.set(name, (toolCounts.get(name) ?? 0) + 1);
  }
  const top = [...toolCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const maxTool = Math.max(1, ...top.map(([, count]) => count));

  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - index));
    const key = localDayKey(date.toISOString());
    return {
      key,
      label: date.toLocaleDateString([], { weekday: 'short' }).slice(0, 1),
      count: rows.filter((log) => localDayKey(log?.created_at) === key).length,
    };
  });
  const maxDay = Math.max(1, ...days.map((day) => day.count));
  const ok = rows.filter((log) => log?.toolResult?.status !== 'error').length;
  const successRate = rows.length ? Math.round((ok / rows.length) * 100) : 100;

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      <Card className="p-4">
        <h2 className="text-[13px] font-medium text-ink">Tool executions</h2>
        <p className="mt-0.5 text-[11px] text-muted">{rows.length} runs logged</p>
        <ul className="mt-3 space-y-2">
          {top.length === 0 ? (
            <li className="text-[11px] text-muted">No tool runs yet</li>
          ) : (
            top.map(([name, count]) => (
              <li key={name} className="flex items-center gap-2">
                <span className="w-32 shrink-0 truncate font-mono text-[11px] text-body">{name}</span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-recessed">
                  <span
                    className="block h-full rounded-full bg-line-strong"
                    style={{ width: `${Math.round((count / maxTool) * 100)}%` }}
                  />
                </span>
                <span className="w-5 shrink-0 text-right font-mono text-[11px] tabular-nums text-muted">
                  {count}
                </span>
              </li>
            ))
          )}
        </ul>
      </Card>

      <Card className="p-4">
        <h2 className="text-[13px] font-medium text-ink">Last 7 days</h2>
        <p className="mt-0.5 text-[11px] text-muted">
          {successRate}% ok · {ok} of {rows.length} runs
        </p>
        <div className="mt-3 flex h-24 items-end gap-1.5">
          {days.map((day) => (
            <div key={day.key} className="flex flex-1 flex-col items-center gap-1">
              <span className="font-mono text-[11px] tabular-nums text-muted">{day.count}</span>
              <span className="flex w-full flex-1 items-end">
                <span
                  className="w-full rounded-t bg-line-strong"
                  style={{ height: `${Math.max(4, Math.round((day.count / maxDay) * 100))}%` }}
                />
              </span>
              <span className="font-mono text-[11px] text-muted">{day.label}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function ConnectedAccounts({
  integrations = {},
  meetings = [],
  onSaveEmail,
  onSaveGithub,
  onAddMeeting,
  userName = 'Guest Workspace',
  profileId = 'owner',
  onUserNameChange,
  onSwitchToOwner,
  onResetWorkspace,
}) {
  const [nameDraft, setNameDraft] = useState(userName);
  const [patDraft, setPatDraft] = useState(getGithubPat());
  const [geminiDraft, setGeminiDraft] = useState(getGeminiKey());
  const [repoDraft, setRepoDraft] = useState(integrations?.github?.repo ?? '');
  const [tokenDraft, setTokenDraft] = useState('');
  const [emailDraft, setEmailDraft] = useState(integrations?.email ?? '');
  const [calendarDraft, setCalendarDraft] = useState(integrations?.calendarUrl ?? '');
  const [leadDraft, setLeadDraft] = useState(String(integrations?.reminderLeadMinutes ?? 10));
  const [meetingTitle, setMeetingTitle] = useState('');
  const [meetingStart, setMeetingStart] = useState('');
  const [meetingUrl, setMeetingUrl] = useState('');
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);

  const run = async (key, action, success) => {
    setBusy(key);
    setError(null);
    setMessage(null);
    try {
      await action();
      if (success) setMessage(success);
    } catch (caught) {
      setError(caught.message);
    } finally {
      setBusy(null);
    }
  };

  const saveGithub = (event) => {
    event.preventDefault();
    run('github', () => onSaveGithub({ repo: repoDraft.trim() || undefined, token: tokenDraft.trim() || undefined }), 'GitHub updated');
  };

  const saveEmail = (event) => {
    event.preventDefault();
    run(
      'email',
      () =>
        onSaveEmail({
          email: emailDraft.trim(),
          calendarUrl: calendarDraft.trim(),
          reminderLeadMinutes: Number(leadDraft) || 10,
        }),
      'Email and reminders saved',
    );
  };

  const addMeeting = (event) => {
    event.preventDefault();
    run(
      'meeting',
      async () => {
        await onAddMeeting({
          title: meetingTitle.trim(),
          startAt: new Date(meetingStart).toISOString(),
          url: meetingUrl.trim() || undefined,
        });
        setMeetingTitle('');
        setMeetingStart('');
        setMeetingUrl('');
      },
      'Meeting added',
    );
  };

  const enableReminders = () =>
    run(
      'notify',
      async () => {
        if (!('Notification' in window)) throw new Error('This browser has no notification support');
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') throw new Error('Notification permission was not granted');
        new Notification('SILAN reminders are on', { body: 'Meetings will notify you before they start' });
      },
      'Test reminder sent',
    );

  const github = integrations?.github ?? {};
  const account = github.account;
  const upcoming = Array.isArray(meetings) ? meetings.filter(Boolean).slice(0, 3) : [];

  return (
    <Card className="p-4">
      <SectionHeading
        title="Connected accounts"
        description="GitHub access, email and meeting reminders"
        action={<KeyRound className="mt-0.5 size-4 text-muted" aria-hidden="true" />}
      />

      {/* This browser's workspace + optional BYOK keys (localStorage only). */}
      <div className="mb-3 rounded-2xl border border-line p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[12px] text-ink">This browser's workspace</p>
          <p className="font-mono text-[11px] text-muted">{profileId}</p>
        </div>

        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          <input
            value={nameDraft}
            onChange={(event) => setNameDraft(event.target.value)}
            placeholder="Display name"
            className="rounded-xl border border-line bg-surface px-3 py-2 text-[11px] text-body placeholder:text-muted focus:border-line-strong focus:outline-none"
          />
          <input
            value={patDraft}
            onChange={(event) => setPatDraft(event.target.value)}
            type="password"
            placeholder="GitHub PAT (optional)"
            className="rounded-xl border border-line bg-surface px-3 py-2 font-mono text-[11px] text-body placeholder:text-muted focus:border-line-strong focus:outline-none"
          />
          <input
            value={geminiDraft}
            onChange={(event) => setGeminiDraft(event.target.value)}
            type="password"
            placeholder="Gemini key (optional)"
            className="rounded-xl border border-line bg-surface px-3 py-2 font-mono text-[11px] text-body placeholder:text-muted focus:border-line-strong focus:outline-none"
          />
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setUserName(nameDraft);
              setGithubPat(patDraft);
              setGeminiKey(geminiDraft);
              onUserNameChange?.(nameDraft);
              setMessage('Saved in this browser');
            }}
            className="cta rounded-xl px-3 py-2 text-[11px] font-medium"
          >
            Save identity
          </button>
          <button
            type="button"
            onClick={onSwitchToOwner}
            className="rounded-xl border border-line px-3 py-2 text-[11px] text-muted transition-colors duration-150 hover:text-ink"
          >
            Use owner workspace
          </button>
          <button
            type="button"
            onClick={onResetWorkspace}
            className="rounded-xl border border-line px-3 py-2 text-[11px] text-muted transition-colors duration-150 hover:text-ink"
          >
            New workspace
          </button>
        </div>

        <p className="mt-2 text-[11px] leading-4 text-muted">
          Identity and keys stay in this browser and travel as headers. Without a personal key, the
          shared server key is used and limited to 20 agent runs per hour.
        </p>
      </div>

      {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} /> : null}
      {message ? <p className="mb-3 text-[11px] text-muted">{message}</p> : null}

      <div className="space-y-3">
        <div className="rounded-2xl border border-line p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[12px] text-ink">GitHub</p>
              <p className="font-mono text-[11px] text-muted">
                {account ? `@${account} connected` : 'Not connected'}
                {integrations?.github?.repo ? ` · ${integrations.github.repo}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <a
                href={account ? `https://github.com/${account}` : 'https://github.com'}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-muted underline underline-offset-4 hover:text-ink"
              >
                Profile <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            </div>
          </div>

          <form onSubmit={saveGithub} className="mt-2 flex flex-wrap gap-2">
            <input
              value={repoDraft}
              onChange={(event) => setRepoDraft(event.target.value)}
              placeholder="owner/repo"
              className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-2 font-mono text-[11px] text-body placeholder:text-muted focus:border-line-strong focus:outline-none"
            />
            <input
              value={tokenDraft}
              onChange={(event) => setTokenDraft(event.target.value)}
              placeholder="Token (optional)"
              type="password"
              className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-2 font-mono text-[11px] text-body placeholder:text-muted focus:border-line-strong focus:outline-none"
            />
            <button type="submit" disabled={Boolean(busy)} className="cta rounded-xl px-3 py-2 text-[11px] font-medium disabled:opacity-40">
              {busy === 'github' ? 'Saving' : 'Save'}
            </button>
          </form>
        </div>

        <div className="rounded-2xl border border-line p-3">
          <div className="flex items-center gap-2">
            <Mail className="size-3.5 text-muted" aria-hidden="true" />
            <p className="text-[12px] text-ink">Email &amp; meetings</p>
            {integrations?.email ? (
              <a
                href={`mailto:${integrations.email}`}
                className="ml-auto font-mono text-[11px] text-muted underline underline-offset-4 hover:text-ink"
              >
                {integrations.email}
              </a>
            ) : null}
          </div>

          <form onSubmit={saveEmail} className="mt-2 grid gap-2 sm:grid-cols-2">
            <input
              value={emailDraft}
              onChange={(event) => setEmailDraft(event.target.value)}
              placeholder="you@example.com"
              type="email"
              className="rounded-xl border border-line bg-surface px-3 py-2 text-[11px] text-body placeholder:text-muted focus:border-line-strong focus:outline-none"
            />
            <input
              value={calendarDraft}
              onChange={(event) => setCalendarDraft(event.target.value)}
              placeholder="Calendar ICS / feed URL"
              className="rounded-xl border border-line bg-surface px-3 py-2 text-[11px] text-body placeholder:text-muted focus:border-line-strong focus:outline-none"
            />
            <label className="flex items-center gap-2 text-[11px] text-muted">
              Reminder lead
              <input
                value={leadDraft}
                onChange={(event) => setLeadDraft(event.target.value)}
                type="number"
                min="0"
                max="180"
                className="w-16 rounded-lg border border-line bg-surface px-2 py-1 font-mono text-[11px] text-body focus:border-line-strong focus:outline-none"
              />
              min
            </label>
            <div className="flex gap-2">
              <button type="submit" disabled={Boolean(busy)} className="cta rounded-xl px-3 py-2 text-[11px] font-medium disabled:opacity-40">
                {busy === 'email' ? 'Saving' : 'Save'}
              </button>
              <button
                type="button"
                onClick={enableReminders}
                disabled={Boolean(busy)}
                className="inline-flex items-center gap-1 rounded-xl border border-line px-3 py-2 text-[11px] text-muted transition-colors duration-150 hover:text-ink disabled:opacity-40"
              >
                <Bell className="size-3.5" aria-hidden="true" />
                Test reminder
              </button>
            </div>
          </form>

          <form onSubmit={addMeeting} className="mt-3 grid gap-2 sm:grid-cols-2">
            <input
              value={meetingTitle}
              onChange={(event) => setMeetingTitle(event.target.value)}
              placeholder="Meeting title"
              className="rounded-xl border border-line bg-surface px-3 py-2 text-[11px] text-body placeholder:text-muted focus:border-line-strong focus:outline-none"
            />
            <input
              value={meetingStart}
              onChange={(event) => setMeetingStart(event.target.value)}
              type="datetime-local"
              className="rounded-xl border border-line bg-surface px-3 py-2 font-mono text-[11px] text-body focus:border-line-strong focus:outline-none"
            />
            <input
              value={meetingUrl}
              onChange={(event) => setMeetingUrl(event.target.value)}
              placeholder="Meeting URL (Meet / Zoom)"
              className="sm:col-span-2 rounded-xl border border-line bg-surface px-3 py-2 text-[11px] text-body placeholder:text-muted focus:border-line-strong focus:outline-none"
            />
            <button
              type="submit"
              disabled={Boolean(busy) || !meetingTitle.trim() || !meetingStart}
              className="justify-self-start rounded-xl border border-line px-3 py-2 text-[11px] text-body transition-colors duration-150 hover:border-line-strong hover:text-ink disabled:opacity-40"
            >
              Add meeting
            </button>
          </form>

          {upcoming.length ? (
            <ul className="mt-3 space-y-1.5 border-t border-line pt-2">
              {upcoming.map((meeting) => (
                <li key={meeting.id} className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="text-ink">{meeting.title}</span>
                  <span className="font-mono text-muted">
                    {new Date(meeting.startAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                  </span>
                  {meeting.url ? (
                    <a
                      href={meeting.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-auto text-muted underline underline-offset-4 hover:text-ink"
                    >
                      Join
                    </a>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

export default function Settings({
  health,
  voice = {},
  logs = [],
  logsLoading = false,
  onRefreshLogs,
  onRefreshHealth,
  onGithubImport,
  onTestCall,
  integrations = {},
  meetings = [],
  onSaveEmail,
  onSaveGithub,
  onAddMeeting,
  userName = 'Guest Workspace',
  profileId = 'owner',
  onUserNameChange,
  onSwitchToOwner,
  onResetWorkspace,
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
        <div className="space-y-3">
          <ActivityCharts logs={logs} />
          <ActivityLog logs={logs} loading={logsLoading} onRefresh={onRefreshLogs} />
        </div>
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
          <Badge tone={voice?.ttsSupported ? 'good' : 'bad'}>
            {voice?.ttsSupported ? 'Text-to-speech available' : 'No speech output'}
          </Badge>
        </div>

        <div className="mt-4 space-y-4">
          <Toggle
            label="Speak agent replies"
            hint="Reads each answer aloud with the selected neural voice."
            checked={Boolean(voice?.autoSpeak)}
            onChange={voice?.setAutoSpeak}
            disabled={!voice?.ttsSupported}
          />

          <label className="block">
            <span className="mb-1 block text-xs text-muted">Offline fallback voice</span>
            <select
              value={voice?.voiceName ?? ''}
              onChange={(event) => voice?.setVoiceName(event.target.value)}
              disabled={!voice.ttsSupported || (voice?.voices ?? []).length === 0}
              className="w-full rounded-2xl border border-line bg-active/25 px-3 py-2 text-[12px] text-body transition-colors duration-300 focus:border-line-strong focus:outline-none disabled:opacity-50"
            >
              <option value="">Automatic</option>
              {(voice?.voices ?? []).map((candidate) => (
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
            {voice?.ttsError ? (
              <p className="mt-1 text-[11px] text-ink">{voice.ttsError}</p>
            ) : null}
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!voice?.ttsSupported}
              onClick={() => voice.speak?.('SILAN voice check. Your schedule is up to date.')}
              className="tap inline-flex items-center gap-1.5 rounded-2xl border border-line bg-active/25 px-3 py-1.5 text-[12px] text-body transition-colors duration-150 hover:border-line-strong hover:bg-active/40 disabled:opacity-40"
            >
              <PlayCircle className="size-4" aria-hidden="true" />
              Test voice
            </button>
            <button
              type="button"
              onClick={voice?.stopSpeaking}
              disabled={!voice?.speaking}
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

      <ConnectedAccounts
        integrations={integrations}
        meetings={meetings}
        onSaveEmail={onSaveEmail}
        onSaveGithub={onSaveGithub}
        onAddMeeting={onAddMeeting}
        userName={userName}
        profileId={profileId}
        onUserNameChange={onUserNameChange}
        onSwitchToOwner={onSwitchToOwner}
        onResetWorkspace={onResetWorkspace}
      />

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
          {voice?.speaking ? 'Speaking now' : 'Idle'}
        </div>
      </Card>
        </>
      )}
    </div>
  );
}
