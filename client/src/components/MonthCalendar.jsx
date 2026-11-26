import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { todayISO } from '../lib/ui.js';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function parseISO(iso) {
  const [year, month, day] = String(iso ?? '').split('-').map(Number);
  return Number.isFinite(year) ? new Date(year, month - 1, day) : new Date();
}

function toISO(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Frosted monthly grid. Past and future dates are both navigable and selectable. */
export default function MonthCalendar({ value, markers, onSelect }) {
  const selected = value ?? todayISO();
  const [cursor, setCursor] = useState(() => {
    const date = parseISO(selected);
    return { year: date.getFullYear(), month: date.getMonth() };
  });

  const cells = useMemo(() => {
    const first = new Date(cursor.year, cursor.month, 1);
    const offset = first.getDay();
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(cursor.year, cursor.month, index - offset + 1);
      return {
        iso: toISO(date),
        day: date.getDate(),
        inMonth: date.getMonth() === cursor.month,
      };
    });
  }, [cursor]);

  const today = todayISO();
  const monthLabel = new Date(cursor.year, cursor.month, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const shiftMonth = (delta) => {
    setCursor((current) => {
      const next = new Date(current.year, current.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  return (
    <div className="glass absolute right-0 top-full z-40 mt-2 w-[19rem] rounded-3xl p-3 shadow-2xl">
      <div className="flex items-center justify-between gap-1">
        <button
          type="button"
          onClick={() => shiftMonth(-1)}
          aria-label="Previous month"
          className="inline-flex size-7 items-center justify-center rounded-xl border border-white/[0.07] text-muted transition-all duration-300 hover:border-white/20 hover:text-ink"
        >
          <ChevronLeft className="size-3.5" />
        </button>

        <button
          type="button"
          onClick={() => {
            const date = parseISO(today);
            setCursor({ year: date.getFullYear(), month: date.getMonth() });
            onSelect(today);
          }}
          className="rounded-xl px-2 py-1 font-mono text-[11px] text-ink transition-colors duration-300 hover:text-accent-soft"
          title="Jump to today"
        >
          {monthLabel}
        </button>

        <button
          type="button"
          onClick={() => shiftMonth(1)}
          aria-label="Next month"
          className="inline-flex size-7 items-center justify-center rounded-xl border border-white/[0.07] text-muted transition-all duration-300 hover:border-white/20 hover:text-ink"
        >
          <ChevronRight className="size-3.5" />
        </button>
      </div>

      <div className="mt-2 grid grid-cols-7 gap-0.5 text-center">
        {WEEKDAYS.map((day, index) => (
          <span key={`${day}-${index}`} className="py-1 font-mono text-[9px] text-line-strong">
            {day}
          </span>
        ))}

        {cells.map((cell) => {
          const isSelected = cell.iso === selected;
          const isToday = cell.iso === today;
          const marked = markers?.has(cell.iso);

          return (
            <button
              key={cell.iso}
              type="button"
              onClick={() => onSelect(cell.iso)}
              aria-label={cell.iso}
              aria-current={isSelected ? 'date' : undefined}
              className={`relative flex h-8 items-center justify-center rounded-xl font-mono text-[11px] transition-all duration-200 ${
                isSelected
                  ? 'bg-gradient-to-br from-accent to-amber font-medium text-[#1a120e]'
                  : cell.inMonth
                    ? 'text-body hover:bg-white/[0.07]'
                    : 'text-line-strong hover:bg-white/[0.04]'
              } ${isToday && !isSelected ? 'ring-1 ring-inset ring-accent-soft/40' : ''}`}
            >
              {cell.day}
              {marked ? (
                <span
                  aria-hidden="true"
                  className={`absolute bottom-1 size-1 rounded-full ${
                    isSelected ? 'bg-[#1a120e]/70' : 'bg-amethyst-soft/80'
                  }`}
                />
              ) : null}
            </button>
          );
        })}
      </div>

      <p className="mt-2 flex items-center gap-1.5 px-1 text-[9.5px] text-line-strong">
        <span className="size-1 rounded-full bg-amethyst-soft/80" aria-hidden="true" />
        day has tasks due
      </p>
    </div>
  );
}
