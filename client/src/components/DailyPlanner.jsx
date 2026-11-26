import { useMemo } from 'react';
import { CalendarClock, CalendarPlus, Coffee, ListChecks, Sparkles } from 'lucide-react';
import { Card, EmptyState, SectionHeading, Spinner } from './ui.jsx';
import QuickDateStrip from './QuickDateStrip.jsx';
import { api } from '../lib/api.js';
import { formatTimeSlot, googleCalendarUrl, minutesLabel, priorityMeta } from '../lib/ui.js';

function blockMinutes(slot) {
  const [from, to] = String(slot ?? '').split('-');
  const [fh, fm] = (from ?? '0:0').split(':').map(Number);
  const [th, tm] = (to ?? '0:0').split(':').map(Number);
  const value = th * 60 + tm - (fh * 60 + fm);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export default function DailyPlanner({
  schedule,
  tasks,
  date,
  selectedDate = date,
  onSelectDate,
  markers,
  onPlanDay,
  sending,
}) {
  const blocks = useMemo(
    () =>
      [...(schedule ?? [])]
        .filter((block) => !selectedDate || block.plan_date === selectedDate)
        .sort((a, b) => (a.time_slot < b.time_slot ? -1 : 1)),
    [schedule, selectedDate],
  );

  const byId = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);
  const longest = useMemo(
    () => Math.max(60, ...blocks.map((block) => blockMinutes(block.time_slot))),
    [blocks],
  );
  const totalMinutes = blocks
    .filter((block) => block.block_type === 'task')
    .reduce((sum, block) => sum + blockMinutes(block.time_slot), 0);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">Daily planner</h1>
          <p className="mt-1 font-mono text-[11px] text-muted">
            {selectedDate} · {blocks.length} blocks · {minutesLabel(totalMinutes)} of focused work
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onPlanDay?.(selectedDate)}
            disabled={sending}
            className="tap inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-br from-accent to-amber px-3 py-1.5 text-[12px] font-semibold text-[#1a120e] shadow-[0_6px_20px_rgba(224,122,95,0.32)] transition-all duration-300 hover:brightness-110 disabled:opacity-40 disabled:shadow-none"
          >
            {sending ? (
              <Spinner className="size-4" />
            ) : (
              <Sparkles className="size-4" aria-hidden="true" />
            )}
            Plan my day
          </button>

          <a
            href={api.icsUrl(selectedDate)}
            download={`silan-${selectedDate}.ics`}
            className="tap inline-flex items-center gap-1.5 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-[12px] text-body transition-all duration-300 hover:border-white/20 hover:bg-white/[0.06]"
          >
            <CalendarPlus className="size-4 text-accent-soft" aria-hidden="true" />
            Download .ics
          </a>
        </div>
      </header>

      <QuickDateStrip
        value={selectedDate}
        onChange={(iso) => onSelectDate?.(iso)}
        markers={markers}
        className="rounded-2xl border border-white/[0.06] bg-white/[0.02] px-2 py-1.5"
      />

      <Card className="p-4">
        <SectionHeading
          title="Hourly timeline"
          description="Conflict-free blocks written by generateDailyPlan. Import the .ics into Google, Apple or Android Calendar."
          action={<CalendarClock className="mt-1 size-4 text-muted" aria-hidden="true" />}
        />

        {blocks.length === 0 ? (
          <EmptyState
            icon={ListChecks}
            title="No blocks for this date yet"
            hint="Ask SILAN to plan your day — pending tasks get slotted into fixed hourly windows."
            action={
              <button
                type="button"
                onClick={() => onPlanDay?.(selectedDate)}
                disabled={sending}
                className="tap mt-2 inline-flex items-center gap-1.5 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-[12px] text-body transition-all duration-300 hover:border-white/20 disabled:opacity-40"
              >
                <Sparkles className="size-4" aria-hidden="true" />
                Plan my day
              </button>
            }
          />
        ) : (
          <ol className="relative space-y-2 pl-4">
            <span
              aria-hidden="true"
              className="absolute inset-y-2 left-1.5 w-px bg-line"
            />
            {blocks.map((block) => {
              const task = block.task_id ? byId.get(block.task_id) : null;
              const isBreak = block.block_type === 'break';
              const meta = priorityMeta(task?.priority);
              const width = Math.max(8, Math.round((blockMinutes(block.time_slot) / longest) * 100));

              return (
                <li key={block.id} className="relative">
                  <span
                    aria-hidden="true"
                    className={`absolute -left-4 top-3 size-2 rounded-full ring-4 ring-surface ${
                      isBreak ? 'bg-line-strong' : meta.dot
                    }`}
                  />
                  <div
                    className={`rounded-2xl border px-3 py-2 transition-all duration-300 ${
                      isBreak
                        ? 'border-dashed border-white/[0.07] bg-transparent'
                        : 'border-white/[0.08] bg-white/[0.03] hover:border-white/[0.16] hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        {isBreak ? (
                          <Coffee className="size-3.5 shrink-0 text-line-strong" aria-hidden="true" />
                        ) : (
                          <span className={`size-1.5 shrink-0 rounded-full ${meta.dot}`} aria-hidden="true" />
                        )}
                        <p
                          className={`truncate text-sm ${
                            isBreak ? 'italic text-line-strong' : 'text-ink'
                          }`}
                        >
                          {block.title}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="font-mono text-[11px] text-muted">
                          {formatTimeSlot(block.time_slot)}
                        </span>
                        <a
                          href={googleCalendarUrl({
                            planDate: block.plan_date ?? date,
                            timeSlot: block.time_slot,
                            title: block.title,
                            details: isBreak
                              ? 'Break from the SILAN daily plan.'
                              : `SILAN plan block${task ? ` · ${task.priority} priority` : ''}`,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Add ${block.title} to Google Calendar`}
                          title="Add to Google Calendar"
                          className="tap inline-flex items-center justify-center rounded-md border border-line px-1.5 text-muted transition-colors hover:border-accent/50 hover:text-accent-soft"
                        >
                          <CalendarPlus className="size-3.5" aria-hidden="true" />
                        </a>
                      </div>
                    </div>

                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1 flex-1 overflow-hidden rounded-full bg-black/40">
                        <div
                          className={`h-full rounded-full ${
                            isBreak ? 'bg-line-strong' : task?.priority === 'high' ? 'bg-gradient-to-r from-accent to-bad/80' : 'bg-gradient-to-r from-amethyst/80 to-accent/70'
                          }`}
                          style={{ width: `${width}%` }}
                        />
                      </div>
                      <span className="w-12 shrink-0 text-right text-[10px] text-line-strong">
                        {minutesLabel(blockMinutes(block.time_slot))}
                      </span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </Card>
    </div>
  );
}
