// SQLite connection + schema init for SILAN.
// The database file is local-only (server/db/silan.db) — no external service sees it.
import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

export const DB_PATH = process.env.SILAN_DB_PATH || join(here, 'silan.db');

mkdirSync(dirname(DB_PATH), { recursive: true });

export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  priority TEXT CHECK(priority IN ('high', 'medium', 'low')) DEFAULT 'medium',
  status TEXT CHECK(status IN ('pending', 'completed')) DEFAULT 'pending',
  due_date TEXT,
  estimated_minutes INTEGER DEFAULT 60,
  source TEXT DEFAULT 'manual',
  source_ref TEXT,
  last_activity_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS daily_schedule (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER,
  time_slot TEXT NOT NULL,
  title TEXT NOT NULL,
  block_type TEXT DEFAULT 'task',
  plan_date TEXT NOT NULL,
  FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS agent_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_prompt TEXT NOT NULL,
  tool_name TEXT NOT NULL,
  tool_args TEXT NOT NULL,
  tool_result TEXT NOT NULL,
  provider TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS integrations (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  email TEXT,
  calendar_url TEXT,
  reminder_lead_minutes INTEGER DEFAULT 10,
  github_repo TEXT,
  github_account TEXT,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS meetings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  start_at TEXT NOT NULL,
  url TEXT,
  source TEXT DEFAULT 'manual',
  remind_minutes INTEGER DEFAULT 10,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO integrations (id) VALUES (1);

CREATE INDEX IF NOT EXISTS idx_meetings_start ON meetings(start_at);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON tasks(due_date);
CREATE INDEX IF NOT EXISTS idx_tasks_priority ON tasks(priority);
CREATE INDEX IF NOT EXISTS idx_schedule_plan_date ON daily_schedule(plan_date);
CREATE INDEX IF NOT EXISTS idx_logs_created_at ON agent_logs(created_at);
`);

/**
 * Additive migration for databases created by an earlier schema that lacked
 * last_activity_at. CREATE TABLE IF NOT EXISTS does not add columns to an
 * existing table, so check and patch the one column the watchdog depends on.
 */
function ensureTaskColumn(name, ddl, backfill) {
  const columns = db.prepare('PRAGMA table_info(tasks)').all();
  if (columns.some((column) => column.name === name)) return false;
  db.exec(`ALTER TABLE tasks ADD COLUMN ${ddl}`);
  if (backfill) db.exec(backfill);
  return true;
}

ensureTaskColumn('last_activity_at', 'last_activity_at DATETIME', 'UPDATE tasks SET last_activity_at = COALESCE(updated_at, CURRENT_TIMESTAMP)');
// GitHub issue URL, so re-syncing an issue can never insert a second task.
ensureTaskColumn('source_ref', 'source_ref TEXT');

db.exec('CREATE INDEX IF NOT EXISTS idx_tasks_source_ref ON tasks(source, source_ref)');

export default db;
