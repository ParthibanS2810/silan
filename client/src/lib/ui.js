// Small presentation helpers shared by the views.

export const PRIORITY_META = {
  high: {
    label: 'High',
    dot: 'bg-bad',
    badge: 'border-bad/30 bg-bad/10 text-bad',
  },
  medium: {
    label: 'Medium',
    dot: 'bg-warn',
    badge: 'border-warn/30 bg-warn/10 text-warn',
  },
  low: {
    label: 'Low',
    dot: 'bg-good',
    badge: 'border-good/30 bg-good/10 text-good',
  },
};

export function priorityMeta(priority) {
  return PRIORITY_META[priority] ?? PRIORITY_META.medium;
}

export const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };

export function todayISO(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function shiftISO(days, from = new Date()) {
  const date = new Date(from);
  date.setDate(date.getDate() + days);
  return todayISO(date);
}

export function longDate(date = new Date()) {
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function greeting(date = new Date()) {
  const hour = date.getHours();
  if (hour < 5) return 'Still up';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  if (hour < 21) return 'Good evening';
  return 'Winding down';
}

/** SQLite CURRENT_TIMESTAMP is UTC "YYYY-MM-DD HH:MM:SS". */
export function parseDbTimestamp(value) {
  if (!value) return null;
  const iso = String(value).replace(' ', 'T');
  const withZone = /[zZ]|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`;
  const date = new Date(withZone);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDue(dueDate) {
  if (!dueDate) return null;
  const today = todayISO();
  if (dueDate === today) return 'Today';
  if (dueDate === shiftISO(1)) return 'Tomorrow';
  if (dueDate === shiftISO(-1)) return 'Yesterday';

  if (dueDate < today) {
    const days = Math.round(
      (new Date(`${today}T00:00:00`) - new Date(`${dueDate}T00:00:00`)) / 86_400_000,
    );
    return days === 1 ? 'Overdue 1 day' : `Overdue ${days} days`;
  }

  return new Date(`${dueDate}T00:00:00`).toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
  });
}

export function isOverdue(task) {
  return task.status === 'pending' && Boolean(task.due_date) && task.due_date < todayISO();
}

export function formatTimeSlot(slot) {
  if (!slot) return '';
  return slot.replace('-', ' – ');
}

export function minutesLabel(minutes) {
  const value = Number(minutes) || 0;
  if (value < 60) return `${value}m`;
  const hours = Math.floor(value / 60);
  const rest = value % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

export function relativeTime(value) {
  const date = parseDbTimestamp(value);
  if (!date) return '';
  const diffMs = Date.now() - date.getTime();
  const minutes = Math.round(diffMs / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return date.toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
}

export function metrics(tasks) {
  const pending = tasks.filter((task) => task.status === 'pending');
  return {
    total: tasks.length,
    completed: tasks.filter((task) => task.status === 'completed').length,
    pending: pending.length,
    highPriority: pending.filter((task) => task.priority === 'high').length,
    overdue: pending.filter(isOverdue).length,
    pendingMinutes: pending.reduce((sum, task) => sum + (task.estimated_minutes ?? 60), 0),
  };
}

/** Join typed text with a live transcript without doubling spaces. */
export function mergeText(prefix, next) {
  const head = String(prefix ?? '').trim();
  const tail = String(next ?? '').trim();
  if (!head) return tail;
  if (!tail) return head;
  return `${head} ${tail}`;
}

/** `2026-11-26` + `09:00` -> `20261126T090000` (floating local, Google's TEMPLATE format). */
function compactDateTime(date, clock) {
  const [year, month, day] = String(date).split('-');
  const [hours, minutes] = String(clock).split(':');
  return `${year}${month}${day}T${hours}${minutes}00`;
}

/**
 * Deep link that opens Google Calendar's "new event" form pre-filled from a
 * schedule block. Times are floating local time, so Google places the event in
 * the user's own calendar timezone.
 */
export function googleCalendarUrl({ planDate, timeSlot, title, details = '' }) {
  const [from, to] = String(timeSlot ?? '').split('-');
  if (!planDate || !from || !to) return null;

  const dates = `${compactDateTime(planDate, from)}/${compactDateTime(planDate, to)}`;
  const query = [
    'action=TEMPLATE',
    `text=${encodeURIComponent(String(title ?? 'SILAN block'))}`,
    `dates=${encodeURIComponent(dates)}`,
    `details=${encodeURIComponent(String(details ?? ''))}`,
  ].join('&');

  return `https://calendar.google.com/calendar/render?${query}`;
}

/** One-tap WhatsApp status text for a task board snapshot. */
export function statusSummary(tasks) {
  const pending = tasks
    .filter((task) => task.status === 'pending')
    .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.id - b.id);
  const stats = metrics(tasks);

  const lines = [
    `SILAN status — ${longDate()}`,
    `Done: ${stats.completed} | Pending: ${stats.pending} | High priority: ${stats.highPriority}`,
  ];

  if (pending.length) {
    lines.push('', 'Still open:');
    for (const task of pending.slice(0, 10)) {
      const due = formatDue(task.due_date);
      lines.push(`- [${priorityMeta(task.priority).label}] ${task.title}${due ? ` (${due})` : ''}`);
    }
    if (pending.length > 10) lines.push(`...and ${pending.length - 10} more`);
  } else {
    lines.push('', 'Nothing pending — the list is clear.');
  }

  return lines.join('\n');
}

export function whatsappUrl(text) {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** Pretty-print an unknown tool result as a short single-line string. */
export function summarizeToolResult(result) {
  if (result === null || result === undefined) return 'no data';
  if (typeof result !== 'object') return String(result);

  if (result.error) return `error: ${result.error}`;
  if (result.task?.title) return `#${result.task.id} ${result.task.title}`;
  if (typeof result.updated === 'number') return `re-ranked ${result.updated} tasks`;
  if (result.blocks) return `${result.blocks.length} blocks, ${minutesLabel(result.scheduledMinutes)}`;
  if (typeof result.count === 'number') return `${result.count} tasks`;
  if (typeof result.deleted === 'boolean') return result.deleted ? 'deleted' : 'not deleted';
  if (typeof result.imported === 'number') return `imported ${result.imported}`;

  const json = JSON.stringify(result);
  return json.length > 90 ? `${json.slice(0, 90)}…` : json;
}
