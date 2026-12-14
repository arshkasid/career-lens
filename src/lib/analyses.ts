import { nanoid } from "nanoid";
import { db, parseJSON } from "./db";
import type { AgentId, AnalysisSummary, Report, RunEvent } from "./types";

type Listener = (event: RunEvent) => void;
type Globals = {
  __clListeners?: Map<string, Set<Listener>>;
  __clRuns?: Map<string, AbortController>;
};
const g = globalThis as unknown as Globals;
const listeners: Map<string, Set<Listener>> = (g.__clListeners ??= new Map<string, Set<Listener>>());
export const activeRuns: Map<string, AbortController> = (g.__clRuns ??= new Map<string, AbortController>());

type Row = {
  id: string;
  created_at: number;
  finished_at: number | null;
  status: AnalysisSummary["status"];
  job_url: string | null;
  job_text: string;
  title: string | null;
  company: string | null;
  fit_score: number | null;
  model: string | null;
  report: string | null;
  progress: string;
  error: string | null;
};

function summarize(row: Row): AnalysisSummary {
  return {
    id: row.id,
    createdAt: row.created_at,
    finishedAt: row.finished_at,
    status: row.status,
    title: row.title,
    company: row.company,
    fitScore: row.fit_score,
    jobUrl: row.job_url,
    model: row.model,
    error: row.error,
  };
}

export function createAnalysis(input: { jobUrl?: string | null; jobText?: string; model: string }): string {
  const id = nanoid(12);
  db()
    .prepare("INSERT INTO analyses(id, created_at, status, job_url, job_text, model) VALUES(?,?,?,?,?,?)")
    .run(id, Date.now(), "running", input.jobUrl || null, input.jobText ?? "", input.model);
  return id;
}

export function listAnalyses(): AnalysisSummary[] {
  const rows = db().prepare("SELECT * FROM analyses ORDER BY created_at DESC LIMIT 200").all() as Row[];
  return rows.map(summarize);
}

export type AnalysisDetail = AnalysisSummary & {
  jobText: string;
  report: Report | null;
  progress: Record<string, boolean>;
};

export function getAnalysis(id: string): AnalysisDetail | null {
  const row = db().prepare("SELECT * FROM analyses WHERE id=?").get(id) as Row | undefined;
  if (!row) return null;
  return {
    ...summarize(row),
    jobText: row.job_text,
    report: parseJSON<Report | null>(row.report, null),
    progress: parseJSON<Record<string, boolean>>(row.progress, {}),
  };
}

export function updateAnalysis(
  id: string,
  fields: Partial<{
    status: AnalysisSummary["status"];
    title: string | null;
    company: string | null;
    fitScore: number | null;
    report: Report;
    error: string | null;
    finishedAt: number;
    jobText: string;
    progress: Record<string, boolean>;
  }>,
) {
  const map: Record<string, string> = {
    status: "status",
    title: "title",
    company: "company",
    fitScore: "fit_score",
    report: "report",
    error: "error",
    finishedAt: "finished_at",
    jobText: "job_text",
    progress: "progress",
  };
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || !map[key]) continue;
    sets.push(`${map[key]}=?`);
    values.push(key === "report" || key === "progress" ? JSON.stringify(value) : value);
  }
  if (!sets.length) return;
  db()
    .prepare(`UPDATE analyses SET ${sets.join(", ")} WHERE id=?`)
    .run(...values, id);
}

export function deleteAnalysis(id: string) {
  activeRuns.get(id)?.abort();
  const database = db();
  database.prepare("DELETE FROM analyses WHERE id=?").run(id);
  database.prepare("DELETE FROM events WHERE analysis_id=?").run(id);
  database.prepare("DELETE FROM chat_messages WHERE analysis_id=?").run(id);
  database.prepare("DELETE FROM documents WHERE scope=?").run(`job:${id}`);
}

export function addEvent(
  analysisId: string,
  agent: AgentId,
  type: RunEvent["type"],
  message: string,
  data?: Record<string, unknown> | null,
): RunEvent {
  const ts = Date.now();
  const info = db()
    .prepare("INSERT INTO events(analysis_id, ts, agent, type, message, data) VALUES(?,?,?,?,?,?)")
    .run(analysisId, ts, agent, type, message, data ? JSON.stringify(data) : null);
  const event: RunEvent = { id: Number(info.lastInsertRowid), ts, agent, type, message, data: data ?? null };
  listeners.get(analysisId)?.forEach((fn) => {
    try {
      fn(event);
    } catch {
      // a broken subscriber must not break the run
    }
  });
  return event;
}

export function getEvents(analysisId: string, afterId = 0): RunEvent[] {
  const rows = db()
    .prepare("SELECT id, ts, agent, type, message, data FROM events WHERE analysis_id=? AND id>? ORDER BY id")
    .all(analysisId, afterId) as { id: number; ts: number; agent: AgentId; type: RunEvent["type"]; message: string; data: string | null }[];
  return rows.map((r) => ({ ...r, data: parseJSON<Record<string, unknown> | null>(r.data, null) }));
}

export function subscribe(analysisId: string, fn: Listener): () => void {
  let set = listeners.get(analysisId);
  if (!set) listeners.set(analysisId, (set = new Set()));
  set.add(fn);
  return () => {
    set.delete(fn);
    if (set.size === 0) listeners.delete(analysisId);
  };
}

export function getChat(analysisId: string): { role: "user" | "assistant"; content: string }[] {
  return db()
    .prepare("SELECT role, content FROM chat_messages WHERE analysis_id=? ORDER BY id")
    .all(analysisId) as { role: "user" | "assistant"; content: string }[];
}

export function addChat(analysisId: string, role: "user" | "assistant", content: string) {
  db().prepare("INSERT INTO chat_messages(analysis_id, role, content, created_at) VALUES(?,?,?,?)").run(analysisId, role, content, Date.now());
}
