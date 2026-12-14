import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

export const DATA_DIR = process.env.CAREER_LENS_DATA_DIR
  ? path.resolve(process.env.CAREER_LENS_DATA_DIR)
  : path.join(process.cwd(), "data");

type Globals = {
  __clDb?: Database.Database;
  __clVec?: boolean;
};
const g = globalThis as unknown as Globals;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  file_name TEXT,
  raw_text TEXT NOT NULL DEFAULT '',
  structured TEXT,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS analyses (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  finished_at INTEGER,
  status TEXT NOT NULL,
  job_url TEXT,
  job_text TEXT NOT NULL DEFAULT '',
  title TEXT,
  company TEXT,
  fit_score INTEGER,
  model TEXT,
  report TEXT,
  progress TEXT NOT NULL DEFAULT '{}',
  error TEXT
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  analysis_id TEXT NOT NULL,
  ts INTEGER NOT NULL,
  agent TEXT NOT NULL,
  type TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  data TEXT
);
CREATE INDEX IF NOT EXISTS events_analysis ON events(analysis_id, id);
CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scope TEXT NOT NULL,
  url TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'page',
  fetched_at INTEGER NOT NULL,
  UNIQUE(scope, url)
);
CREATE TABLE IF NOT EXISTS chunks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  scope TEXT NOT NULL,
  text TEXT NOT NULL,
  embedding BLOB,
  embed_model TEXT
);
CREATE INDEX IF NOT EXISTS chunks_scope ON chunks(scope);
CREATE TABLE IF NOT EXISTS search_cache (
  query TEXT PRIMARY KEY,
  engine TEXT NOT NULL,
  results TEXT NOT NULL,
  ts INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  analysis_id TEXT NOT NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
`;

export function db(): Database.Database {
  if (g.__clDb) return g.__clDb;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const database = new Database(path.join(DATA_DIR, "career-lens.db"));
  database.pragma("journal_mode = WAL");
  database.pragma("foreign_keys = ON");
  database.pragma("busy_timeout = 5000");
  database.exec(SCHEMA);
  // sqlite-vec gives us native vector distance functions. If the native
  // extension is unavailable on this platform, retrieval falls back to JS.
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sqliteVec = require("sqlite-vec") as { load: (d: Database.Database) => void };
    sqliteVec.load(database);
    database.prepare("select vec_version() as v").get();
    g.__clVec = true;
  } catch {
    g.__clVec = false;
  }
  // Any run still marked active belongs to a process that no longer exists.
  database
    .prepare("UPDATE analyses SET status='error', error='Interrupted: the app was restarted during this run.' WHERE status='running'")
    .run();
  g.__clDb = database;
  return database;
}

export function hasVec(): boolean {
  db();
  return !!g.__clVec;
}

export function parseJSON<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}
