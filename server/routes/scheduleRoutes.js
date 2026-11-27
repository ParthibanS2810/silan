// Schedule, calendar export, GitHub import and the watchdog.
// Mounted by index.js as: app.use('/api', scheduleRoutes)
//   GET  /api/schedule
//   GET  /api/schedule/export.ics
//   POST /api/integrations/github
//   GET  /api/agent/watchdog
import { Router } from 'express';
import db from '../db/database.js';
import {
  GitHubApiError,
  getAccount,
  listIssues,
  normalizeIssue,
} from '../services/githubApi.js';
import { normalizeDueDate, todayLocal } from '../tools/taskTools.js';

const router = Router();

const BLOCK_COLUMNS = 'id, task_id, time_slot, title, block_type, plan_date';

function resolveDate(value) {
  if (value === undefined || value === null || value === '') return todayLocal();
  return normalizeDueDate(value, 'date');
}

function blocksFor(date, profileId = 'owner') {
  return db
    .prepare(
      `SELECT ${BLOCK_COLUMNS} FROM daily_schedule
       WHERE plan_date = ? AND profile_id = ? ORDER BY time_slot ASC`,
    )
    .all(date, profileId);
}

/** Current schedule state for a date — shared by GET /api/schedule and the agent routes. */
export function fetchSchedule(date, profileId = 'owner') {
  const planDate = resolveDate(date);
  const blocks = blocksFor(planDate, profileId);
  const scheduledMinutes = blocks
    .filter((block) => block.block_type === 'task')
    .reduce((total, block) => total + slotMinutes(block.time_slot), 0);

  return {
    date: planDate,
    count: blocks.length,
    scheduledMinutes,
    blocks,
    tasks: blocks.some((block) => block.task_id !== null)
      ? db
          .prepare(
            `SELECT DISTINCT t.* FROM tasks t
             JOIN daily_schedule d ON d.task_id = t.id
             WHERE d.plan_date = ? AND d.profile_id = ?`,
          )
          .all(planDate, profileId)
      : [],
  };
}

/* ------------------------------ schedule ------------------------------ */

router.get('/schedule', (req, res) => {
  try {
    res.json(fetchSchedule(req.query.date, req.profileId));
  } catch (error) {
    res.status(400).json({ error: error.message, code: 'VALIDATION_ERROR' });
  }
});

/* --------------------------- .ics export ----------------------------- */

function slotMinutes(timeSlot) {
  const [from, to] = String(timeSlot).split('-');
  const [fh, fm] = from.split(':').map(Number);
  const [th, tm] = to.split(':').map(Number);
  return th * 60 + tm - (fh * 60 + fm);
}

function icsEscape(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** RFC 5545 §3.1: content lines must not exceed 75 octets, continuations start with a space. */
function foldLine(line) {
  if (Buffer.byteLength(line, 'utf8') <= 75) return line;
  const parts = [];
  let current = '';
  let currentBytes = 0;
  let limit = 75;
  for (const char of line) {
    const size = Buffer.byteLength(char, 'utf8');
    if (currentBytes + size > limit) {
      parts.push(current);
      current = ' ';
      currentBytes = 1;
      limit = 75;
    }
    current += char;
    currentBytes += size;
  }
  parts.push(current);
  return parts.join('\r\n');
}

function icsDateTime(date) {
  return date.replace(/-/g, '');
}

function icsTimestamp() {
  return `${new Date().toISOString().replace(/[-:]/g, '').split('.')[0]}Z`;
}

function buildCalendar(date, events) {
  const stamp = icsTimestamp();
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SILAN//Task Agent//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:SILAN Plan',
  ];

  for (const event of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${event.uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${event.start}`,
      `DTEND:${event.end}`,
      `SUMMARY:${icsEscape(event.summary)}`,
    );
    if (event.description) lines.push(`DESCRIPTION:${icsEscape(event.description)}`);
    lines.push(`CATEGORIES:${event.category}`, 'END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}

/** Turns stored schedule blocks (or, as a fallback, dated pending tasks) into calendar events. */
function eventsForDate(date, profileId = 'owner') {
  const day = icsDateTime(date);
  const blocks = blocksFor(date, profileId);

  if (blocks.length) {
    return blocks.map((block) => {
      const [from, to] = block.time_slot.split('-').map((clock) => clock.replace(':', ''));
      return {
        uid: `silan-block-${block.id}-${day}@silan.local`,
        start: `${day}T${from}00`,
        end: `${day}T${to}00`,
        summary: block.title,
        description: block.block_type === 'break' ? 'Break' : `SILAN scheduled task #${block.task_id ?? '-'}`,
        category: block.block_type === 'break' ? 'BREAK' : 'TASK',
      };
    });
  }

  // No plan generated yet: export dated pending tasks as 30-minute checkpoints.
  const tasks = db
    .prepare(
      `SELECT id, title, due_date, estimated_minutes, priority
       FROM tasks
       WHERE status = 'pending' AND due_date IS NOT NULL AND profile_id = ?
       ORDER BY due_date ASC`,
    )
    .all(profileId);

  return tasks.map((task) => {
    const taskDay = icsDateTime(task.due_date);
    return {
      uid: `silan-task-${task.id}-${taskDay}@silan.local`,
      start: `${taskDay}T090000`,
      end: `${taskDay}T093000`,
      summary: `Due: ${task.title}`,
      description: `Priority: ${task.priority}. Estimate: ${task.estimated_minutes ?? 60} min.`,
      category: 'TASK',
    };
  });
}

router.get('/schedule/export.ics', (req, res) => {
  try {
    const date = resolveDate(req.query.date);
    const calendar = buildCalendar(date, eventsForDate(date, req.profileId));

    res.type('text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="silan-${date}.ics"`);
    res.send(calendar);
  } catch (error) {
    res.status(400).json({ error: error.message, code: 'VALIDATION_ERROR' });
  }
});

/* --------------------------- GitHub import --------------------------- */

const REPO_PATTERN = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;

function priorityFromLabels(labels = []) {
  const names = labels.map((label) => String(label.name ?? label).toLowerCase());
  if (names.some((name) => /(urgent|critical|p0|high|bug)/.test(name))) return 'high';
  if (names.some((name) => /(low|nice|p3|chore)/.test(name))) return 'low';
  return 'medium';
}

const GITHUB_STATES = ['open', 'closed', 'all'];

/** Map a GitHubApiError (or anything else) onto an HTTP response. */
function githubFailure(res, error) {
  if (error instanceof GitHubApiError) {
    return res.status(error.status === 401 ? 401 : 502).json({
      error: error.message,
      code: error.code,
      ...(error.detail ? { detail: error.detail } : {}),
    });
  }
  console.error('[github] unexpected error:', error);
  return res.status(502).json({ error: error.message, code: 'GITHUB_ERROR' });
}

/**
 * Sync open GitHub issues into tasks.
 * Body { repo?: "owner/repo" }. Without a repo, everything open and assigned to
 * the GITHUB_PAT account is synced. Connection settings live at
 * POST /api/integrations/github (integrationsRoutes). Dedupe is by issue URL (source_ref) and,
 * for rows imported before that column existed, by title.
 */
router.post('/integrations/github/import', async (req, res) => {
  const repo = String(req.body?.repo ?? req.query.repo ?? '').trim();
  const token = req.githubPat || process.env.GITHUB_PAT;

  if (repo && !REPO_PATTERN.test(repo)) {
    return res.status(400).json({
      error: 'repo must look like "owner/name", or leave it empty to sync issues assigned to you',
      code: 'VALIDATION_ERROR',
    });
  }
  if (!token) {
    return res.status(400).json({
      error: 'GITHUB_PAT is not set on the server. Add it to server/.env and restart.',
      code: 'MISSING_TOKEN',
    });
  }

  try {
    // Validates the PAT first, then lists one page of open issues.
    const [account, listing] = await Promise.all([
      getAccount(token),
      listIssues({ token, repo: repo || null, state: 'open' }),
    ]);
    const issues = listing.issues;

    const existsByRef = db.prepare(
      `SELECT id FROM tasks WHERE source = 'github' AND profile_id = ? AND source_ref = ? LIMIT 1`,
    );
    // Legacy rows (imported before source_ref existed) can only be matched by title.
    const existsByLegacyTitle = db.prepare(
      `SELECT id FROM tasks WHERE source = 'github' AND profile_id = ? AND source_ref IS NULL AND title = ? LIMIT 1`,
    );
    const backfillRef = db.prepare('UPDATE tasks SET source_ref = ? WHERE id = ? AND profile_id = ?');
    const insert = db.prepare(
      `INSERT INTO tasks (title, description, priority, status, due_date, estimated_minutes, source, source_ref, last_activity_at, profile_id)
       VALUES (?, ?, ?, 'pending', NULL, 60, 'github', ?, CURRENT_TIMESTAMP, ?)`,
    );

    const imported = [];
    let skipped = 0;

    const run = db.transaction(() => {
      for (const issue of issues) {
        const url = issue.html_url ?? null;
        const title = `#${issue.number} ${String(issue.title ?? 'Untitled issue')}`.slice(0, 300);

        const known = url ? existsByRef.get(req.profileId, url) : null;
        const legacy = known ? null : existsByLegacyTitle.get(req.profileId, title);
        if (known || legacy) {
          // Adopt legacy rows so the next sync matches on URL alone.
          if (!known && legacy && url) backfillRef.run(url, legacy.id, req.profileId);
          skipped += 1;
          continue;
        }

        const bodyText = issue.body ? String(issue.body).slice(0, 1500) : '';
        const description = `${bodyText}${bodyText ? '\n\n' : ''}${url ?? ''}`.slice(0, 2000);
        const info = insert.run(title, description, priorityFromLabels(issue.labels), url, req.profileId);
        imported.push({
          id: Number(info.lastInsertRowid),
          title,
          url,
          repository: repo || (url ? url.split('/').slice(3, 5).join('/') : null),
        });
      }
    });
    run();

    res.status(imported.length ? 201 : 200).json({
      scope: repo ? 'repo' : 'assigned',
      repo: repo || null,
      account,
      imported: imported.length,
      skipped,
      // Single page only: say so rather than pretending the list was exhaustive.
      truncated: listing.truncated,
      tasks: imported,
    });
  } catch (error) {
    githubFailure(res, error);
  }
});

/* --------------------- GitHub issue rail (read-only) ------------------ */

/**
 * GET /api/integrations/github/issues?repo=owner/name&state=open|closed|all
 * Live issue list for the UI's GitHub rail: html_url, number, title, state,
 * comment count and updated_at. No repo = everything assigned to the PAT user.
 */
router.get('/integrations/github/issues', async (req, res) => {
  const repo = String(req.query.repo ?? '').trim();
  const state = String(req.query.state ?? 'all').trim().toLowerCase();
  const token = req.githubPat || process.env.GITHUB_PAT;

  if (repo && !REPO_PATTERN.test(repo)) {
    return res.status(400).json({
      error: 'repo must look like "owner/name", or omit it to list issues assigned to you',
      code: 'VALIDATION_ERROR',
    });
  }
  if (!GITHUB_STATES.includes(state)) {
    return res.status(400).json({
      error: `state must be one of: ${GITHUB_STATES.join(', ')}`,
      code: 'VALIDATION_ERROR',
    });
  }
  if (!token) {
    return res.status(400).json({
      error: 'GITHUB_PAT is not set on the server. Add it to server/.env and restart.',
      code: 'MISSING_TOKEN',
    });
  }

  try {
    const [account, listing] = await Promise.all([
      getAccount(token),
      listIssues({ token, repo: repo || null, state }),
    ]);

    const issues = listing.issues
      .map((issue) => normalizeIssue(issue, repo || null))
      .sort((a, b) => String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')));

    res.json({
      scope: repo ? 'repo' : 'assigned',
      repo: repo || null,
      account,
      state,
      totals: {
        issues: issues.length,
        open: issues.filter((issue) => issue.state === 'open').length,
        closed: issues.filter((issue) => issue.state === 'closed').length,
        withComments: issues.filter((issue) => issue.comments > 0).length,
      },
      truncated: listing.truncated,
      issues,
    });
  } catch (error) {
    githubFailure(res, error);
  }
});

/* ----------------------------- watchdog ------------------------------ */

router.get('/agent/watchdog', (req, res) => {
  const today = todayLocal();

  const overdue = db
    .prepare(
      `SELECT id, title, priority, due_date, estimated_minutes,
              CAST(julianday(?) - julianday(due_date) AS INTEGER) AS days_overdue
       FROM tasks
       WHERE status = 'pending' AND due_date IS NOT NULL AND due_date < ? AND profile_id = ?
       ORDER BY due_date ASC`,
    )
    .all(today, today, req.profileId);

  const idle = db
    .prepare(
      `SELECT id, title, priority, due_date,
              CAST((julianday('now') - julianday(last_activity_at)) * 24 AS INTEGER) AS idle_hours
       FROM tasks
       WHERE status = 'pending' AND last_activity_at <= datetime('now', '-2 hours')
         AND profile_id = ?
       ORDER BY last_activity_at ASC`,
    )
    .all(req.profileId);

  const blockedHighPriority = idle.filter((task) => task.priority === 'high');

  const alerts = [
    ...overdue.map((task) => ({
      level: task.days_overdue > 2 ? 'critical' : 'warning',
      taskId: task.id,
      message: `"${task.title}" is ${task.days_overdue} day(s) overdue (due ${task.due_date}).`,
    })),
    ...idle.map((task) => ({
      level: task.priority === 'high' ? 'warning' : 'info',
      taskId: task.id,
      message: `"${task.title}" has not moved in ${task.idle_hours}h.`,
    })),
  ];

  res.json({
    checkedAt: new Date().toISOString(),
    counts: { overdue: overdue.length, idle: idle.length, highPriorityIdle: blockedHighPriority.length },
    overdue,
    idle,
    blockedHighPriority,
    alerts,
  });
});

export default router;
