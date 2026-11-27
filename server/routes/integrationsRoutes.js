// Connected accounts: email/meeting reminders and the GitHub token/repo default.
// Mounted by index.js as: app.use('/api', integrationsRoutes)
//   GET  /api/integrations
//   POST /api/integrations/email   { email?, calendarUrl?, reminderLeadMinutes? }
//   POST /api/integrations/github  { repo?, token? }
//   GET  /api/meetings
//   POST /api/meetings             { title, startAt, url?, source? }
import { Router } from 'express';
import { getAccount } from '../services/githubApi.js';
import { checkSharedKeyLimit } from '../services/rateLimit.js';
import {
  REPO_RE,
  createMeeting,
  listUpcomingMeetings,
  readIntegrations,
  saveEmailSettings,
  saveGithubSettings,
} from '../services/meetings.js';

const router = Router();

function fail(res, error) {
  const status = error?.status ?? 500;
  if (status >= 500) console.error('[integrations]', error);
  return res.status(status).json({
    error: error?.message ?? 'Internal server error',
    code: error?.code ?? 'INTERNAL_ERROR',
  });
}

router.get('/integrations', (req, res) => {
  res.json(readIntegrations(req.profileId));
});

router.post('/integrations/email', (req, res) => {
  try {
    const { email, calendarUrl, reminderLeadMinutes } = req.body ?? {};
    res.json(saveEmailSettings({ email, calendarUrl, reminderLeadMinutes, profileId: req.profileId }));
  } catch (error) {
    fail(res, error);
  }
});

router.post('/integrations/github', async (req, res) => {
  const { repo, token } = req.body ?? {};
  try {
    let account = null;
    const effectiveToken = token || req.githubPat || process.env.GITHUB_PAT;

    if (token && req.usesSharedGithub) {
      checkSharedKeyLimit(req.profileId, 'github');
    }

    if (effectiveToken) {
      // Validate before adopting: a bad PAT must not replace a working one.
      account = await getAccount(String(effectiveToken).trim()).catch(() => null);
      if (token && !account) {
        return res.status(401).json({ error: 'GitHub rejected that token', code: 'GITHUB_AUTH' });
      }
    }

    if (repo && !REPO_RE.test(String(repo))) {
      return res.status(400).json({ error: 'repo must look like "owner/name"', code: 'VALIDATION_ERROR' });
    }

    const integrations = saveGithubSettings({ repo: repo ?? null, account, profileId: req.profileId });
    res.json({ ...integrations, tokenUpdated: Boolean(token) });
  } catch (error) {
    if (error?.code === 'GITHUB_AUTH') {
      return res.status(401).json({ error: 'GitHub rejected that token', code: 'GITHUB_AUTH' });
    }
    fail(res, error);
  }
});

router.get('/meetings', (req, res) => {
  try {
    const days = Number(req.query.days ?? 7);
    const limit = Number(req.query.limit ?? 20);
    res.json({
      leadMinutes: readIntegrations(req.profileId).reminderLeadMinutes,
      meetings: listUpcomingMeetings({
        days: Number.isFinite(days) ? Math.min(Math.max(days, 1), 60) : 7,
        limit: Number.isFinite(limit) ? limit : 20,
        profileId: req.profileId,
      }),
    });
  } catch (error) {
    fail(res, error);
  }
});

router.post('/meetings', (req, res) => {
  try {
    const { title, startAt, url, source } = req.body ?? {};
    const meeting = createMeeting({ title, startAt, url, source, profileId: req.profileId });
    const [enriched] = listUpcomingMeetings({ days: 60, limit: 50, profileId: req.profileId }).filter(
      (item) => item.id === meeting.id,
    );
    res.status(201).json({ meeting: enriched ?? meeting });
  } catch (error) {
    fail(res, error);
  }
});

export default router;
