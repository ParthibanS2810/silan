// SILAN backend entrypoint. Binds 0.0.0.0 so phones on the same Wi-Fi can reach it.
import 'dotenv/config';
import { networkInterfaces } from 'node:os';
import cors from 'cors';
import express from 'express';
import agentRoutes from './routes/agentRoutes.js';
import integrationsRoutes from './routes/integrationsRoutes.js';
import scheduleRoutes from './routes/scheduleRoutes.js';
import ttsRoutes from './routes/ttsRoutes.js';
import taskRoutes from './routes/taskRoutes.js';
import { DB_PATH, db } from './db/database.js';
import { MODEL_CHAIN } from './services/llmAgent.js';

const PORT = Number(process.env.PORT) || 5000;
const HOST = '0.0.0.0';

const app = express();

const corsOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean)
  : true;

app.use(cors({ origin: corsOrigins }));
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (req, res) => {
  let database = 'ok';
  try {
    db.prepare('SELECT 1').get();
  } catch (error) {
    database = `error: ${error.message}`;
  }

  res.status(database === 'ok' ? 200 : 500).json({
    status: database === 'ok' ? 'ok' : 'degraded',
    service: 'silan',
    database,
    dbPath: DB_PATH,
    provider: 'gemini',
    model: MODEL_CHAIN[0],
    modelFallbacks: MODEL_CHAIN.slice(1),
    geminiKeyConfigured: Boolean(process.env.GEMINI_API_KEY),
    githubPatConfigured: Boolean(process.env.GITHUB_PAT),
    uptimeSeconds: Math.round(process.uptime()),
    time: new Date().toISOString(),
  });
});

app.use('/api/tasks', taskRoutes);
app.use('/api', integrationsRoutes);
app.use('/api', scheduleRoutes);
app.use('/api', agentRoutes);
app.use('/api', ttsRoutes);

app.use((req, res) => {
  res.status(404).json({ error: `No route for ${req.method} ${req.originalUrl}`, code: 'NOT_FOUND' });
});

// eslint-disable-next-line no-unused-vars -- Express needs the 4-arg signature.
app.use((error, req, res, next) => {
  if (error?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body must be valid JSON', code: 'INVALID_JSON' });
  }
  console.error('[silan] unhandled error:', error);
  res.status(500).json({ error: 'Internal server error', code: 'INTERNAL_ERROR' });
});

function lanAddresses() {
  const addresses = [];
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === 'IPv4' && !entry.internal) addresses.push(entry.address);
    }
  }
  return addresses;
}

app.listen(PORT, HOST, () => {
  console.log(`SILAN server listening on http://${HOST}:${PORT}`);
  for (const address of lanAddresses()) {
    console.log(`  phone/tablet: http://${address}:${PORT}/api/health`);
  }
  console.log(`  database: ${DB_PATH}`);
  console.log(`  gemini key: ${process.env.GEMINI_API_KEY ? 'configured' : 'MISSING (chat will 503)'}`);
});
