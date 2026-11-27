import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  Loader2,
  Mic,
  MicOff,
  Pencil,
  Send,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import BrandEmblem from './BrandEmblem.jsx';
import { Spinner } from './ui.jsx';
import { LANGUAGES, TAMIL_STYLES, TASK_LANGUAGES, needsTamilStyle } from '../lib/languages.js';
import {
  formatTimeSlot,
  isOverdue,
  longDate,
  mergeText,
  metrics,
  minutesLabel,
} from '../lib/ui.js';



const SELECT_CLASS =
  'shrink-0 rounded-lg border border-line bg-surface px-2 py-1.5 text-[11px] text-body transition-colors duration-150 focus:border-line-strong focus:outline-none';

function Metric({ label, value, hint }) {
  return (
    <div>
      <dt className="text-[11px] text-muted">{label}</dt>
      <dd className="mt-0.5 font-mono text-[22px] leading-none tabular-nums text-ink">{value}</dd>
      {hint ? <dd className="mt-1 text-[11px] text-muted">{hint}</dd> : null}
    </div>
  );
}

function MessageBubble({ message, onEdit, canEdit }) {
  const isUser = message.role === 'user';
  return (
    <div className={`group flex animate-reveal items-center gap-2 ${isUser ? 'justify-end' : 'justify-start'}`}>
      {isUser && canEdit ? (
        <button
          type="button"
          onClick={() => onEdit(message)}
          aria-label="Edit this message"
          title="Edit and resend"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-line text-muted opacity-0 transition-colors duration-150 hover:text-ink focus-visible:opacity-100 group-hover:opacity-100"
        >
          <Pencil className="size-3.5" aria-hidden="true" />
        </button>
      ) : null}

      <div
        className={`max-w-[88%] rounded-2xl border px-4 py-3 text-[13px] leading-6 ${
          isUser
            ? 'border-line bg-raised text-ink'
            : message.error
              ? 'border-line-strong bg-surface text-ink'
              : 'border-line bg-surface text-body'
        }`}
      >
        <p className="whitespace-pre-wrap break-words">{message.text}</p>
        {message.editedAt ? <p className="mt-1 font-mono text-[11px] text-muted">edited</p> : null}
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
  issues,
  importedNumbers,
  onOpenGitHub,
  meetings = [],
  onImportGitHub,
  replyLanguage,
  tamilStyle,
  taskLanguage,
  onReplyLanguageChange,
  onTamilStyleChange,
  onTaskLanguageChange,
}) {
  const [input, setInput] = useState('');
  const [editingId, setEditingId] = useState(null);
  const prefixRef = useRef('');
  const feedRef = useRef(null);
  const textareaRef = useRef(null);

  const stats = useMemo(() => metrics(tasks), [tasks]);

  const todayBlocks = useMemo(
    () => (schedule ?? []).filter((block) => block.plan_date === date),
    [schedule, date],
  );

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

  // Compact the conversation card until there is a real thread to read.
  const compact = messages.length <= 2;
  const nextMeeting = meetings.find((meeting) => meeting.startsInMinutes >= 0) ?? null;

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
    onSend(text, editingId ? { editId: editingId } : undefined);
    setEditingId(null);
  };

  const startEdit = (message) => {
    if (sending) return;
    setEditingId(message.id);
    setInput(message.text);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      const end = textareaRef.current?.value.length ?? 0;
      textareaRef.current?.setSelectionRange(end, end);
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setInput('');
  };

  const startMic = () => {
    prefixRef.current = input.trim();
    voice.startListening({
      onTranscriptChange: (live) => setInput(mergeText(prefixRef.current, live)),
      onFinalTranscript: (transcript) => {
        setInput(mergeText(prefixRef.current, transcript));
        prefixRef.current = '';
      },
    });
  };

  return (
    <div className="flex flex-col gap-3 md:h-[calc(100svh-5rem)] md:min-h-0">
      {/* Attention line: quiet text, one action */}
      <section className="neu flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl p-3.5 text-[11px] sm:px-5 sm:py-4">
        <span className="font-medium text-ink">
          {blockerCount ? 'Needs attention' : 'Day is clear'}
        </span>
        {guard.overdue.length ? (
          <span className="text-muted">{guard.overdue.length} overdue</span>
        ) : null}
        {guard.unscheduledIssues.length ? (
          <button type="button" onClick={onOpenGitHub} className="text-muted hover:text-ink">
            {guard.unscheduledIssues.length} GitHub issues unscheduled
          </button>
        ) : null}
        {guard.overflow ? (
          <span className="text-muted">{minutesLabel(guard.plannedMinutes)} planned</span>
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
            className="ml-auto text-[11px] text-ink underline underline-offset-4 disabled:opacity-40"
          >
            Rebalance day
          </button>
        ) : null}
      </section>

      {/* Page header: context, not a greeting */}
      <header className="neu shrink-0 rounded-3xl p-3.5 sm:px-5 sm:py-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] text-muted">Workspace</p>
            <h1 className="mt-1 truncate text-xl font-medium tracking-tight text-ink">
              {longDate()}
            </h1>
          </div>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onOpenGitHub}
              className="text-[12px] text-muted transition-colors duration-150 hover:text-ink"
            >
              GitHub <span className="font-mono tabular-nums">{guard.openIssueCount}</span>
            </button>
            <button
              type="button"
              onClick={() => onSend('Plan my day.')}
              disabled={sending || stats.pending === 0}
              className="cta tap inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-[13px] font-medium disabled:opacity-40"
            >
              {sending ? <Spinner className="size-3.5" /> : null}
              Plan my day
            </button>
          </div>
        </div>

        <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-4 sm:gap-4">
          <Metric label="Done" value={stats.completed} hint={`of ${stats.total}`} />
          <Metric label="Pending" value={stats.pending} hint={minutesLabel(stats.pendingMinutes)} />
          <Metric
            label="High priority"
            value={stats.highPriority}
            hint={stats.overdue ? `${stats.overdue} overdue` : 'none overdue'}
          />
        </dl>

        {todayBlocks.length ? (
          <div className="mt-2 hidden max-w-[24rem] text-right md:block">
            <p className="text-[11px] text-muted">Planned today</p>
            <p className="mt-1 truncate font-mono text-[11px] text-body">
              {todayBlocks
                .slice(0, 3)
                .map((block) => `${formatTimeSlot(block.time_slot).split(' – ')[0]} ${block.title}`)
                .join(' · ')}
            </p>
          </div>
        ) : null}
      </header>

      {nextMeeting && nextMeeting.startsInMinutes <= 240 ? (
        <section className="neu flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl p-3.5 text-[11px] sm:px-5 sm:py-4">
          <span className="font-medium text-ink">{nextMeeting.title}</span>
          <span className="text-muted">
            {nextMeeting.startsInMinutes <= 0
              ? 'starting now'
              : `in ${nextMeeting.startsInMinutes} min`}
          </span>
          <span className="font-mono text-muted">
            {new Date(nextMeeting.startAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
          {nextMeeting.url ? (
            <a
              href={nextMeeting.url}
              target="_blank"
              rel="noopener noreferrer"
              className="ml-auto text-[11px] text-ink underline underline-offset-4"
            >
              Join meeting
            </a>
          ) : null}
        </section>
      ) : null}

      {/* Conversation */}
      <div className={`flex flex-col gap-3 md:min-h-0 md:flex-1 ${compact ? 'md:justify-center' : ''}`}>
        <div
          ref={feedRef}
          className={`rubber-band neu flex flex-col gap-3 overflow-y-auto rounded-3xl px-5 py-4 ${
            compact ? 'min-h-[220px] max-h-[420px]' : 'min-h-[40svh] md:min-h-0 md:flex-1'
          }`}
        >
          {messages.length === 0 ? (
            /* Centred inside the flex-1 feed: no dead band on tall viewports. */
            <div className="flex flex-1 items-center justify-center px-2 py-6">
              <div className="w-full max-w-md rounded-2xl border border-line bg-raised/50 p-6 text-center">
                <BrandEmblem className="mx-auto size-11" />
                <p className="mt-4 text-[14px] font-medium text-ink">Tell SILAN what needs doing</p>
                <p className="mx-auto mt-1 max-w-xs text-[12px] leading-5 text-muted">
                  English, Tamil or Tanglish in — validated tool calls against your own database.
                </p>

                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={onImportGitHub}
                    className="rounded-full border border-line px-3 py-2 text-[12px] leading-4 text-body transition-colors duration-150 hover:border-line-strong hover:text-ink"
                  >
                    Import {guard.unscheduledIssues.length} open GitHub issues
                  </button>
                  <button
                    type="button"
                    onClick={() => onSend('What meetings do I have coming up?')}
                    className="rounded-full border border-line px-3 py-2 text-[12px] leading-4 text-body transition-colors duration-150 hover:border-line-strong hover:text-ink"
                  >
                    Check upcoming meetings
                  </button>
                  <button
                    type="button"
                    onClick={() => onSend('Plan my day.')}
                    className="rounded-full border border-line px-3 py-2 text-[12px] leading-4 text-body transition-colors duration-150 hover:border-line-strong hover:text-ink"
                  >
                    Plan my day
                  </button>
                </div>
              </div>
            </div>
          ) : (
            messages.map((message) => (
              <MessageBubble
                key={message.id}
                message={message}
                onEdit={startEdit}
                canEdit={!sending}
              />
            ))
          )}

          {sending ? (
            <div className="flex items-center gap-2 px-1 text-[11px] text-muted">
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              Working through your tools
            </div>
          ) : null}
        </div>

        {/* Composer */}
        <div className="neu rounded-3xl p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          {editingId ? (
            <div className="mb-1 flex items-center gap-2 px-2 py-1 text-[11px] text-muted">
              <Pencil className="size-3" aria-hidden="true" />
              Editing message — sending replaces it and clears later replies
              <button
                type="button"
                onClick={cancelEdit}
                className="ml-auto inline-flex items-center gap-1 text-muted transition-colors duration-150 hover:text-ink"
              >
                <X className="size-3" aria-hidden="true" />
                Cancel
              </button>
            </div>
          ) : null}

          <div className="no-scrollbar -mx-0.5 mb-1 flex items-center gap-1.5 overflow-x-auto px-2.5 pb-1.5">
            <select
              value={replyLanguage}
              onChange={(event) => onReplyLanguageChange?.(event.target.value)}
              aria-label="Reply language"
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
                className={SELECT_CLASS}
              >
                {TAMIL_STYLES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : null}

            <select
              value={taskLanguage}
              onChange={(event) => onTaskLanguageChange?.(event.target.value)}
              aria-label="Board task language"
              className={SELECT_CLASS}
            >
              {TASK_LANGUAGES.map((option) => (
                <option key={option.value} value={option.value}>
                  Tasks: {option.label}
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
                if (event.key === 'Escape' && editingId) {
                  event.preventDefault();
                  cancelEdit();
                }
              }}
              rows={1}
              disabled={sending}
              placeholder="Ask, plan, or speak"
              className="max-h-[10.5rem] min-h-[2.75rem] flex-1 resize-none bg-transparent px-2 py-2 text-base leading-6 text-ink placeholder:text-muted focus:outline-none disabled:opacity-60 md:text-[13px]"
            />

            <div className="flex shrink-0 items-center gap-1.5 pb-0.5">
              {voice.ttsSupported ? (
                <button
                  type="button"
                  onClick={() => voice.setAutoSpeak(!voice.autoSpeak)}
                  aria-pressed={voice.autoSpeak}
                  aria-label={voice.autoSpeak ? 'Mute spoken replies' : 'Speak replies aloud'}
                  className={`inline-flex size-11 items-center justify-center rounded-xl border transition-colors duration-150 ${
                    voice.autoSpeak
                      ? 'border-line-strong bg-raised text-ink'
                      : 'border-line text-muted hover:text-ink'
                  }`}
                >
                  {voice.autoSpeak ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
                </button>
              ) : null}

              {voice.speaking ? (
                <button
                  type="button"
                  onClick={voice.stopSpeaking}
                  aria-label="Stop speaking"
                  className="inline-flex size-11 items-center justify-center rounded-xl border border-line text-muted transition-colors duration-150 hover:text-ink"
                >
                  <Square className="size-3.5" />
                </button>
              ) : null}

              {voice.sttSupported ? (
                <button
                  type="button"
                  onClick={voice.listening ? voice.stopListening : startMic}
                  disabled={sending}
                  aria-label={voice.listening ? 'Stop listening' : 'Speak your command'}
                  className={`inline-flex size-11 items-center justify-center rounded-xl border transition-colors duration-150 disabled:opacity-40 ${
                    voice.listening
                      ? 'border-line-strong bg-raised text-ink'
                      : 'border-line text-muted hover:text-ink'
                  }`}
                >
                  <Mic className="size-4" />
                </button>
              ) : (
                <span
                  title="Speech recognition is unavailable in this browser. Typing works."
                  className="inline-flex size-11 items-center justify-center rounded-xl border border-line text-muted"
                >
                  <MicOff className="size-4" />
                </span>
              )}

              <button
                type="button"
                onClick={submit}
                disabled={sending || !input.trim()}
                aria-label="Send message"
                className="cta inline-flex size-11 items-center justify-center rounded-xl disabled:cursor-not-allowed disabled:opacity-40"
              >
                {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 px-2 pt-1">
            {voice.listening ? (
              <span className="inline-flex items-center gap-1.5 text-[11px] text-muted">
                <AudioLines className="size-3.5" aria-hidden="true" />
                Listening — pause to finish
              </span>
            ) : voice.sttError ? (
              <span className="text-[11px] text-ink">{voice.sttError}</span>
            ) : voice.ttsError ? (
              <span className="text-[11px] text-ink">{voice.ttsError}</span>
            ) : (
              <span className="text-[11px] text-muted">Enter to send · Shift+Enter for a new line</span>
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
