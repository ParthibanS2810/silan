import { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import MonthCalendar from './MonthCalendar.jsx';
import { formatDue, shiftISO, todayISO } from '../lib/ui.js';

/**
 * Yesterday / Today / Tomorrow pills plus a calendar popover. Selecting any date
 * filters the Tasks and Planner views to that exact day.
 */
export default function QuickDateStrip({ value, onChange, markers, className = '' }) {
  const [open, setOpen] = useState(false);
  const today = todayISO();

  const options = [
    { iso: shiftISO(-1), label: 'Yesterday' },
    { iso: today, label: 'Today' },
    { iso: shiftISO(1), label: 'Tomorrow' },
  ];
  const isCustom = !options.some((option) => option.iso === value);

  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 ${className}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="inline-flex items-center gap-0.5 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-0.5">
          {options.map((option) => {
            const active = option.iso === value;
            return (
              <button
                key={option.label}
                type="button"
                onClick={() => onChange(option.iso)}
                aria-pressed={active}
                className={`rounded-xl px-2.5 py-1 text-[11px] transition-all duration-300 ${
                  active
                    ? 'bg-white/[0.09] text-ink shadow-sm'
                    : 'text-muted hover:text-body'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        {isCustom ? (
          <button
            type="button"
            onClick={() => onChange(today)}
            className="rounded-xl border border-white/[0.07] px-2 py-1 font-mono text-[10px] text-muted transition-all duration-300 hover:border-white/20 hover:text-ink"
          >
            {formatDue(value) ?? value}
          </button>
        ) : null}
      </div>

      <div className="relative">
        <button
          type="button"
          onClick={() => setOpen((current) => !current)}
          aria-expanded={open}
          aria-label="Pick a specific date"
          className={`inline-flex items-center gap-1.5 rounded-2xl border px-2.5 py-1.5 text-[11px] transition-all duration-300 ${
            open
              ? 'border-amethyst/40 bg-amethyst/15 text-amethyst-soft'
              : 'border-white/[0.07] bg-white/[0.03] text-muted hover:border-white/20 hover:text-ink'
          }`}
        >
          <CalendarDays className="size-3.5" aria-hidden="true" />
          <span className="font-mono">{value}</span>
        </button>

        {open ? (
          <>
            <div
              className="fixed inset-0 z-30"
              onClick={() => setOpen(false)}
              aria-hidden="true"
            />
            <MonthCalendar
              value={value}
              markers={markers}
              onSelect={(iso) => {
                onChange(iso);
                setOpen(false);
              }}
            />
          </>
        ) : null}
      </div>
    </div>
  );
}
