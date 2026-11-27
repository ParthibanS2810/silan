// The 8 SILAN tools. Every argument arriving from the LLM is validated here
// before it can touch SQLite. The LLM never sees SQL, and never gets a raw
// statement through: only these fixed, parameterized queries exist.
import { Type } from '@google/genai';
import db from '../db/database.js';
import { ToolNotFoundError, ToolValidationError } from './toolErrors.js';
import { checkGitHubIssues, checkGitHubIssuesDeclaration } from './githubTools.js';
import {
  getUpcomingMeetings,
  meetingToolDeclarations,
  scheduleMeetingReminder,
} from './meetingTools.js';

/* ------------------------------- errors -------------------------------- */

// Re-exported so existing imports from taskTools keep working.
export { ToolNotFoundError, ToolValidationError };

/* ----------------------------- primitives ------------------------------ */

const PRIORITIES = ['high', 'medium', 'low'];
const STATUSES = ['pending', 'completed'];
const FOCUS_MODES = ['deep-work', 'balanced'];

const pad = (n) => String(n).padStart(2, '0');

export function toDateString(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayLocal() {
  return toDateString(new Date());
}

function requireTitle(value) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new ToolValidationError('title is required and must be a non-empty string');
  }
  const title = value.trim();
  if (title.length > 300) throw new ToolValidationError('title must be 300 characters or fewer');
  return title;
}

function optionalString(value, name, maxLength) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw new ToolValidationError(`${name} must be a string`);
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > maxLength) {
    throw new ToolValidationError(`${name} must be ${maxLength} characters or fewer`);
  }
  return trimmed;
}

function normalizeEnum(value, name, allowed, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value !== 'string') throw new ToolValidationError(`${name} must be a string`);
  const normalized = value.trim().toLowerCase();
  if (!allowed.includes(normalized)) {
    throw new ToolValidationError(`${name} must be one of: ${allowed.join(', ')} (got "${value}")`);
  }
  return normalized;
}

function optionalInteger(value, name, fallback, min, max) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = typeof value === 'string' ? Number(value.trim()) : value;
  if (typeof n !== 'number' || !Number.isFinite(n) || !Number.isInteger(n)) {
    throw new ToolValidationError(`${name} must be an integer`);
  }
  if (n < min || n > max) throw new ToolValidationError(`${name} must be between ${min} and ${max}`);
  return n;
}

function requireId(value, name = 'id') {
  const n = typeof value === 'string' ? Number(value.trim()) : value;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) {
    throw new ToolValidationError(`${name} must be a positive integer`);
  }
  return n;
}

/** Accepts 'YYYY-MM-DD', an ISO timestamp, or null/'' to clear the field. */
export function normalizeDueDate(value, name = 'dueDate') {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') throw new ToolValidationError(`${name} must be a string`);
  const raw = value.trim();
  if (!raw) return null;

  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (dateOnly) {
    const [, y, m, d] = dateOnly.map(Number);
    const probe = new Date(y, m - 1, d);
    if (probe.getFullYear() !== y || probe.getMonth() !== m - 1 || probe.getDate() !== d) {
      throw new ToolValidationError(`${name} is not a real calendar date: "${value}"`);
    }
    return raw;
  }

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new ToolValidationError(`${name} must be YYYY-MM-DD or an ISO timestamp (got "${value}")`);
  }
  return toDateString(parsed);
}

function clockToMinutes(value, name, fallback) {
  const raw = value === undefined || value === null || value === '' ? fallback : String(value).trim();
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(raw);
  if (!match) throw new ToolValidationError(`${name} must be HH:MM in 24-hour time (got "${raw}")`);
  return Number(match[1]) * 60 + Number(match[2]);
}

function minutesToClock(minutes) {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/* ------------------------------ fetching ------------------------------- */

const SELECT_TASK = `
  SELECT id, title, description, priority, status, due_date, estimated_minutes,
         source, last_activity_at, created_at, updated_at
  FROM tasks
`;

function getTaskOrThrow(id, profileId = 'owner') {
  const task = db.prepare(`${SELECT_TASK} WHERE id = ? AND profile_id = ?`).get(id, profileId);
  if (!task) throw new ToolNotFoundError(`Task ${id} not found`);
  return task;
}

function pendingTasksForPlanning(profileId = 'owner') {
  return db
    .prepare(
      `${SELECT_TASK}
       WHERE status = 'pending' AND profile_id = ?
       ORDER BY CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
                CASE WHEN due_date IS NULL THEN 1 ELSE 0 END,
                due_date ASC, id ASC`,
    )
    .all(profileId);
}

/* ----------------------------- 1. create ------------------------------- */

export function createTask(args = {}, profileId = 'owner') {
  const title = requireTitle(args.title);
  const description = optionalString(args.description, 'description', 2000) ?? '';
  const priority = normalizeEnum(args.priority, 'priority', PRIORITIES, 'medium');
  const dueDate = normalizeDueDate(args.dueDate) ?? null;
  const estimatedMinutes = optionalInteger(args.estimatedMinutes, 'estimatedMinutes', 60, 5, 480);
  const source = optionalString(args.source, 'source', 40) ?? 'manual';

  const info = db
    .prepare(
      `INSERT INTO tasks (title, description, priority, status, due_date, estimated_minutes, source, last_activity_at, profile_id)
       VALUES (?, ?, ?, 'pending', ?, ?, ?, CURRENT_TIMESTAMP, ?)`,
    )
    .run(title, description, priority, dueDate, estimatedMinutes, source, profileId);

  return { task: getTaskOrThrow(Number(info.lastInsertRowid), profileId) };
}

/* ------------------------------- 2. read ------------------------------- */

export function getTasks(args = {}, profileId = 'owner') {
  const status = normalizeEnum(args.status, 'status', [...STATUSES, 'all'], 'all');
  const priority = normalizeEnum(args.priority, 'priority', PRIORITIES, undefined);

  const clauses = ['profile_id = ?'];
  const params = [profileId];
  if (status !== 'all') {
    clauses.push('status = ?');
    params.push(status);
  }
  if (priority) {
    clauses.push('priority = ?');
    params.push(priority);
  }
  const where = `WHERE ${clauses.join(' AND ')}`;

  const tasks = db
    .prepare(
      `${SELECT_TASK} ${where}
       ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END,
                CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
                CASE WHEN due_date IS NULL THEN 1 ELSE 0 END,
                due_date ASC, id ASC`,
    )
    .all(...params);

  return { count: tasks.length, filters: { status, priority: priority ?? null }, tasks };
}

/* ------------------------------ 3. update ------------------------------ */

export function updateTask(args = {}, profileId = 'owner') {
  const id = requireId(args.id);
  getTaskOrThrow(id, profileId);

  const sets = [];
  const params = [];

  const title = requireTitleOptional(args.title);
  if (title !== undefined) {
    sets.push('title = ?');
    params.push(title);
  }
  if (args.description !== undefined) {
    sets.push('description = ?');
    params.push(optionalString(args.description, 'description', 2000) ?? '');
  }
  const priority = normalizeEnum(args.priority, 'priority', PRIORITIES, undefined);
  if (priority) {
    sets.push('priority = ?');
    params.push(priority);
  }
  const status = normalizeEnum(args.status, 'status', STATUSES, undefined);
  if (status) {
    sets.push('status = ?');
    params.push(status);
  }
  const dueDate = normalizeDueDate(args.dueDate);
  if (dueDate !== undefined) {
    sets.push('due_date = ?');
    params.push(dueDate);
  }
  const estimatedMinutes = optionalInteger(args.estimatedMinutes, 'estimatedMinutes', undefined, 5, 480);
  if (estimatedMinutes !== undefined) {
    sets.push('estimated_minutes = ?');
    params.push(estimatedMinutes);
  }

  if (!sets.length) {
    throw new ToolValidationError(
      'updateTask needs at least one of: title, description, priority, status, dueDate, estimatedMinutes',
    );
  }

  sets.push('updated_at = CURRENT_TIMESTAMP', 'last_activity_at = CURRENT_TIMESTAMP');
  db.prepare(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ? AND profile_id = ?`).run(
    ...params,
    id,
    profileId,
  );

  return { task: getTaskOrThrow(id, profileId) };
}

function requireTitleOptional(value) {
  if (value === undefined) return undefined;
  return requireTitle(value);
}

/* ------------------------------ 4. delete ------------------------------ */

export function deleteTask(args = {}, profileId = 'owner') {
  const id = requireId(args.id);
  const task = getTaskOrThrow(id, profileId);
  db.prepare('DELETE FROM tasks WHERE id = ? AND profile_id = ?').run(id, profileId);
  return { deleted: true, task };
}

/* ----------------------------- 5. complete ----------------------------- */

export function completeTask(args = {}, profileId = 'owner') {
  const id = requireId(args.id);
  const existing = getTaskOrThrow(id, profileId);

  if (existing.status === 'completed') {
    return { alreadyCompleted: true, task: existing };
  }

  db.prepare(
    `UPDATE tasks
     SET status = 'completed', updated_at = CURRENT_TIMESTAMP, last_activity_at = CURRENT_TIMESTAMP
     WHERE id = ? AND profile_id = ?`,
  ).run(id, profileId);

  return { alreadyCompleted: false, task: getTaskOrThrow(id, profileId) };
}

/* ---------------------------- 6. prioritize ---------------------------- */

const PRIORITY_WEIGHT = { high: 3, medium: 2, low: 1 };

function daysUntil(dueDate) {
  if (!dueDate) return null;
  const due = new Date(`${dueDate}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((due.getTime() - today.getTime()) / 86_400_000);
}

function urgencyScore(task) {
  let score = PRIORITY_WEIGHT[task.priority] ?? 1;

  const remaining = daysUntil(task.due_date);
  if (remaining !== null) {
    if (remaining < 0) score += 4; // overdue outweighs everything
    else if (remaining === 0) score += 3;
    else if (remaining === 1) score += 2.5;
    else if (remaining <= 3) score += 1.75;
    else if (remaining <= 7) score += 1;
    else score += 0.25;
  }

  // Stale work drifts downward: nothing touched in 3+ days loses a notch.
  // SQLite CURRENT_TIMESTAMP is UTC in 'YYYY-MM-DD HH:MM:SS' form.
  const idleHours =
    (Date.now() - new Date(`${String(task.last_activity_at).replace(' ', 'T')}Z`).getTime()) / 3_600_000;
  if (Number.isFinite(idleHours) && idleHours > 72) score -= 0.5;

  return score;
}

export function prioritizeTasks(profileId = 'owner') {
  const pending = pendingTasksForPlanning(profileId);
  if (!pending.length) return { updated: 0, tasks: [] };

  const ranked = pending
    .map((task) => ({ task, score: urgencyScore(task) }))
    .sort((a, b) => b.score - a.score || a.task.id - b.task.id);

  // Re-tier by rank so the ordering is always priority-monotonic.
  const third = Math.ceil(ranked.length / 3);
  const update = db.prepare(
    `UPDATE tasks
     SET priority = ?, updated_at = CURRENT_TIMESTAMP, last_activity_at = CURRENT_TIMESTAMP
     WHERE id = ? AND profile_id = ?`,
  );

  const apply = db.transaction((rows) => {
    return rows.map((entry, index) => {
      const priority = index < third ? 'high' : index < third * 2 ? 'medium' : 'low';
      update.run(priority, entry.task.id, profileId);
      return { id: entry.task.id, title: entry.task.title, priority, score: Number(entry.score.toFixed(2)) };
    });
  });

  const tasks = apply(ranked);
  return { updated: tasks.length, tasks };
}

/* --------------------------- 7. daily plan ---------------------------- */

const PLAN_WINDOWS = {
  'deep-work': { endHour: 21, minBlock: 60, buffer: 0, maxBlock: 240 },
  balanced: { endHour: 18, minBlock: 30, buffer: 10, maxBlock: 120 },
};

export function generateDailyPlan(args = {}, profileId = 'owner') {
  const focusMode = normalizeEnum(args.focusMode, 'focusMode', FOCUS_MODES, 'balanced');
  const startMinutes = clockToMinutes(args.startHour, 'startHour', '09:00');
  const planDate = args.planDate === undefined || args.planDate === null || args.planDate === ''
    ? todayLocal()
    : normalizeDueDate(args.planDate, 'planDate');

  const window = PLAN_WINDOWS[focusMode];
  const endMinutes = window.endHour * 60;
  if (startMinutes >= endMinutes) {
    throw new ToolValidationError(`startHour must be before ${pad(window.endHour)}:00 for ${focusMode} mode`);
  }

  const pending = pendingTasksForPlanning(profileId);
  const blocks = [];
  const unscheduled = [];
  let cursor = startMinutes;

  for (const task of pending) {
    if (cursor >= endMinutes) {
      unscheduled.push({ id: task.id, title: task.title, reason: 'day is full' });
      continue;
    }

    let duration = Math.min(
      Math.max(task.estimated_minutes ?? 60, window.minBlock),
      window.maxBlock,
    );
    const available = endMinutes - cursor;
    if (duration > available) {
      if (available < window.minBlock) {
        unscheduled.push({ id: task.id, title: task.title, reason: 'not enough time left today' });
        continue;
      }
      duration = available;
    }

    blocks.push({
      task_id: task.id,
      title: task.title,
      time_slot: `${minutesToClock(cursor)}-${minutesToClock(cursor + duration)}`,
      block_type: 'task',
      plan_date: planDate,
    });
    cursor += duration;

    if (window.buffer > 0 && cursor + window.buffer < endMinutes && blocks.length < pending.length) {
      blocks.push({
        task_id: null,
        title: 'Break',
        time_slot: `${minutesToClock(cursor)}-${minutesToClock(cursor + window.buffer)}`,
        block_type: 'break',
        plan_date: planDate,
      });
      cursor += window.buffer;
    }
  }

  const insert = db.prepare(
    `INSERT INTO daily_schedule (task_id, time_slot, title, block_type, plan_date, profile_id)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );

  const replace = db.transaction((rows) => {
    db.prepare('DELETE FROM daily_schedule WHERE plan_date = ? AND profile_id = ?').run(planDate, profileId);
    for (const row of rows) {
      insert.run(row.task_id, row.time_slot, row.title, row.block_type, row.plan_date, profileId);
    }
  });
  replace(blocks);

  const stored = db
    .prepare(
      `SELECT id, task_id, time_slot, title, block_type, plan_date
       FROM daily_schedule WHERE plan_date = ? AND profile_id = ? ORDER BY time_slot ASC`,
    )
    .all(planDate, profileId);

  const scheduledMinutes = blocks
    .filter((block) => block.block_type === 'task')
    .reduce((total, block) => total + slotMinutes(block.time_slot), 0);

  return {
    planDate,
    focusMode,
    startHour: minutesToClock(startMinutes),
    scheduledMinutes,
    blocks: stored,
    unscheduled,
  };
}

function slotMinutes(timeSlot) {
  const [from, to] = String(timeSlot).split('-');
  const [fh, fm] = from.split(':').map(Number);
  const [th, tm] = to.split(':').map(Number);
  return th * 60 + tm - (fh * 60 + fm);
}

/* --------------------------- 8. summary ------------------------------- */

export function getProductivitySummary(profileId = 'owner') {
  const today = todayLocal();

  const counts = db
    .prepare(
      `SELECT
         COUNT(*) AS total,
         COALESCE(SUM(status = 'completed'), 0) AS completed,
         COALESCE(SUM(status = 'pending'), 0) AS pending,
         COALESCE(SUM(status = 'pending' AND priority = 'high'), 0) AS high_priority_pending,
         COALESCE(SUM(status = 'pending' AND due_date IS NOT NULL AND due_date < ?), 0) AS overdue,
         COALESCE(SUM(status = 'pending' AND due_date = ?), 0) AS due_today,
         COALESCE(SUM(CASE WHEN status = 'pending' THEN estimated_minutes ELSE 0 END), 0) AS pending_minutes
       FROM tasks WHERE profile_id = ?`,
    )
    .get(today, today, profileId);

  const weekly = db
    .prepare(
      `SELECT COUNT(*) AS completed_last_7_days
       FROM tasks WHERE status = 'completed' AND updated_at >= datetime('now', '-7 days') AND profile_id = ?`,
    )
    .get(profileId);

  const completionRate = counts.total ? Number(((counts.completed / counts.total) * 100).toFixed(1)) : 0;

  return {
    asOf: new Date().toISOString(),
    total: counts.total,
    completed: counts.completed,
    pending: counts.pending,
    completionRate,
    completedLast7Days: weekly.completed_last_7_days,
    overdue: counts.overdue,
    dueToday: counts.due_today,
    highPriorityPending: counts.high_priority_pending,
    pendingMinutes: counts.pending_minutes,
    pendingHours: Number((counts.pending_minutes / 60).toFixed(1)),
  };
}

/* --------------------------- registry / LLM --------------------------- */

export const toolHandlers = {
  checkGitHubIssues,
  getUpcomingMeetings,
  scheduleMeetingReminder,
  createTask,
  getTasks,
  updateTask,
  deleteTask,
  completeTask,
  prioritizeTasks,
  generateDailyPlan,
  getProductivitySummary,
};

const priorityProperty = {
  type: Type.STRING,
  enum: PRIORITIES,
  description: 'Urgency tier of the task.',
};

const dueDateProperty = {
  type: Type.STRING,
  description: 'Due date as YYYY-MM-DD (or an ISO timestamp). Omit if there is no deadline.',
};

export const taskToolDeclarations = [
  {
    name: 'createTask',
    description:
      'Create a new task. Use for any request that adds work to the list, including several tasks from one sentence (call it once per task).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Short imperative title, e.g. "Finish landing page".' },
        description: { type: Type.STRING, description: 'Optional extra detail.' },
        priority: priorityProperty,
        dueDate: dueDateProperty,
        estimatedMinutes: {
          type: Type.INTEGER,
          description: 'Estimated effort in minutes (5-480). Default 60.',
        },
      },
      required: ['title'],
    },
  },
  {
    name: 'getTasks',
    description: 'List tasks, optionally filtered by status or priority. Use before answering questions about what is on the list.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: {
          type: Type.STRING,
          enum: ['pending', 'completed', 'all'],
          description: 'Defaults to all.',
        },
        priority: priorityProperty,
      },
    },
  },
  {
    name: 'updateTask',
    description:
      'Edit an existing task. Only pass the fields that change. Requires the numeric task id from getTasks.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.INTEGER, description: 'Task id.' },
        title: { type: Type.STRING, description: 'New title.' },
        description: { type: Type.STRING, description: 'New description.' },
        priority: priorityProperty,
        status: { type: Type.STRING, enum: STATUSES, description: 'New status.' },
        dueDate: dueDateProperty,
        estimatedMinutes: { type: Type.INTEGER, description: 'New estimate in minutes (5-480).' },
      },
      required: ['id'],
    },
  },
  {
    name: 'deleteTask',
    description: 'Permanently delete a task and any schedule block that references it.',
    parameters: {
      type: Type.OBJECT,
      properties: { id: { type: Type.INTEGER, description: 'Task id.' } },
      required: ['id'],
    },
  },
  {
    name: 'completeTask',
    description: 'Mark a task as completed. Prefer this over updateTask when the user says they finished something.',
    parameters: {
      type: Type.OBJECT,
      properties: { id: { type: Type.INTEGER, description: 'Task id.' } },
      required: ['id'],
    },
  },
  {
    name: 'prioritizeTasks',
    description:
      'Re-rank every pending task by urgency and deadline proximity, rewriting their priority tiers. Use when the user asks to prioritise or sort the list.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'generateDailyPlan',
    description:
      'Build a conflict-free hourly timeline for a date by slotting pending tasks into daily_schedule. Replaces any existing plan for that date.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        startHour: { type: Type.STRING, description: '24-hour HH:MM start of the working window. Default 09:00.' },
        focusMode: {
          type: Type.STRING,
          enum: FOCUS_MODES,
          description: 'deep-work = long blocks with no breaks; balanced = short blocks with breaks. Default balanced.',
        },
        planDate: dueDateProperty,
      },
    },
  },
  checkGitHubIssuesDeclaration,
  ...meetingToolDeclarations,
  {
    name: 'getProductivitySummary',
    description:
      'Aggregate completion rate, overdue count, high-priority load and pending hours. Use for "how am I doing" style questions.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
];

/** Ready-to-pass tool config for @google/genai `config.tools`. */
export const silanTools = [{ functionDeclarations: taskToolDeclarations }];

/**
 * Run one tool call by name with validated args.
 * Never throws: the LLM gets an error payload it can recover from.
 */
export async function executeTool(name, args = {}, context = {}) {
  const handler = toolHandlers[name];
  if (!handler) {
    return { name, status: 'error', data: { error: `Unknown tool "${name}"`, code: 'UNKNOWN_TOOL' } };
  }
  try {
    // Local tools are synchronous; GitHub tools return promises.
    const data = await handler(args ?? {}, context);
    return { name, status: 'success', data };
  } catch (error) {
    const known = error instanceof ToolValidationError || error instanceof ToolNotFoundError;
    return {
      name,
      status: 'error',
      data: { error: error.message, code: known ? error.code : 'TOOL_ERROR' },
    };
  }
}
