import { activeRuns, addEvent, createAnalysis, getAnalysis, updateAnalysis } from "../analyses";
import { getProfile } from "../resume";
import { getSettings } from "../settings";
import { AGENTS, type AgentId, type Report } from "../types";
import { RunContext } from "./context";
import { companyResearcher, compensationResearcher, cultureResearcher } from "./research";
import { critic, gapAnalyst, interviewCoach, jobAnalyst, resumeAnalyst, resumeCoach, studyCoach } from "./specialists";

const agentName = (id: AgentId) => AGENTS.find((a) => a.id === id)?.name ?? id;

function describe(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function isAbort(err: unknown, signal: AbortSignal): boolean {
  return signal.aborted || (err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError"));
}

/** Run one agent with status events. Returns null on a non-fatal failure. */
async function runAgent<T>(
  ctx: RunContext,
  problems: Record<string, string>,
  id: AgentId,
  section: string | null,
  fn: () => Promise<T>,
  fatal = false,
): Promise<T | null> {
  ctx.check();
  const started = Date.now();
  ctx.emit(id, "status", `${agentName(id)} started`, { status: "running" });
  try {
    const result = await fn();
    ctx.emit(id, "status", `${agentName(id)} finished`, { status: "done", ms: Date.now() - started });
    return result;
  } catch (err) {
    if (isAbort(err, ctx.signal) && ctx.signal.aborted) throw err;
    const message = describe(err);
    ctx.emit(id, "status", message, { status: "error", ms: Date.now() - started });
    if (fatal) throw err;
    if (section) problems[section] = message;
    return null;
  }
}

async function together(parallel: boolean, tasks: (() => Promise<void>)[]) {
  if (parallel) {
    const results = await Promise.allSettled(tasks.map((t) => t()));
    const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined;
    if (failed) throw failed.reason;
  } else {
    for (const task of tasks) await task();
  }
}

async function execute(analysisId: string, jobUrl: string | null, jobText: string, signal: AbortSignal) {
  const settings = getSettings();
  const started = Date.now();
  const problems: Record<string, string> = {};
  const ctx = new RunContext(analysisId, settings, signal, {
    jobText,
    profile: getProfile(),
    evidence: {},
    extraEvidence: "",
  });
  const s = ctx.state;
  const parallel =
    settings.generation.parallelAgents === "on" ||
    (settings.generation.parallelAgents === "auto" && settings.provider !== "ollama");

  ctx.emit("orchestrator", "log", `Run started with ${settings.provider} / ${settings.providers[settings.provider].model}. Agents run ${parallel ? "in parallel" : "one at a time"}.`);

  // Stage 1: understand the posting
  s.job = (await runAgent(ctx, problems, "job-analyst", null, () => jobAnalyst(ctx, jobUrl), true))!;
  updateAnalysis(analysisId, { title: s.job.title, company: s.job.company || null, jobText: s.jobText });

  // Stage 2: research the company and read the resume
  await together(parallel, [
    async () => void (await runAgent(ctx, problems, "resume-analyst", null, () => resumeAnalyst(ctx))),
    async () => void (s.company = await runAgent(ctx, problems, "company-researcher", "company", () => companyResearcher(ctx))),
    async () => void (s.culture = await runAgent(ctx, problems, "culture-researcher", "culture", () => cultureResearcher(ctx))),
    async () => void (s.compensation = await runAgent(ctx, problems, "compensation-researcher", "compensation", () => compensationResearcher(ctx))),
  ]);

  // Stage 3: compare
  s.fit = (await runAgent(ctx, problems, "gap-analyst", null, () => gapAnalyst(ctx), true))!;

  // Stage 4: advise
  await together(parallel, [
    async () => void (s.studyPath = await runAgent(ctx, problems, "study-coach", "studyPath", () => studyCoach(ctx))),
    async () => void (s.interview = await runAgent(ctx, problems, "interview-coach", "interview", () => interviewCoach(ctx))),
    async () => void (s.resumeTips = await runAgent(ctx, problems, "resume-coach", "resumeTips", () => resumeCoach(ctx))),
  ]);

  // Stage 5: review, and send weak sections back to their authors once
  const review = await runAgent(ctx, problems, "critic", null, async () => {
    const result = await critic(ctx);
    const seen = new Set<string>();
    const issues = result.issues.filter((i) => !seen.has(i.section) && seen.add(i.section)).slice(0, 2);
    for (const issue of issues) {
      ctx.check();
      const feedback = `${issue.problem} ${issue.fix}`;
      ctx.log("critic", `Sent ${issue.section} back for revision: ${issue.problem}`);
      try {
        if (issue.section === "fit") {
          ctx.emit("gap-analyst", "status", "Revising after review", { status: "running" });
          s.fit = await gapAnalyst(ctx, feedback);
          ctx.emit("gap-analyst", "status", "Revision finished", { status: "done" });
        } else if (issue.section === "studyPath") {
          ctx.emit("study-coach", "status", "Revising after review", { status: "running" });
          s.studyPath = await studyCoach(ctx, feedback);
          ctx.emit("study-coach", "status", "Revision finished", { status: "done" });
        } else if (issue.section === "interview") {
          ctx.emit("interview-coach", "status", "Revising after review", { status: "running" });
          s.interview = await interviewCoach(ctx, feedback);
          ctx.emit("interview-coach", "status", "Revision finished", { status: "done" });
        } else {
          ctx.emit("resume-coach", "status", "Revising after review", { status: "running" });
          s.resumeTips = await resumeCoach(ctx, feedback);
          ctx.emit("resume-coach", "status", "Revision finished", { status: "done" });
        }
      } catch (err) {
        if (ctx.signal.aborted) throw err;
        const author = { fit: "gap-analyst", studyPath: "study-coach", interview: "interview-coach", resumeTips: "resume-coach" } as const;
        ctx.emit(author[issue.section], "status", "Revision failed, keeping the first draft", { status: "done" });
      }
    }
    if (issues.length === 0) ctx.log("critic", "No section needed a rewrite");
    return result;
  });

  const report: Report = {
    job: s.job,
    company: s.company ?? null,
    culture: s.culture ?? null,
    compensation: s.compensation ?? null,
    fit: s.fit!,
    studyPath: s.studyPath ?? null,
    interview: s.interview ?? null,
    resumeTips: s.resumeTips ?? null,
    critic: review,
    sources: ctx.sources,
    problems,
    meta: {
      model: settings.providers[settings.provider].model,
      provider: settings.provider,
      durationMs: Date.now() - started,
      searches: ctx.counters.searches,
      pagesRead: ctx.counters.pagesRead,
    },
  };
  updateAnalysis(analysisId, { status: "done", report, fitScore: report.fit.score, finishedAt: Date.now(), error: null });
  ctx.emit("orchestrator", "done", "Report ready", { fitScore: report.fit.score });
}

/** Start an analysis in the background and return its id straight away. */
export function startAnalysis(input: { jobUrl?: string | null; jobText?: string }): string {
  const settings = getSettings();
  const id = createAnalysis({
    jobUrl: input.jobUrl,
    jobText: input.jobText,
    model: `${settings.provider}/${settings.providers[settings.provider].model}`,
  });
  const controller = new AbortController();
  activeRuns.set(id, controller);
  void execute(id, input.jobUrl || null, input.jobText ?? "", controller.signal)
    .catch((err) => {
      if (controller.signal.aborted) {
        updateAnalysis(id, { status: "cancelled", error: "Cancelled.", finishedAt: Date.now() });
        addEvent(id, "orchestrator", "error", "Run cancelled", { cancelled: true });
      } else {
        const message = describe(err);
        updateAnalysis(id, { status: "error", error: message, finishedAt: Date.now() });
        addEvent(id, "orchestrator", "error", message);
      }
    })
    .finally(() => {
      activeRuns.delete(id);
    });
  return id;
}

export function cancelAnalysis(id: string): boolean {
  const controller = activeRuns.get(id);
  if (!controller) return false;
  controller.abort();
  return true;
}

/** Start a run and wait for it to finish. Used by the MCP server. */
export async function analyzeAndWait(input: { jobUrl?: string | null; jobText?: string }) {
  const id = startAnalysis(input);
  for (;;) {
    await new Promise((r) => setTimeout(r, 1500));
    const analysis = getAnalysis(id);
    if (!analysis || analysis.status !== "running") return analysis;
  }
}
