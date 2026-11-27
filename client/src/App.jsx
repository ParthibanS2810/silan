import { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarClock,
  Circle,
  GitPullRequest,
  LayoutDashboard,
  ListChecks,
  Menu,
  Moon,
  Settings as SettingsIcon,
  Sun,
} from 'lucide-react';
import BrandEmblem from './components/BrandEmblem.jsx';
import DailyPlanner from './components/DailyPlanner.jsx';
import GitHubRail from './components/GitHubRail.jsx';
import IncomingCallModal from './components/IncomingCallModal.jsx';
import Settings from './components/Settings.jsx';
import SpiderLoader from './components/SpiderLoader.jsx';
import TaskBoard from './components/TaskBoard.jsx';
import Workspace from './components/Workspace.jsx';
import { useVoice } from './hooks/useVoice.js';
import {
  getProfileId,
  getUserName,
  resetWorkspace,
  setUserName,
  switchToOwner,
} from './lib/profile.js';
import { api } from './lib/api.js';
import {
  loadReplyLanguage,
  loadTamilStyle,
  loadTaskLanguage,
  loadTtsPersona,
  normalizeLanguage,
  normalizeTamilStyle,
  normalizeTaskLanguage,
  normalizeTtsPersona,
  saveReplyLanguage,
  saveTamilStyle,
  saveTaskLanguage,
  saveTtsPersona,
} from './lib/languages.js';
import { todayISO } from './lib/ui.js';

const NAV = [
  { id: 'workspace', label: 'Workspace', icon: LayoutDashboard },
  { id: 'tasks', label: 'Tasks', icon: ListChecks },
  { id: 'planner', label: 'Planner', icon: CalendarClock },
  { id: 'github', label: 'GitHub', icon: GitPullRequest, badge: true },
];

const TAB_IDS = new Set([...NAV.map((item) => item.id), 'settings']);
const THEME_KEY = 'silan.theme';

function readTheme() {
  try {
    return window.localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}
const REFRESH_MS = 20_000;

function newId() {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function tabFromHash() {
  const hash = window.location.hash.replace('#', '');
  return TAB_IDS.has(hash) ? hash : 'workspace';
}


/** Keeps one broken view from taking the whole shell down to a blank page. */
/** Sidebar contents, shared by the desktop rail and the mobile drawer. */
function SidebarBody({
  navigate,
  tab,
  theme,
  setTheme,
  openIssueCount,
  healthy,
  userName = 'Guest Workspace',
  profileId = 'owner',
  onNavigate,
}) {
  return (
    <>
        <button
          type="button"
          onClick={() => navigate('workspace')}
          className="flex items-center gap-2.5 rounded-2xl px-1 py-1 text-left"
        >
          <BrandEmblem className="size-10" />
          <span className="min-w-0">
            <span className="block font-display text-[15px] font-semibold leading-tight tracking-[-0.025em] text-ink">
              SILAN
            </span>
            <span className="block text-[11px] leading-[1.35] text-muted">
              Every thread. Every task. Connected.
            </span>
          </span>
        </button>

        <nav className="mt-6 space-y-1">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => { navigate(item.id); onNavigate?.(); }}
                className={`tap flex w-full items-center gap-2.5 rounded-2xl px-3 py-2 text-[13px] ${
                  active ? 'neu-inset text-ink' : 'text-muted hover:bg-active/25 hover:text-body'
                }`}
              >
                <Icon className={`size-4 ${active ? 'text-accent' : ''}`} aria-hidden="true" />
                <span className="flex-1 text-left">{item.label}</span>
                {active ? (
                  <span className="size-1.5 rounded-full bg-raised" aria-hidden="true" />
                ) : null}
                {item.badge && openIssueCount ? (
                  <span className="font-mono text-[11px] tabular-nums text-muted">
                    {openIssueCount}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="mt-auto space-y-2 pt-4">
          <div className="neu-soft p-1.5">
            <div className="flex items-center gap-2 px-1 py-0.5">
              <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl bg-raised font-mono text-[11px] font-medium text-ink">
                SP
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-medium leading-tight text-ink">
                  {userName}
                </span>
                <span className="block truncate font-mono text-[11px] text-muted">
                  {profileId === 'owner' ? 'owner' : profileId}
                </span>
              </span>
            </div>

            <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-line pt-1.5">
              <span className="pl-1 font-mono text-[11px] text-muted">
                {theme === 'dark' ? 'Abyssal' : 'Mist White'}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                  role="switch"
                  aria-checked={theme === 'light'}
                  aria-label={
                    theme === 'dark' ? 'Switch to Mist White theme' : 'Switch to Abyssal Dark theme'
                  }
                  title={theme === 'dark' ? 'Mist White' : 'Abyssal Dark'}
                  className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-line bg-recessed"
                >
                  <Moon
                    className={`absolute left-1 size-3 transition-colors duration-300 ${
                      theme === 'dark' ? 'text-accent' : 'text-muted'
                    }`}
                    aria-hidden="true"
                  />
                  <Sun
                    className={`absolute right-1 size-3 transition-colors duration-300 ${
                      theme === 'light' ? 'text-accent' : 'text-muted'
                    }`}
                    aria-hidden="true"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute top-0.5 size-5 rounded-full bg-surface shadow-[var(--shadow-raised)]"
                    style={{
                      left: '2px',
                      transform: theme === 'light' ? 'translateX(21px)' : 'translateX(0)',
                      transition: 'transform 300ms var(--ease-spring)',
                    }}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => { navigate('settings'); onNavigate?.(); }}
                  aria-label="Open settings"
                  aria-current={tab === 'settings' ? 'page' : undefined}
                  className={`inline-flex size-8 items-center justify-center rounded-xl border transition-colors duration-300 ${
                    tab === 'settings'
                      ? 'border-line-strong bg-raised text-ink-soft'
                      : 'border-line text-muted hover:text-ink'
                  }`}
                >
                  <SettingsIcon className="size-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 px-1 font-mono text-[11px] text-muted">
            <Circle
              className={`size-1.5 ${healthy ? 'fill-good text-ink' : 'fill-bad text-ink'}`}
              aria-hidden="true"
            />
            {healthy ? 'Backend live' : 'Backend offline'}
          </div>
        </div>
</>
  );
}

export class ViewErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
    this.reload = this.reload.bind(this);
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('[silan] view crashed:', error, info?.componentStack);
  }

  reload() {
    this.setState({ error: null });
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <section className="neu rounded-3xl p-6">
        <p className="text-[13px] font-medium text-ink">This view hit an error</p>
        <p className="mt-1 text-[11px] text-muted">
          The rest of SILAN is still running. Reload the view to try again.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-xl border border-line bg-recessed p-3 font-mono text-[11px] leading-5 text-body">
          {String(error?.message ?? error)}
        </pre>
        <button type="button" onClick={this.reload} className="cta mt-4 rounded-xl px-3 py-2 text-[12px] font-medium">
          Reload view
        </button>
      </section>
    );
  }
}

export default function App() {
  const [tab, setTab] = useState(tabFromHash);
  const [tasks, setTasks] = useState([]);
  const [schedule, setSchedule] = useState([]);
  const [date, setDate] = useState(todayISO);
  const [selectedDate, setSelectedDate] = useState(todayISO);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [messages, setMessages] = useState([]);
  const [sending, setSending] = useState(false);
  const [health, setHealth] = useState(null);
  const [logs, setLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [testCallSignal, setTestCallSignal] = useState(0);
  const [theme, setTheme] = useState(readTheme);

  const [replyLanguage, setReplyLanguage] = useState(loadReplyLanguage);
  const [tamilStyle, setTamilStyle] = useState(loadTamilStyle);
  const [taskLanguage, setTaskLanguage] = useState(loadTaskLanguage);
  const [ttsPersona, setTtsPersona] = useState(loadTtsPersona);

  const [issuesQuery, setIssuesQuery] = useState({ state: 'open', repo: '' });
  const [issues, setIssues] = useState(null);
  const [issuesLoading, setIssuesLoading] = useState(false);
  const [issuesError, setIssuesError] = useState(null);
  const [importingRepo, setImportingRepo] = useState(null);
  const [issuesNote, setIssuesNote] = useState(null);
  const [integrations, setIntegrations] = useState(null);
  const [meetings, setMeetings] = useState([]);
  const [booting, setBooting] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [profileId] = useState(getProfileId);
  const [userName, setUserNameState] = useState(getUserName);

  // Theme lives on <html data-theme> so every CSS token flips at once.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // private-mode storage refusal: theme just won't persist
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#CCD0CF' : '#06141B');
  }, [theme]);

  const sendingRef = useRef(false);
  // Speech follows the reply language; TTS plays the selected neural persona.
  const voice = useVoice({ language: replyLanguage, ttsPersona });

  const loadScheduleFor = useCallback(async (day) => {
    const data = await api.getSchedule(day);
    setSchedule(data?.blocks ?? []);
    if (data?.date) setDate(data.date);
    return data;
  }, []);

  const refresh = useCallback(
    async ({ quiet = false } = {}) => {
      try {
        const [taskData, scheduleData] = await Promise.all([
          api.listTasks('all'),
          api.getSchedule(selectedDate),
        ]);
        setTasks(taskData?.tasks ?? []);
        setSchedule(scheduleData?.blocks ?? []);
        if (scheduleData?.date) setDate(scheduleData.date);
        setLoadError(null);
      } catch (error) {
        if (!quiet) setLoadError(error.message);
      } finally {
        setLoading(false);
      }
    },
    [selectedDate],
  );

  const loadHealth = useCallback(async () => {
    try {
      setHealth(await api.health());
    } catch {
      setHealth(null);
    }
  }, []);

  const loadLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const data = await api.logs(50);
      setLogs(data?.logs ?? []);
    } catch (error) {
      setLoadError(error.message);
    } finally {
      setLogsLoading(false);
    }
  }, []);

  const loadIntegrations = useCallback(async () => {
    try {
      setIntegrations(await api.integrations());
    } catch {
      // integrations are optional; the rest of the app still works
    }
  }, []);

  const loadMeetings = useCallback(async () => {
    try {
      const data = await api.meetings();
      setMeetings(data?.meetings ?? []);
    } catch {
      setMeetings([]);
    }
  }, []);

  const loadIssues = useCallback(async (query) => {
    setIssuesLoading(true);
    try {
      const data = await api.githubIssues(query);
      setIssues(data);
      setIssuesError(null);
    } catch (error) {
      setIssuesError(error.message);
    } finally {
      setIssuesLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    loadHealth();
    const id = setInterval(() => refresh({ quiet: true }), REFRESH_MS);
    return () => clearInterval(id);
  }, [refresh, loadHealth]);

  useEffect(() => {
    // Activity audit log now lives inside Settings.
    if (tab === 'settings') {
      loadLogs();
      loadHealth();
    }
  }, [tab, loadLogs, loadHealth]);

  useEffect(() => {
    loadIssues(issuesQuery);
    const id = setInterval(() => loadIssues(issuesQuery), 60_000);
    return () => clearInterval(id);
  }, [issuesQuery, loadIssues]);

  useEffect(() => {
    loadMeetings();
    const id = setInterval(loadMeetings, 60_000);
    return () => clearInterval(id);
  }, [loadMeetings]);

  useEffect(() => {
    const startedAt = Date.now();
    let cancelled = false;

    Promise.allSettled([
      refresh(),
      loadIssues(issuesQuery),
      loadHealth(),
      loadIntegrations(),
      loadMeetings(),
    ]).then(() => {
      const remaining = Math.max(0, 450 - (Date.now() - startedAt));
      setTimeout(() => {
        if (!cancelled) setBooting(false);
      }, remaining);
    });

    return () => {
      cancelled = true;
    };
    // Boot runs once; later refreshes have their own effects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Browser reminders for meetings inside their lead window.
  useEffect(() => {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    for (const meeting of meetings) {
      if (!meeting.isSoon) continue;
      const key = `silan.meeting.${meeting.id}`;
      try {
        if (sessionStorage.getItem(key)) continue;
        sessionStorage.setItem(key, '1');
      } catch {
        // storage refusal: notify at most once per page load
      }
      new Notification(`In ${meeting.startsInMinutes} min: ${meeting.title}`, {
        body: meeting.url ? 'Open the meeting link from SILAN' : 'SILAN meeting reminder',
        tag: `silan-meeting-${meeting.id}`,
      });
    }
  }, [meetings]);

  // Hash routing keeps views deep-linkable and gives the mobile back button a target.
  useEffect(() => {
    const onHashChange = () => setTab(tabFromHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((id) => {
    setTab(id);
    if (window.location.hash !== `#${id}`) window.location.hash = id;
  }, []);

  const changeReplyLanguage = useCallback((value) => {
    const next = normalizeLanguage(value);
    setReplyLanguage(next);
    saveReplyLanguage(next);
  }, []);

  const changeTamilStyle = useCallback((value) => {
    const next = normalizeTamilStyle(value);
    setTamilStyle(next);
    saveTamilStyle(next);
  }, []);

  const changeTaskLanguage = useCallback((value) => {
    const next = normalizeTaskLanguage(value);
    setTaskLanguage(next);
    saveTaskLanguage(next);
  }, []);

  const changeTtsPersona = useCallback((value) => {
    const next = normalizeTtsPersona(value);
    setTtsPersona(next);
    saveTtsPersona(next);
  }, []);

  const selectDate = useCallback(
    (iso) => {
      setSelectedDate(iso);
      loadScheduleFor(iso).catch((error) => setLoadError(error.message));
    },
    [loadScheduleFor],
  );

  /**
   * Single-flight agent turn. No retry, ever: the backend may already have run
   * tools before a network error surfaces.
   */
  const sendMessage = useCallback(
    async (rawText, options = {}) => {
      const text = String(rawText ?? '').trim();
      if (!text || sendingRef.current) return null;

      const editId = options?.editId ?? null;
      sendingRef.current = true;
      setSending(true);

      setMessages((current) => {
        if (!editId) {
          return [...current, { id: newId(), role: 'user', text, at: new Date().toISOString() }];
        }
        // Editing replaces that turn and drops replies that answered the old text.
        const index = current.findIndex((message) => message.id === editId);
        if (index === -1) {
          return [...current, { id: newId(), role: 'user', text, at: new Date().toISOString() }];
        }
        const next = current.slice(0, index + 1);
        next[index] = { ...next[index], text, editedAt: new Date().toISOString() };
        return next;
      });

      try {
        const data = await api.chat(text, { replyLanguage, tamilStyle, taskLanguage });
        setMessages((current) => [
          ...current,
          {
            id: newId(),
            role: 'agent',
            text: data?.reply ?? 'No reply was returned.',
            toolCalls: data?.toolCalls ?? [],
            model: data?.model,
            at: new Date().toISOString(),
          },
        ]);
        if (Array.isArray(data?.tasks)) setTasks(data.tasks);
        // The server plans "today"; if another day is being viewed, reload that day.
        if (data?.date === selectedDate && Array.isArray(data?.schedule)) {
          setSchedule(data.schedule);
          setDate(data.date);
        } else {
          loadScheduleFor(selectedDate).catch(() => {});
        }
        voice.speakIfEnabled(data?.reply);
        return data;
      } catch (error) {
        const aborted = error?.name === 'AbortError';
        setMessages((current) => [
          ...current,
          {
            id: newId(),
            role: 'agent',
            error: true,
            text: aborted
              ? 'That turn timed out after 120 seconds. Check the task list before resending — some tools may already have run.'
              : `${error.message} Nothing was retried automatically: check the task list before sending that command again.`,
            at: new Date().toISOString(),
          },
        ]);
        return null;
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    },
    [voice, replyLanguage, tamilStyle, taskLanguage, selectedDate, loadScheduleFor],
  );

  const completeFromCall = useCallback(
    async (taskId) => {
      await api.completeTask(taskId);
      await refresh({ quiet: true });
    },
    [refresh],
  );

  const importIssues = useCallback(
    async (issue) => {
      const repo = issue?.repository;
      if (!repo) return null;
      setImportingRepo(repo);
      setIssuesNote(null);
      try {
        const result = await api.githubImport(repo);
        await refresh({ quiet: true });
        await loadIssues(issuesQuery);
        setIssuesNote(
          `Imported ${result.imported} new issue${result.imported === 1 ? '' : 's'} from ${repo}` +
            (result.skipped ? ` · ${result.skipped} already tracked` : ''),
        );
        return result;
      } catch (error) {
        setIssuesError(error.message);
        return null;
      } finally {
        setImportingRepo(null);
      }
    },
    [refresh, loadIssues, issuesQuery],
  );

  const importGithubNow = useCallback(async () => {
    try {
      const result = await api.githubImport(issuesQuery.repo || '');
      await refresh({ quiet: true });
      await loadIssues(issuesQuery);
      return result;
    } catch (error) {
      setLoadError(error.message);
      return null;
    }
  }, [issuesQuery, refresh, loadIssues]);

  const saveEmail = useCallback(async (payload) => {
    const next = await api.saveEmailIntegration(payload);
    setIntegrations(next);
    return next;
  }, []);

  const saveGithubAccount = useCallback(async (payload) => {
    const next = await api.saveGithubIntegration(payload);
    setIntegrations(next);
    return next;
  }, []);

  const addMeeting = useCallback(async (payload) => {
    const result = await api.addMeeting(payload);
    setMeetings((current) => [...current, result.meeting].sort((a, b) => a.startAt.localeCompare(b.startAt)));
    await loadMeetings();
    return result;
  }, [loadMeetings]);

  const importFromSettings = useCallback(
    async (repo) => {
      const result = await api.githubImport(repo);
      await refresh({ quiet: true });
      await loadIssues(issuesQuery);
      return result;
    },
    [refresh, loadIssues, issuesQuery],
  );

  const importedNumbers = useMemo(() => {
    const numbers = new Set();
    for (const task of tasks) {
      if (task.source !== 'github') continue;
      const match = /^#(\d+)/.exec(task.title ?? '');
      if (match) numbers.add(Number(match[1]));
    }
    return numbers;
  }, [tasks]);

  const datesWithTasks = useMemo(() => {
    const days = new Set();
    for (const task of tasks) {
      if (task.due_date) days.add(task.due_date);
    }
    return days;
  }, [tasks]);

  const openIssueCount = issues?.totals?.open ?? 0;
  const activeViewLabel = tab === 'settings' ? 'Settings' : (NAV.find((item) => item.id === tab)?.label ?? 'Workspace');
  const healthy = health?.status === 'ok';

  return (
    <div className="min-h-svh md:pl-[220px]">
      {/* Left rail: 4 destinations + profile dock */}

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[220px] flex-col border-r border-line bg-canvas/85 px-3 py-4 md:flex">
        <SidebarBody
          navigate={navigate}
          tab={tab}
          theme={theme}
          setTheme={setTheme}
          openIssueCount={openIssueCount}
          healthy={healthy}
          userName={userName}
          profileId={profileId}
        />
      </aside>

      {/* Mobile slide-over drawer */}
      <div className={`fixed inset-0 z-50 md:hidden ${drawerOpen ? '' : 'pointer-events-none'}`} aria-hidden={!drawerOpen}>
        <button
          type="button"
          aria-label="Close menu"
          tabIndex={drawerOpen ? 0 : -1}
          onClick={() => setDrawerOpen(false)}
          className={`absolute inset-0 bg-black/45 backdrop-blur-xs transition-opacity duration-200 ${
            drawerOpen ? 'opacity-100' : 'opacity-0'
          }`}
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
          className={`drawer-panel absolute inset-y-0 left-0 flex w-[264px] flex-col border-r border-line bg-canvas px-3 py-4 transition-transform duration-200 ease-out ${
            drawerOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <SidebarBody
            navigate={navigate}
            tab={tab}
            theme={theme}
            setTheme={setTheme}
            openIssueCount={openIssueCount}
            healthy={healthy}
            userName={userName}
            profileId={profileId}
            onNavigate={() => setDrawerOpen(false)}
          />
        </div>
      </div>

      <div className="flex min-h-svh flex-col">
        {/* Mobile top bar: menu, wordmark, active view, theme */}
        <header className="pt-safe sticky top-0 z-40 flex items-center gap-2 border-b border-line bg-canvas/95 px-3 py-2 backdrop-blur-xs md:hidden">
          <button
            type="button"
            aria-label="Open menu"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen(true)}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-line text-muted transition-colors duration-150 hover:text-ink"
          >
            <Menu className="size-5" aria-hidden="true" />
          </button>

          <button type="button" onClick={() => navigate('workspace')} className="flex min-w-0 items-center gap-2">
            <BrandEmblem className="size-7" />
            <span className="font-display text-[15px] font-semibold tracking-[-0.025em] text-ink">SILAN</span>
          </button>

          <div className="ml-auto flex min-w-0 items-center gap-1">
            <span className="truncate text-[12px] text-muted">{activeViewLabel}</span>
            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              aria-label="Toggle theme"
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-line text-muted transition-colors duration-150 hover:text-ink"
            >
              {theme === 'dark' ? <Moon className="size-4" /> : <Sun className="size-4" />}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-4xl flex-1 px-3 pb-4 pt-3 sm:px-5 sm:py-6 md:px-6 md:py-8">
          {loadError ? (
            <div
              role="alert"
              className="mb-3 flex items-center justify-between gap-3 rounded-2xl border border-line-strong bg-surface px-3 py-2 text-[12px] text-ink"
            >
              <span>{loadError}</span>
              <button type="button" onClick={() => refresh()} className="text-[11px] underline underline-offset-2">
                retry
              </button>
            </div>
          ) : null}

          {loading ? (
            <div className="flex min-h-[50vh] items-center justify-center text-[13px] text-muted">
              Loading your day…
            </div>
          ) : (
            <ViewErrorBoundary key={tab}>
              {tab === 'workspace' ? (
                <Workspace
                  tasks={tasks}
                  schedule={schedule}
                  date={date}
                  messages={messages}
                  sending={sending}
                  onSend={sendMessage}
                  voice={voice}
                  model={health?.model}
                  issues={issues}
                  importedNumbers={importedNumbers}
                  onOpenGitHub={() => navigate('github')}
                  meetings={meetings}
                  onImportGitHub={importGithubNow}
                  replyLanguage={replyLanguage}
                  tamilStyle={tamilStyle}
                  taskLanguage={taskLanguage}
                  onReplyLanguageChange={changeReplyLanguage}
                  onTamilStyleChange={changeTamilStyle}
                  onTaskLanguageChange={changeTaskLanguage}
                />
              ) : null}

              {tab === 'tasks' ? (
                <TaskBoard
                  tasks={tasks}
                  onChanged={() => refresh({ quiet: true })}
                  onSyncGitHub={importGithubNow}
                  selectedDate={selectedDate}
                  onSelectDate={selectDate}
                  markers={datesWithTasks}
                />
              ) : null}

              {tab === 'planner' ? (
                <DailyPlanner
                  schedule={schedule}
                  tasks={tasks}
                  date={date}
                  selectedDate={selectedDate}
                  onSelectDate={selectDate}
                  markers={datesWithTasks}
                  onPlanDay={(day) => sendMessage(`Plan my day for ${day}.`)}
                  sending={sending}
                />
              ) : null}

              {tab === 'github' ? (
                <div className="flex flex-col gap-3">
                  <header className="flex flex-wrap items-end justify-between gap-2">
                    <div>
                      <h1 className="text-xl font-semibold tracking-tight text-ink">GitHub</h1>
                      <p className="mt-0.5 text-[12px] text-muted">
                        Live issues assigned to you. Every card opens the exact issue.
                      </p>
                    </div>
                    <span className="rounded-full border border-good/25 bg-surface px-2.5 py-1 font-mono text-[11px] text-ink">
                      {openIssueCount} open
                    </span>
                  </header>
                  <GitHubRail
                    className="w-full"
                    data={issues}
                    query={issuesQuery}
                    loading={issuesLoading}
                    error={issuesError}
                    importingRepo={importingRepo}
                    importedNumbers={importedNumbers}
                    note={issuesNote}
                    onQueryChange={setIssuesQuery}
                    onRefresh={loadIssues}
                    onImport={importIssues}
                  />
                </div>
              ) : null}

              {tab === 'settings' ? (
                <Settings
                  health={health}
                  voice={voice}
                  logs={logs}
                  logsLoading={logsLoading}
                  onRefreshLogs={loadLogs}
                  onRefreshHealth={loadHealth}
                  onGithubImport={importFromSettings}
                  onTestCall={() => setTestCallSignal((value) => value + 1)}
                  integrations={integrations}
                  meetings={meetings}
                  userName={userName}
                  profileId={profileId}
                  onUserNameChange={(name) => {
                    setUserName(name);
                    setUserNameState(name);
                  }}
                  onSwitchToOwner={() => {
                    switchToOwner();
                    window.location.reload();
                  }}
                  onResetWorkspace={() => {
                    resetWorkspace();
                    window.location.reload();
                  }}
                  onSaveEmail={saveEmail}
                  onSaveGithub={saveGithubAccount}
                  onAddMeeting={addMeeting}
                  ttsPersona={ttsPersona}
                  onTtsPersonaChange={changeTtsPersona}
                />
              ) : null}
            </ViewErrorBoundary>
          )}
        </main>

      </div>

      <SpiderLoader show={booting} />
      <IncomingCallModal testSignal={testCallSignal} voice={voice} onCompleteTask={completeFromCall} />
    </div>
  );
}
