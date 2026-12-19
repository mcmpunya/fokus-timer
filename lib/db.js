import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import fs from "node:fs";

const globalForDb = globalThis;

function resolveDbPath() {
  if (process.env.FOKUS_DB) return process.env.FOKUS_DB;
  return path.join(process.cwd(), "data", "fokus.db");
}

function createDb() {
  const dbPath = resolveDbPath();
  let db;
  try {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    db = new DatabaseSync(dbPath);
  } catch (err) {
    // Serverless platforms (Vercel etc.) mount the project read-only; only
    // /tmp is writable there. Degrade to an ephemeral DB instead of crashing
    // every route: sync still works within a warm instance, but data resets
    // on cold starts — durable storage needs a volume (Docker/VPS) or an
    // external database.
    if (process.env.FOKUS_DB) throw err; // explicit path must be honoured
    const tmpPath = path.join("/tmp", "fokus-data", "fokus.db");
    console.warn(
      `[fokus] cannot open ${dbPath} (${err.code || err.message}) — ` +
        `falling back to ephemeral ${tmpPath}`
    );
    fs.mkdirSync(path.dirname(tmpPath), { recursive: true });
    db = new DatabaseSync(tmpPath);
  }
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT,
      name TEXT,
      picture TEXT,
      provider TEXT NOT NULL DEFAULT 'local',
      created_at INTEGER NOT NULL
    );
    -- No sessions table: accounts are local identities from localStorage
    -- ("local_…" in the x-fokus-user header), not cookie logins.
    CREATE TABLE IF NOT EXISTS settings (
      user_id TEXT PRIMARY KEY,
      json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS daily_stats (
      user_id TEXT NOT NULL,
      date TEXT NOT NULL,
      sessions INTEGER NOT NULL DEFAULT 0,
      focus_minutes INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, date)
    );
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint TEXT PRIMARY KEY,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_id TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS push_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      endpoint TEXT NOT NULL,
      end_at INTEGER NOT NULL,
      mode TEXT NOT NULL DEFAULT 'focus',
      lang TEXT NOT NULL DEFAULT 'en',
      attempts INTEGER NOT NULL DEFAULT 0,
      sent INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      qstash_id TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_push_events_due ON push_events(sent, end_at);
    CREATE TABLE IF NOT EXISTS app_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
  // Migrations for databases created before the QStash / repeat-alarm work.
  try {
    db.exec("ALTER TABLE push_events ADD COLUMN qstash_id TEXT");
  } catch {
    // column already exists
  }
  try {
    // Repeat budget for real-alarm behaviour: a closed app hears the alarm
    // again every minute until stopped/snoozed, at most this many extra times.
    db.exec("ALTER TABLE push_events ADD COLUMN repeat INTEGER NOT NULL DEFAULT 0");
  } catch {
    // column already exists
  }
  return db;
}

if (!globalForDb.__fokusDb) globalForDb.__fokusDb = createDb();

export default globalForDb.__fokusDb;
