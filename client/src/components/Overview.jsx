import { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  Flame,
  Loader2,
  Mic,
  MicOff,
  PhoneCall,
  Send,
  Sparkles,
  Timer,
} from 'lucide-react';
import { Card, EmptyState, SectionHeading, Spinner, ToolChip } from './ui.jsx';
import { formatTimeSlot, greeting, longDate, mergeText, metrics, minutesLabel } from '../lib/ui.js';

const SUGGESTIONS = [
  'Finish project, study 2 hours, 3 PM meeting, submit assignment tomorrow. Plan my day.',
  'Add a high-priority task to finish the landing page tonight.',
  'What is still pending? Prioritise the list.',
  'How am I doing this week?',
];

function MetricCard({ icon: Icon, label, value, hint, tone = 'text-ink' }) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-muted">{label}</span>
        <Icon className={`size-4 ${tone}`} aria-hidden="true" />
      </div>
      <p className={`mt-2 text-2xl font-semibold tabular-nums ${tone}`}>{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-muted">{hint}</p> : null}
    </Card>
  );
}

export default function Overview({ tasks, schedule, date, sending, onSend, onTestCall, lastAgentMessage, voice, model }) {
  const [input, setInput] = useState('');
  // Text typed before the mic opened, kept in front of the live transcript.
  const prefixRef = useRef('');
  const stats = useMemo(() => metrics(tasks), [tasks]);
  const todayBlocks = useMemo(
    () => (schedule ?? []).filter((block) => block.plan_date === date),
    [schedule, date],
  );

  const submit = () => {
    const text = input.trim();
    if (!text || sending) return;
    setInput('');
    onSend(text);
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
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-accent-soft">Today</p>
          <h1 className="mt-1 text-2xl font-semibold text-ink sm:text-3xl">
            {greeting()}, here is your day.
          </h1>
          <p className="mt-1 text-sm text-muted">
            {longDate()}
            {model ? <span className="ml-2 text-xs text-line-strong">· {model}</span> : null}
          </p>
        </div>
        <button
          type="button"
          onClick={onTestCall}
          className="tap inline-flex items-center gap-2 rounded-xl border border-accent/40 bg-accent/10 px-3 py-2 text-sm font-medium text-accent-soft transition-colors hover:bg-accent/20"
        >
          <PhoneCall className="size-4" aria-hidden="true" />
          Test Agent Call
        </button>
      </header>

      <div className="grid grid-cols-3 gap-3">
        <MetricCard
          icon={BadgeCheck}
          label="Completed"
          value={stats.completed}
          tone="text-good"
          hint={`of ${stats.total} tasks`}
        />
        <MetricCard
          icon={Timer}
          label="Pending"
          value={stats.pending}
          hint={stats.pending ? minutesLabel(stats.pendingMinutes) : 'clear'}
        />
        <MetricCard
          icon={Flame}
          label="High priority"
          value={stats.highPriority}
          tone={stats.highPriority ? 'text-bad' : 'text-ink'}
          hint={stats.overdue ? `${stats.overdue} overdue` : 'none overdue'}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="p-4 lg:col-span-3">
          <SectionHeading
            title="Ask SILAN"
            description="Plain language in, real database changes out."
            action={<Sparkles className="mt-1 size-4 text-accent-soft" aria-hidden="true" />}
          />

          <div className="rounded-xl border border-line bg-canvas/60 p-2">
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  submit();
                }
              }}
              rows={3}
              placeholder="e.g. Finish project, study 2 hours, 3 PM meeting, submit assignment tomorrow. Plan my day."
              className="w-full resize-none bg-transparent px-2 py-1 text-sm text-body placeholder:text-line-strong focus:outline-none"
            />

            {voice.listening ? (
              <p className="px-2 pb-1 text-xs text-accent-soft">
                Listening… speak freely, the mic closes after 3.5s of silence.
              </p>
            ) : null}

            <div className="flex items-center justify-between gap-2 px-1 pt-1">
              <div className="flex items-center gap-1">
                {voice.sttSupported ? (
                  <button
                    type="button"
                    onClick={voice.listening ? voice.stopListening : startMic}
                    aria-label={voice.listening ? 'Stop listening' : 'Speak your command'}
                    className={`tap inline-flex items-center justify-center rounded-lg border px-2.5 transition-colors ${
                      voice.listening
                        ? 'border-accent/60 bg-accent/20 text-accent-soft'
                        : 'border-line text-muted hover:text-ink'
                    }`}
                  >
                    <Mic className="size-4" aria-hidden="true" />
                  </button>
                ) : (
                  <span
                    title="Speech recognition is not available in this browser (iOS Safari). Typing still works."
                    className="tap inline-flex items-center justify-center rounded-lg border border-line px-2.5 text-line-strong"
                  >
                    <MicOff className="size-4" aria-hidden="true" />
                  </span>
                )}
                <span className="text-[11px] text-line-strong">
                  {voice.sttSupported ? 'voice or text' : 'text only on this browser'}
                </span>
              </div>

              <button
                type="button"
                onClick={submit}
                disabled={sending || !input.trim()}
                className="tap inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white transition-opacity hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-40"
              >
                {sending ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="size-4" aria-hidden="true" />
                )}
                {sending ? 'Working' : 'Run'}
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                disabled={sending}
                onClick={() => setInput(suggestion)}
                className="rounded-full border border-line bg-raised/60 px-2.5 py-1 text-left text-[11px] text-muted transition-colors hover:border-line-strong hover:text-body disabled:opacity-40"
              >
                {suggestion.length > 46 ? `${suggestion.slice(0, 46)}…` : suggestion}
              </button>
            ))}
          </div>

          {voice.sttError ? <p className="mt-3 text-xs text-warn">{voice.sttError}</p> : null}

          {lastAgentMessage ? (
            <div className="mt-4 animate-rise rounded-xl border border-line bg-raised/50 p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-line-strong">Last run</p>
              <p className="mt-1 text-sm text-body">{lastAgentMessage.text}</p>
              {lastAgentMessage.toolCalls?.length ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {lastAgentMessage.toolCalls.map((call, index) => (
                    <ToolChip key={`${call.name}-${index}`} name={call.name} status={call.status} />
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </Card>

        <Card className="p-4 lg:col-span-2">
          <SectionHeading
            title="Today's timeline"
            description={todayBlocks.length ? `${todayBlocks.length} blocks planned` : 'No plan yet'}
            action={<CalendarClock className="mt-1 size-4 text-muted" aria-hidden="true" />}
          />

          {todayBlocks.length ? (
            <ol className="space-y-2">
              {todayBlocks.map((block) => (
                <li
                  key={block.id}
                  className={`flex items-start gap-3 rounded-xl border px-3 py-2 ${
                    block.block_type === 'break'
                      ? 'border-dashed border-line bg-transparent'
                      : 'border-line bg-raised/60'
                  }`}
                >
                  <span className="w-24 shrink-0 font-mono text-[11px] leading-5 text-muted">
                    {formatTimeSlot(block.time_slot)}
                  </span>
                  <span
                    className={`min-w-0 flex-1 truncate text-sm ${
                      block.block_type === 'break' ? 'italic text-line-strong' : 'text-body'
                    }`}
                  >
                    {block.title}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <EmptyState
              icon={CalendarClock}
              title="Nothing scheduled today"
              hint='Ask SILAN to "plan my day" and the hourly blocks will appear here.'
            />
          )}

          <button
            type="button"
            disabled={sending || stats.pending === 0}
            onClick={() => onSend('Plan my day.')}
            className="tap mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-line bg-raised px-3 py-2 text-sm text-body transition-colors hover:border-line-strong disabled:cursor-not-allowed disabled:opacity-40"
          >
            {sending ? <Spinner /> : <ArrowRight className="size-4" aria-hidden="true" />}
            Plan my day
          </button>
        </Card>
      </div>
    </div>
  );
}
