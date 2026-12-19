import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import fs from "node:fs";

const globalForDb = globalThis;

function createDb() {
  const dbPath = process.env.FOKUS_DB || path.join(process.cwd(), "data", "fokus.db");
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT,
      name TEXT,
      picture TEXT,
      provider TEXT NOT NULL DEFAULT 'google',
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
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
    CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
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
