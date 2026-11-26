import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity as ActivityIcon,
  CalendarClock,
  Circle,
  Database,
  LayoutDashboard,
  ListChecks,
  MessagesSquare,
  Settings as SettingsIcon,
  WifiOff,
} from 'lucide-react';
import AgentChat from './components/AgentChat.jsx';
import ActivityLog from './components/ActivityLog.jsx';
import DailyPlanner from './components/DailyPlanner.jsx';
import IncomingCallModal from './components/IncomingCallModal.jsx';
import Overview from './components/Overview.jsx';
import Settings from './components/Settings.jsx';
import TaskBoard from './components/TaskBoard.jsx';
import { useVoice } from './hooks/useVoice.js';
import { api } from './lib/api.js';
import {
  loadLanguage,
  loadTamilStyle,
  normalizeLanguage,
  normalizeTamilStyle,
  saveLanguage,
  saveTamilStyle,
} from './lib/languages.js';
import { todayISO } from './lib/ui.js';

const NAV = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'chat', label: 'Agent', icon: MessagesSquare },
  { id: 'tasks', label: 'Tasks', icon: ListChecks },
  { id: 'planner', label: 'Planner', icon: CalendarClock },
  { id: 'activity', label: 'Activity', icon: ActivityIcon },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];

const REFRESH_MS = 20_000;

function newId() {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function tabFromHash() {
  const hash = window.location.hash.replace('#', '');
  return NAV.some((item) => item.id === hash) ? hash : 'overview';
}

export default function App() {
  const [tab, setTab] = useState(tabFromHash);
  const [tasks, setTasks] = useState([]);
  const [schedule, setSchedule] = useState([]);
  const [date, setDate] = useState(todayISO);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [messages, setMessages] = useState([]);
  const [sending, setSending] = useState(false);
  const [health, setHealth] = useState(null);
  const [logs, setLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [testCallSignal, setTestCallSignal] = useState(0);
  const [language, setLanguage] = useState(loadLanguage);
  const [tamilStyle, setTamilStyle] = useState(loadTamilStyle);

  const sendingRef = useRef(false);
  // The speech engine follows the selected language for STT and TTS voice choice.
  const voice = useVoice({ language });

  // Hash routing keeps views deep-linkable and gives Android/iOS back a target.
  useEffect(() => {
    const onHashChange = () => setTab(tabFromHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const changeLanguage = useCallback((value) => {
    const next = normalizeLanguage(value);
    setLanguage(next);
    saveLanguage(next);
  }, []);

  const changeTamilStyle = useCallback((value) => {
    const next = normalizeTamilStyle(value);
    setTamilStyle(next);
    saveTamilStyle(next);
  }, []);

  const navigate = useCallback((id) => {
    setTab(id);
    if (window.location.hash !== `#${id}`) window.location.hash = id;
  }, []);

  const refresh = useCallback(async ({ quiet = false } = {}) => {
    try {
      const [taskData, scheduleData] = await Promise.all([api.listTasks('all'), api.getSchedule()]);
      setTasks(taskData?.tasks ?? []);
      setSchedule(scheduleData?.blocks ?? []);
      if (scheduleData?.date) setDate(scheduleData.date);
      setLoadError(null);
    } catch (error) {
      if (!quiet) setLoadError(error.message);
    } finally {
      setLoading(false);
    }
  }, []);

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

  useEffect(() => {
    refresh();
    loadHealth();
    const id = setInterval(() => refresh({ quiet: true }), REFRESH_MS);
    return () => clearInterval(id);
  }, [refresh, loadHealth]);

  useEffect(() => {
    if (tab === 'activity') loadLogs();
    if (tab === 'settings') loadHealth();
  }, [tab, loadLogs, loadHealth]);

  /**
   * Single-flight agent turn. There is deliberately no retry: the backend may
   * already have executed tools before a network error surfaces.
   */
  const sendMessage = useCallback(
    async (rawText) => {
      const text = String(rawText ?? '').trim();
      if (!text || sendingRef.current) return null;

      sendingRef.current = true;
      setSending(true);
      setMessages((current) => [...current, { id: newId(), role: 'user', text, at: new Date().toISOString() }]);

      try {
        const data = await api.chat(text, { language, tamilStyle });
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
        if (Array.isArray(data?.schedule)) setSchedule(data.schedule);
        if (data?.date) setDate(data.date);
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
    [voice, language, tamilStyle],
  );

  const completeFromCall = useCallback(
    async (taskId) => {
      await api.completeTask(taskId);
      await refresh({ quiet: true });
    },
    [refresh],
  );

  const importGithub = useCallback(
    async (repo) => {
      const result = await api.githubImport(repo);
      await refresh({ quiet: true });
      return result;
    },
    [refresh],
  );

  const lastAgentMessage = useMemo(() => {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      if (messages[index].role === 'agent') return messages[index];
    }
    return null;
  }, [messages]);

  const healthy = health?.status === 'ok';

  return (
    <div className="min-h-svh md:pl-60">
      {/* Desktop sidebar — 240px fixed */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-surface/80 backdrop-blur md:flex">
        <div className="flex items-center gap-2 px-4 py-5">
          <span className="inline-flex size-9 items-center justify-center rounded-xl bg-accent/20 text-sm font-semibold text-accent-soft">
            S
          </span>
          <div>
            <p className="text-sm font-semibold tracking-wide text-ink">SILAN</p>
            <p className="text-[11px] text-muted">task execution agent</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-2">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`tap flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors ${
                  active
                    ? 'border border-line bg-raised text-ink'
                    : 'border border-transparent text-muted hover:bg-raised/60 hover:text-body'
                }`}
              >
                <Icon className={`size-4 ${active ? 'text-accent-soft' : ''}`} aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="space-y-2 px-4 py-4 text-[11px] text-muted">
          <div className="flex items-center gap-1.5">
            <Circle
              className={`size-2 ${healthy ? 'fill-good text-good' : 'fill-bad text-bad'}`}
              aria-hidden="true"
            />
            {healthy ? 'backend connected' : 'backend offline'}
          </div>
          <div className="flex items-center gap-1.5">
            <Database className="size-3" aria-hidden="true" />
            <span className="truncate">{health?.model ?? 'gemini'}</span>
          </div>
          <div className="tabular-nums">
            {tasks.filter((task) => task.status === 'pending').length} pending · {schedule.length} blocks
          </div>
        </div>
      </aside>

      <div className="flex min-h-svh flex-col">
        {/* Mobile top bar */}
        <header className="pt-safe sticky top-0 z-20 flex items-center justify-between border-b border-line bg-canvas/85 px-4 py-3 backdrop-blur md:hidden">
          <div className="flex items-center gap-2">
            <span className="inline-flex size-8 items-center justify-center rounded-lg bg-accent/20 text-xs font-semibold text-accent-soft">
              S
            </span>
            <div>
              <p className="text-sm font-semibold text-ink">SILAN</p>
              <p className="text-[10px] text-muted">{date}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-muted">
            {healthy ? (
              <Circle className="size-2 fill-good text-good" aria-hidden="true" />
            ) : (
              <WifiOff className="size-3.5 text-bad" aria-hidden="true" />
            )}
            {healthy ? 'live' : 'offline'}
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-4 md:px-8 md:pb-10 md:pt-8">
          {loadError ? (
            <div
              role="alert"
              className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-bad/30 bg-bad/10 px-3 py-2 text-sm text-bad"
            >
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => refresh()}
                className="text-xs underline underline-offset-2"
              >
                retry
              </button>
            </div>
          ) : null}

          {loading ? (
            <div className="flex min-h-[50vh] items-center justify-center text-sm text-muted">
              Loading your day…
            </div>
          ) : (
            <>
              {tab === 'overview' ? (
                <Overview
                  tasks={tasks}
                  schedule={schedule}
                  date={date}
                  sending={sending}
                  onSend={sendMessage}
                  onTestCall={() => setTestCallSignal((value) => value + 1)}
                  lastAgentMessage={lastAgentMessage}
                  voice={voice}
                  model={health?.model}
                />
              ) : null}

              {tab === 'chat' ? (
                <AgentChat
                  messages={messages}
                  sending={sending}
                  onSend={sendMessage}
                  voice={voice}
                  language={language}
                  tamilStyle={tamilStyle}
                  onLanguageChange={changeLanguage}
                  onTamilStyleChange={changeTamilStyle}
                />
              ) : null}

              {tab === 'tasks' ? <TaskBoard tasks={tasks} onChanged={() => refresh({ quiet: true })} /> : null}

              {tab === 'planner' ? (
                <DailyPlanner
                  schedule={schedule}
                  tasks={tasks}
                  date={date}
                  onPlanDay={() => sendMessage('Plan my day.')}
                  sending={sending}
                />
              ) : null}

              {tab === 'activity' ? (
                <ActivityLog logs={logs} loading={logsLoading} onRefresh={loadLogs} />
              ) : null}

              {tab === 'settings' ? (
                <Settings
                  health={health}
                  voice={voice}
                  language={language}
                  tamilStyle={tamilStyle}
                  onLanguageChange={changeLanguage}
                  onTamilStyleChange={changeTamilStyle}
                  onRefreshHealth={loadHealth}
                  onGithubImport={importGithub}
                />
              ) : null}
            </>
          )}
        </main>

        {/* Mobile bottom navigation — 44px targets, safe-area aware */}
        <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur md:hidden">
          <ul className="flex items-stretch justify-between px-1 pt-1">
            {NAV.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <li key={item.id} className="flex-1">
                  <button
                    type="button"
                    onClick={() => navigate(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`tap flex w-full flex-col items-center gap-0.5 rounded-lg px-1 py-1.5 text-[10px] ${
                      active ? 'text-accent-soft' : 'text-muted'
                    }`}
                  >
                    <Icon className="size-5" aria-hidden="true" />
                    {item.label}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>

      <IncomingCallModal
        testSignal={testCallSignal}
        voice={voice}
        onCompleteTask={completeFromCall}
      />
    </div>
  );
}
