// Upcoming meetings: shared by the REST routes and the agent tools.
import db from '../db/database.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const REPO_RE = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;

export function readIntegrations(profileId = 'owner') {
  const row = db.prepare('SELECT * FROM integrations WHERE profile_id = ?').get(profileId) ?? {};
  return {
    email: row.email ?? null,
    calendarUrl: row.calendar_url ?? null,
    reminderLeadMinutes: row.reminder_lead_minutes ?? 10,
    github: {
      repo: row.github_repo ?? null,
      account: row.github_account ?? null,
      patConfigured: Boolean(process.env.GITHUB_PAT),
    },
    updatedAt: row.updated_at ?? null,
  };
}

export function saveEmailSettings({ email, calendarUrl, reminderLeadMinutes, profileId = 'owner' }) {
  const cleanEmail = email === undefined ? undefined : String(email ?? '').trim();
  if (cleanEmail !== undefined && cleanEmail && !EMAIL_RE.test(cleanEmail)) {
    throw Object.assign(new Error('email is not a valid address'), { status: 400, code: 'VALIDATION_ERROR' });
  }

  const cleanCalendar = calendarUrl === undefined ? undefined : String(calendarUrl ?? '').trim();
  if (cleanCalendar && !/^https?:\/\//i.test(cleanCalendar)) {
    throw Object.assign(new Error('calendarUrl must start with http:// or https://'), {
      status: 400,
      code: 'VALIDATION_ERROR',
    });
  }

  let lead;
  if (reminderLeadMinutes !== undefined) {
    lead = Number(reminderLeadMinutes);
    if (!Number.isInteger(lead) || lead < 0 || lead > 180) {
      throw Object.assign(new Error('reminderLeadMinutes must be an integer between 0 and 180'), {
        status: 400,
        code: 'VALIDATION_ERROR',
      });
    }
  }

  db.prepare('INSERT OR IGNORE INTO integrations (profile_id) VALUES (?)').run(profileId);
  db.prepare(
    `UPDATE integrations SET
       email = COALESCE(?, email),
       calendar_url = COALESCE(?, calendar_url),
       reminder_lead_minutes = COALESCE(?, reminder_lead_minutes),
       updated_at = CURRENT_TIMESTAMP
     WHERE profile_id = ?`,
  ).run(
    cleanEmail === '' ? null : (cleanEmail ?? null),
    cleanCalendar === '' ? null : (cleanCalendar ?? null),
    lead ?? null,
    profileId,
  );

  return readIntegrations(profileId);
}

export function saveGithubSettings({ repo, account, profileId = 'owner' }) {
  if (repo !== undefined && repo !== null && repo !== '') {
    if (!REPO_RE.test(String(repo))) {
      throw Object.assign(new Error('repo must look like "owner/name"'), {
        status: 400,
        code: 'VALIDATION_ERROR',
      });
    }
  }
  db.prepare('INSERT OR IGNORE INTO integrations (profile_id) VALUES (?)').run(profileId);
  db.prepare(
    `UPDATE integrations SET
       github_repo = COALESCE(?, github_repo),
       github_account = COALESCE(?, github_account),
       updated_at = CURRENT_TIMESTAMP
     WHERE profile_id = ?`,
  ).run(repo ? String(repo) : null, account ? String(account) : null, profileId);
  return readIntegrations(profileId);
}

function normalizeStart(value) {
  const raw = String(value ?? '').trim();
  if (!raw) throw Object.assign(new Error('startAt is required'), { status: 400, code: 'VALIDATION_ERROR' });
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    throw Object.assign(new Error('startAt must be an ISO date/time'), { status: 400, code: 'VALIDATION_ERROR' });
  }
  return date.toISOString();
}

export function createMeeting({ title, startAt, url, source, profileId = 'owner' }) {
  const cleanTitle = String(title ?? '').trim();
  if (!cleanTitle) {
    throw Object.assign(new Error('title is required'), { status: 400, code: 'VALIDATION_ERROR' });
  }
  const cleanUrl = String(url ?? '').trim() || null;
  if (cleanUrl && !/^(https?:\/\/|mailto:)/i.test(cleanUrl)) {
    throw Object.assign(new Error('url must be a web or mailto link'), {
      status: 400,
      code: 'VALIDATION_ERROR',
    });
  }

  const info = db
    .prepare('INSERT INTO meetings (title, start_at, url, source, profile_id) VALUES (?, ?, ?, ?, ?)')
    .run(
      cleanTitle.slice(0, 200),
      normalizeStart(startAt),
      cleanUrl,
      String(source ?? 'manual').slice(0, 40),
      profileId,
    );

  return db.prepare('SELECT * FROM meetings WHERE id = ?').get(Number(info.lastInsertRowid));
}

export function listUpcomingMeetings({ days = 7, limit = 20, profileId = 'owner' } = {}) {
  const now = Date.now();
  const horizon = new Date(now + days * 86_400_000).toISOString();
  const rows = db
    .prepare(
      `SELECT * FROM meetings
       WHERE profile_id = ? AND start_at >= ? AND start_at <= ?
       ORDER BY start_at ASC
       LIMIT ?`,
    )
    .all(
      profileId,
      new Date(now - 5 * 60_000).toISOString(),
      horizon,
      Math.min(Number(limit) || 20, 50),
    );

  const lead = readIntegrations(profileId).reminderLeadMinutes;
  return rows.map((row) => {
    const startsInMinutes = Math.round((new Date(row.start_at).getTime() - now) / 60_000);
    return {
      id: row.id,
      title: row.title,
      startAt: row.start_at,
      url: row.url,
      source: row.source,
      remindMinutes: row.remind_minutes ?? lead,
      startsInMinutes,
      isSoon: startsInMinutes >= 0 && startsInMinutes <= (row.remind_minutes ?? lead),
    };
  });
}

export function setMeetingReminder({ meetingId, title, leadMinutes = 10, profileId = 'owner' }) {
  const lead = Number(leadMinutes);
  if (!Number.isInteger(lead) || lead < 0 || lead > 180) {
    throw Object.assign(new Error('leadMinutes must be an integer between 0 and 180'), {
      status: 400,
      code: 'VALIDATION_ERROR',
    });
  }

  const meeting = meetingId
    ? db.prepare('SELECT * FROM meetings WHERE id = ? AND profile_id = ?').get(Number(meetingId), profileId)
    : title
      ? db
          .prepare(
            `SELECT * FROM meetings WHERE title = ? AND profile_id = ? AND start_at >= ?
             ORDER BY start_at ASC LIMIT 1`,
          )
          .get(String(title), profileId, new Date().toISOString())
      : null;

  if (!meeting) {
    throw Object.assign(new Error('Meeting not found for that id/title'), { status: 404, code: 'NOT_FOUND' });
  }

  db.prepare('UPDATE meetings SET remind_minutes = ? WHERE id = ? AND profile_id = ?').run(
    lead,
    meeting.id,
    profileId,
  );
  const remindAt = new Date(new Date(meeting.start_at).getTime() - lead * 60_000).toISOString();
  return { meetingId: meeting.id, title: meeting.title, startAt: meeting.start_at, leadMinutes: lead, remindAt };
}

export { EMAIL_RE, REPO_RE };
