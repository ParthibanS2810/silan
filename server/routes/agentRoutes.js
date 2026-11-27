// Agent + audit surface. Mounted by index.js as: app.use('/api', agentRoutes)
//   POST /api/agent/chat  { message, replyLanguage?, tamilStyle?, taskLanguage? }
//        -> { reply, toolCalls, tasks, schedule }
//   GET  /api/logs        -> latest 50 agent_logs rows
import { Router } from 'express';
import db from '../db/database.js';
import { fetchSchedule } from './scheduleRoutes.js';
import { getTasks, todayLocal } from '../tools/taskTools.js';
import { checkSharedKeyLimit } from '../services/rateLimit.js';
import { AgentError, runAgentTurn } from '../services/llmAgent.js';

const router = Router();

/** Fresh SQLite state so the client never renders a stale list after a tool call. */
function currentState(profileId) {
  const date = todayLocal();
  const { tasks } = getTasks({ status: 'all' }, profileId);
  const { blocks } = fetchSchedule(date, profileId);
  return { date, tasks, schedule: blocks };
}

router.post('/agent/chat', async (req, res) => {
  try {
    if (req.usesSharedGemini) checkSharedKeyLimit(req.profileId, 'gemini');

    const payload = req.body ?? {};
    const { reply, toolCalls, provider, model, replyLanguage, resolvedLanguage, tamilStyle, taskLanguage } =
      await runAgentTurn(
      payload.message,
      {
        // `language` is the pre-Stage-6 field name; keep accepting it.
        replyLanguage: payload.replyLanguage ?? payload.language,
        tamilStyle: payload.tamilStyle,
        taskLanguage: payload.taskLanguage,
        profileId: req.profileId,
        geminiKey: req.geminiKey,
        githubPat: req.githubPat,
      },
    );
    const { date, tasks, schedule } = currentState(req.profileId);

    res.json({
      reply,
      toolCalls,
      tasks,
      schedule,
      provider,
      model,
      date,
      replyLanguage,
      resolvedLanguage,
      tamilStyle,
      taskLanguage,
      language: replyLanguage,
    });
  } catch (error) {
    if (error instanceof AgentError) {
      return res.status(error.status).json({ error: error.message, code: error.code });
    }
    console.error('[agent] chat failed:', error);
    return res.status(500).json({ error: 'Agent turn failed', code: 'INTERNAL_ERROR' });
  }
});

router.get('/logs', (req, res) => {
  try {
    const limit = Number(req.query.limit ?? 50);
    const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 200) : 50;

    const rows = db
      .prepare(
        `SELECT id, user_prompt, tool_name, tool_args, tool_result, provider, created_at
         FROM agent_logs WHERE profile_id = ? ORDER BY id DESC LIMIT ?`,
      )
      .all(req.profileId, safeLimit);

    const logs = rows.map((row) => ({
      ...row,
      toolArgs: safeParse(row.tool_args),
      toolResult: safeParse(row.tool_result),
    }));

    res.json({ count: logs.length, logs });
  } catch (error) {
    console.error('[agent] logs failed:', error);
    res.status(500).json({ error: 'Could not read agent logs', code: 'INTERNAL_ERROR' });
  }
});

function safeParse(value) {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

export default router;
