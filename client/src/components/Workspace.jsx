import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  CalendarClock,
  CheckCircle2,
  Flame,
  GitPullRequest,
  Globe2,
  Loader2,
  Mic,
  MicOff,
  PhoneCall,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Timer,
  TriangleAlert,
  Volume2,
  VolumeX,
} from 'lucide-react';
import BrandEmblem from './BrandEmblem.jsx';
import { Badge, Spinner, ToolChip } from './ui.jsx';
import {
  LANGUAGES,
  TAMIL_STYLES,
  TASK_LANGUAGES,
  needsTamilStyle,
} from '../lib/languages.js';
import {
  formatTimeSlot,
  greeting,
  isOverdue,
  longDate,
  mergeText,
  metrics,
  minutesLabel,
  relativeTime,
} from '../lib/ui.js';

const EXAMPLES = [
  'Finish project, study 2 hours, 3 PM meeting, submit assignment tomorrow. Plan my day.',
  'Add a high-priority task to finish the landing page tonight.',
  'How many GitHub issues are open, and is anything overdue?',
];

const SELECT_CLASS =
  'rounded-lg border border-white/[0.07] bg-white/[0.03] px-1.5 py-1 text-[10px] text-body transition-colors duration-300 focus:border-amethyst/50 focus:outline-none';

function Metric({ label, value, hint, tone = 'text-ink', icon: Icon }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 text-[9.5px] font-medium uppercase tracking-[0.14em] text-muted">
        {Icon ? <Icon className={`size-3 ${tone}`} aria-hidden="true" /> : null}
        {label}
      </div>
      <p className={`mt-0.5 font-mono text-lg font-medium leading-none tabular-nums ${tone}`}>{value}</p>
      {hint ? <p className="mt-0.5 truncate text-[9.5px] text-line-strong">{hint}</p> : null}
    </div>
  );
}

function MessageBubble({ message }) {
  const isUser = message.role === 'user';
  return (
    <div className={`flex animate-reveal ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[88%] rounded-2xl border px-3.5 py-2.5 text-[13.5px] leading-6 ${
          isUser
            ? 'rounded-br-md border-accent/25 bg-gradient-to-br from-accent/25 via-accent/10 to-amber/[0.06] text-ink'
            : message.error
              ? 'rounded-bl-md border-bad/30 bg-bad/10 text-bad'
              : 'glass-inset rounded-bl-md text-body'
        }`}
      >
        <p className="whitespace-pre-wrap break-words">{message.text}</p>

        {!isUser && message.toolCalls?.length ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {message.toolCalls.map((call, index) => (
              <ToolChip
                key={`${call.name}-${index}`}
                name={call.name}
                status={call.status}
                summary={JSON.stringify(call.args ?? {})}
              />
            ))}
          </div>
        ) : null}

        <div className="mt-1.5 flex items-center gap-2 font-mono text-[9.5px] text-line-strong">
          <span>{isUser ? 'you' : (message.model ?? 'silan')}</span>
          {message.at ? <span>· {relativeTime(message.at)}</span> : null}
          {!isUser && message.toolCalls?.length ? <span>· {message.toolCalls.length} tools</span> : null}
        </div>
      </div>
    </div>
  );
}

export default function Workspace({
  tasks,
  schedule,
  date,
  messages,
  sending,
  onSend,
  voice,
  model,
  issues,
  importedNumbers,
  onOpenGitHub,
  onTestCall,
  replyLanguage,
  tamilStyle,
  taskLanguage,
  onReplyLanguageChange,
  onTamilStyleChange,
  onTaskLanguageChange,
}) {
  const [input, setInput] = useState('');
  const prefixRef = useRef('');
  const feedRef = useRef(null);
  const textareaRef = useRef(null);

  const stats = useMemo(() => metrics(tasks), [tasks]);

  const todayBlocks = useMemo(
    () => (schedule ?? []).filter((block) => block.plan_date === date),
    [schedule, date],
  );

  // Proactive guard: what is slipping, what is unscheduled, is the day overloaded?
  const guard = useMemo(() => {
    const overdue = tasks.filter(isOverdue);
    const openIssues = (issues?.issues ?? []).filter((issue) => issue.state === 'open');
    const unscheduledIssues = openIssues.filter((issue) => !importedNumbers?.has(issue.number));
    const plannedMinutes = todayBlocks
      .filter((block) => block.block_type === 'task')
      .reduce((sum, block) => sum + slotMinutes(block.time_slot), 0);

    return {
      overdue,
      unscheduledIssues,
      plannedMinutes,
      overflow: plannedMinutes > 480,
      openIssueCount: issues?.totals?.open ?? openIssues.length,
    };
  }, [tasks, issues, importedNumbers, todayBlocks]);

  const blockerCount =
    guard.overdue.length + guard.unscheduledIssues.length + (guard.overflow ? 1 : 0);

  // Auto-expanding composer, so a long spoken sentence stays visible.
  useEffect(() => {
    const node = textareaRef.current;
    if (!node) return;
    node.style.height = 'auto';
    node.style.height = `${Math.min(node.scrollHeight, 168)}px`;
  }, [input]);

  useEffect(() => {
    const node = feedRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, sending]);

  const submit = () => {
    const text = input.trim();
    if (!text || sending) return;
    setInput('');
    onSend(text);
  };

  const startMic = () => {
    prefixRef.current = input.trim();
    voice.startListening({
      // Stream every partial straight into the visible textarea.
      onTranscriptChange: (live) => setInput(mergeText(prefixRef.current, live)),
      onFinalTranscript: (transcript) => {
        setInput(mergeText(prefixRef.current, transcript));
        prefixRef.current = '';
      },
    });
  };

  return (
    <div className="flex h-[calc(100svh-10rem)] min-h-0 flex-col gap-2.5 md:h-[calc(100svh-5rem)] md:gap-3">
      {/* Proactive focus brief: overdue / unscheduled / overflow */}
      <section className="glass flex flex-wrap items-center gap-2 rounded-3xl px-3.5 py-2.5">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink">
          <Sparkles className="size-3.5 text-accent-soft" aria-hidden="true" />
          Daily focus
        </span>

        <Badge tone={blockerCount ? 'warn' : 'good'}>
          {blockerCount ? `${blockerCount} to handle` : 'all clear'}
        </Badge>

        {guard.overdue.length ? (
          <span
            title={guard.overdue.map((task) => task.title).slice(0, 3).join(' · ')}
            className="inline-flex items-center gap-1 rounded-full border border-bad/30 bg-bad/10 px-2 py-0.5 font-mono text-[10px] text-bad"
          >
            <Flame className="size-3" aria-hidden="true" />
            {guard.overdue.length} overdue
          </span>
        ) : null}

        {guard.unscheduledIssues.length ? (
          <button
            type="button"
            onClick={onOpenGitHub}
            className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-body transition-all duration-300 hover:border-white/25 hover:text-ink"
          >
            <GitPullRequest className="size-3" aria-hidden="true" />
            {guard.unscheduledIssues.length} GitHub unscheduled
          </button>
        ) : null}

        {guard.overflow ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber/30 bg-amber/10 px-2 py-0.5 font-mono text-[10px] text-amber">
            <TriangleAlert className="size-3" aria-hidden="true" />
            {minutesLabel(guard.plannedMinutes)} planned
          </span>
        ) : null}

        {blockerCount ? (
          <button
            type="button"
            onClick={() =>
              onSend(
                'Rebalance my day: reschedule overdue and unfinished work into free slots without conflicts.',
              )
            }
            disabled={sending}
            className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/15 px-2.5 py-1 text-[10.5px] font-medium text-accent-soft transition-all duration-300 hover:bg-accent/25 disabled:opacity-40"
          >
            <RotateCcw className="size-3" aria-hidden="true" />
            Auto-Rebalance Day
          </button>
        ) : null}
      </section>

      {/* Compact briefing */}
      <header className="glass shrink-0 rounded-3xl px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div className="min-w-0">
            <p className="text-[9.5px] font-medium uppercase tracking-[0.2em] text-accent-soft">
              {longDate()}
            </p>
            <h1 className="mt-0.5 truncate text-lg font-semibold tracking-tight text-ink md:text-xl">
              {greeting()}, here is your day.
            </h1>
            <p className="mt-0.5 truncate font-mono text-[9.5px] text-muted">
              {model ?? 'gemini'} · {date}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSend('Plan my day.')}
              disabled={sending || stats.pending === 0}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-br from-accent to-amber px-2.5 py-1.5 text-[10.5px] font-semibold text-[#1a120e] shadow-[0_6px_18px_rgba(224,122,95,0.28)] transition-all duration-300 hover:brightness-110 disabled:opacity-40 disabled:shadow-none"
            >
              {sending ? <Spinner className="size-3" /> : <Sparkles className="size-3" aria-hidden="true" />}
              Plan my day
            </button>

            <button
              type="button"
              onClick={onOpenGitHub}
              className="inline-flex items-center gap-1.5 rounded-2xl border border-white/[0.09] px-2.5 py-1.5 text-[10.5px] text-muted transition-all duration-300 hover:border-white/20 hover:text-ink"
            >
              <GitPullRequest className="size-3.5" aria-hidden="true" />
              <span className="font-mono">{guard.openIssueCount}</span>
            </button>

            <button
              type="button"
              onClick={onTestCall}
              aria-label="Test agent call"
              className="inline-flex items-center justify-center rounded-2xl border border-white/[0.09] px-2 py-1.5 text-muted transition-all duration-300 hover:border-white/20 hover:text-ink"
            >
              <PhoneCall className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/[0.06] pt-2.5">
          <Metric
            icon={CheckCircle2}
            label="Done"
            value={stats.completed}
            hint={`of ${stats.total}`}
            tone="text-good"
          />
          <Metric icon={Timer} label="Pending" value={stats.pending} hint={minutesLabel(stats.pendingMinutes)} />
          <Metric
            icon={Flame}
            label="High"
            value={stats.highPriority}
            hint={stats.overdue ? `${stats.overdue} overdue` : 'none overdue'}
            tone={stats.highPriority ? 'text-amber' : 'text-ink'}
          />

          <div className="hidden min-w-0 items-center gap-1.5 md:ml-auto md:flex">
            <CalendarClock className="size-3 shrink-0 text-line-strong" aria-hidden="true" />
            <div className="no-scrollbar flex max-w-full items-center gap-1 overflow-x-auto">
              {todayBlocks.length ? (
                todayBlocks.slice(0, 5).map((block) => (
                  <span
                    key={block.id}
                    title={block.title}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] transition-all duration-300 ${
                      block.block_type === 'break'
                        ? 'border-white/[0.06] text-line-strong'
                        : 'border-white/[0.1] bg-white/[0.03] text-body'
                    }`}
                  >
                    <span className="font-mono text-[8.5px] text-muted">
                      {formatTimeSlot(block.time_slot).split(' – ')[0]}
                    </span>
                    <span className="max-w-[7rem] truncate">{block.title}</span>
                  </span>
                ))
              ) : (
                <span className="text-[9.5px] text-line-strong">No blocks yet.</span>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Conversation stream */}
      <div className="flex min-h-0 flex-1 flex-col gap-2.5">
        <div
          ref={feedRef}
          className="glass flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto rounded-3xl px-3.5 py-3 md:gap-3 md:px-4 md:py-3.5"
        >
          {messages.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-start gap-2 px-2 py-2 text-center md:justify-center md:gap-2.5 md:py-6">
              <BrandEmblem className="size-9 md:size-10" />
              <div>
                <p className="text-[13px] font-medium text-ink">Tell SILAN what needs doing</p>
                <p className="mx-auto mt-0.5 max-w-sm text-[11px] leading-5 text-muted">
                  Plain language in — English, Tamil or Tanglish — and validated tool calls run
                  against your own local database.
                </p>
              </div>
              <div className="flex w-full max-w-md flex-col gap-1">
                {EXAMPLES.map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => setInput(example)}
                    className="glass-soft glass-hover rounded-2xl px-2.5 py-1.5 text-left text-[10.5px] leading-4 text-muted hover:text-body"
                  >
                    {example}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message) => <MessageBubble key={message.id} message={message} />)
          )}

          {sending ? (
            <div className="flex items-center gap-2 px-1 text-[10.5px] text-muted">
              <Loader2 className="size-3.5 animate-spin text-amethyst-soft" aria-hidden="true" />
              working through your tools…
            </div>
          ) : null}
        </div>

        {/* Composer capsule with compact language controls */}
        <div className="glass rounded-3xl p-2">
          <div className="flex flex-wrap items-center gap-1.5 px-1.5 pb-1">
            <Globe2 className="size-3 text-line-strong" aria-hidden="true" />
            <select
              value={replyLanguage}
              onChange={(event) => onReplyLanguageChange?.(event.target.value)}
              aria-label="Reply language"
              title="Language SILAN speaks back to you"
              className={SELECT_CLASS}
            >
              {LANGUAGES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>

            {needsTamilStyle(replyLanguage) ? (
              <select
                value={tamilStyle}
                onChange={(event) => onTamilStyleChange?.(event.target.value)}
                aria-label="Tamil register"
                title="Tamil register for replies"
                className={SELECT_CLASS}
              >
                {TAMIL_STYLES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : null}

            <span className="ml-1 text-[8.5px] uppercase tracking-[0.12em] text-line-strong">tasks</span>
            <select
              value={taskLanguage}
              onChange={(event) => onTaskLanguageChange?.(event.target.value)}
              aria-label="Board task language"
              title="Language stored task titles are written in"
              className={SELECT_CLASS}
            >
              {TASK_LANGUAGES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  submit();
                }
              }}
              rows={1}
              disabled={sending}
              placeholder={sending ? 'waiting for this turn…' : 'Ask, plan, or speak…'}
              className="max-h-[10.5rem] min-h-[2.5rem] flex-1 resize-none bg-transparent px-2.5 py-1.5 text-[13px] leading-6 text-ink placeholder:text-line-strong focus:outline-none disabled:opacity-60"
            />

            <div className="flex shrink-0 items-center gap-1 pb-0.5">
              {voice.ttsSupported ? (
                <button
                  type="button"
                  onClick={() => voice.setAutoSpeak(!voice.autoSpeak)}
                  aria-pressed={voice.autoSpeak}
                  aria-label={voice.autoSpeak ? 'Mute spoken replies' : 'Speak replies aloud'}
                  className={`inline-flex size-8 items-center justify-center rounded-2xl border transition-all duration-300 ${
                    voice.autoSpeak
                      ? 'border-amethyst/40 bg-amethyst/15 text-amethyst-soft'
                      : 'border-white/[0.07] text-muted hover:text-ink'
                  }`}
                >
                  {voice.autoSpeak ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
                </button>
              ) : null}

              {voice.speaking ? (
                <button
                  type="button"
                  onClick={voice.stopSpeaking}
                  aria-label="Stop speaking"
                  className="inline-flex size-8 items-center justify-center rounded-2xl border border-white/[0.07] text-muted transition-all duration-300 hover:text-ink"
                >
                  <Square className="size-3" />
                </button>
              ) : null}

              {voice.sttSupported ? (
                <button
                  type="button"
                  onClick={voice.listening ? voice.stopListening : startMic}
                  disabled={sending}
                  aria-label={voice.listening ? 'Stop listening' : 'Speak your command'}
                  className={`inline-flex size-8 items-center justify-center rounded-2xl border transition-all duration-300 disabled:opacity-40 ${
                    voice.listening
                      ? 'border-accent/50 bg-accent/20 text-accent-soft'
                      : 'border-white/[0.07] text-muted hover:border-white/20 hover:text-ink'
                  }`}
                >
                  <Mic className="size-3.5" />
                </button>
              ) : (
                <span
                  title="Speech recognition is unavailable in this browser (iOS Safari). Typing works."
                  className="inline-flex size-8 items-center justify-center rounded-2xl border border-white/[0.05] text-line-strong"
                >
                  <MicOff className="size-3.5" />
                </span>
              )}

              <button
                type="button"
                onClick={submit}
                disabled={sending || !input.trim()}
                aria-label="Send message"
                className="inline-flex size-8 items-center justify-center rounded-2xl bg-gradient-to-br from-accent to-amber text-[#1a120e] shadow-[0_6px_18px_rgba(224,122,95,0.32)] transition-all duration-300 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
              >
                {sending ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 px-2.5">
            {voice.listening ? (
              <span className="inline-flex items-center gap-1.5 font-mono text-[9.5px] text-accent-soft">
                <AudioLines className="size-3" aria-hidden="true" />
                listening… pause 3.5s to finish
              </span>
            ) : voice.sttError ? (
              <span className="text-[9.5px] text-amber">{voice.sttError}</span>
            ) : voice.ttsError ? (
              <span className="text-[9.5px] text-amber">{voice.ttsError}</span>
            ) : (
              <span className="text-[9.5px] text-line-strong">
                Enter sends · Shift+Enter newline · one request at a time
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function slotMinutes(timeSlot) {
  const [from, to] = String(timeSlot ?? '').split('-');
  const [fh, fm] = (from ?? '0:0').split(':').map(Number);
  const [th, tm] = (to ?? '0:0').split(':').map(Number);
  const value = th * 60 + tm - (fh * 60 + fm);
  return Number.isFinite(value) && value > 0 ? value : 0;
}
