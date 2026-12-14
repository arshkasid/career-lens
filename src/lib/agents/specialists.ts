import { generateJSON } from "../llm";
import { indexDocument, retrieve } from "../rag";
import { indexResume, profileForPrompt } from "../resume";
import { fetchPage } from "../search/fetch-page";
import { webSearch } from "../search";
import {
  CriticSchema,
  FitSchema,
  InterviewSchema,
  JobSchema,
  ResumeTipsSchema,
  StudyPathSchema,
  type CriticReview,
  type Fit,
  type InterviewPrep,
  type Job,
  type ResumeTips,
  type StudyPath,
} from "../types";
import { callExternalTools, type RunContext } from "./context";

const feedbackNote = (feedback?: string) =>
  feedback ? `\n\nA reviewer rejected your previous draft. Fix this: ${feedback}` : "";

// ------------------------------------------------------------ Job Analyst

export async function jobAnalyst(ctx: RunContext, jobUrl: string | null): Promise<Job> {
  if (!ctx.state.jobText.trim() && jobUrl) {
    ctx.log("job-analyst", `Opening ${jobUrl}`);
    try {
      const page = await fetchPage(jobUrl);
      ctx.state.jobText = page.text;
      ctx.log("job-analyst", `Read ${page.text.length.toLocaleString()} characters from the posting`);
    } catch {
      throw new Error("Could not read the job posting from that link. The site may block automated access. Paste the posting text instead.");
    }
  }
  const text = ctx.state.jobText.trim();
  if (text.length < 120) throw new Error("The job posting is too short to analyse. Paste the full posting text.");
  ctx.check();

  const job = await generateJSON({
    schema: JobSchema,
    signal: ctx.signal,
    temperature: 0.1,
    system:
      "You are an expert technical recruiter. Extract the structured details of this job posting. " +
      "Split requirements into short, atomic skills (for example 'Kubernetes', '5+ years backend experience'). " +
      "Copy facts as written and leave a field empty when the posting does not say.",
    prompt: `${jobUrl ? `Posting URL: ${jobUrl}\n\n` : ""}Job posting:\n\n${text.slice(0, 12000)}`,
  });
  if (!job.title) throw new Error("This does not look like a job posting. No job title could be found.");
  await indexDocument({
    scope: `job:${ctx.analysisId}`,
    url: jobUrl || `job://${ctx.analysisId}`,
    title: `Job posting: ${job.title}${job.company ? ` at ${job.company}` : ""}`,
    text,
    kind: "job",
    force: true,
  });
  ctx.log("job-analyst", `${job.title}${job.company ? ` at ${job.company}` : ""}: ${job.mustHave.length} required and ${job.niceToHave.length} preferred skills`);
  return job;
}

// --------------------------------------------------------- Resume Analyst

export async function resumeAnalyst(ctx: RunContext): Promise<void> {
  const job = ctx.state.job!;
  await indexResume();
  const requirements = [...job.mustHave, ...job.niceToHave].slice(0, 30);
  let found = 0;
  for (const requirement of requirements) {
    ctx.check();
    const hits = await retrieve({ scopes: ["resume"], query: requirement, k: 1 });
    if (hits[0] && hits[0].score > 0.35) {
      ctx.state.evidence[requirement] = hits[0].text.replace(/\s+/g, " ").slice(0, 320);
      found++;
    }
  }
  ctx.log("resume-analyst", `Found resume evidence for ${found} of ${requirements.length} requirements`);
  const name = ctx.state.profile.structured?.name;
  ctx.state.extraEvidence = await callExternalTools(
    ctx,
    "resume-analyst",
    `Find extra evidence of the candidate's skills${name ? ` (candidate: ${name})` : ""} relevant to: ${requirements.slice(0, 10).join(", ")}. Candidate profile: ${profileForPrompt(ctx.state.profile, 800)}`,
  );
}

// ------------------------------------------------------------ Gap Analyst

export async function gapAnalyst(ctx: RunContext, feedback?: string): Promise<Fit> {
  const job = ctx.state.job!;
  const evidence = Object.entries(ctx.state.evidence)
    .map(([skill, line]) => `- ${skill}: "${line}"`)
    .join("\n");
  ctx.log("gap-analyst", `Comparing ${job.mustHave.length + job.niceToHave.length} requirements with your resume`);
  const fit = await generateJSON({
    schema: FitSchema,
    signal: ctx.signal,
    temperature: 0.2,
    system:
      "You are a senior hiring manager screening a candidate. Compare the resume with the job requirements. " +
      "Create one entry in 'skills' for every required and preferred skill. " +
      "Mark a skill 'matched' only when the resume clearly shows it, 'partial' when it shows something related or weaker, and 'missing' otherwise. " +
      "Required skills are 'critical' or 'important'. Preferred skills are 'nice'. Be honest and specific, and never credit a skill the resume does not show.",
    prompt:
      `JOB: ${job.title}${job.company ? ` at ${job.company}` : ""} (${job.seniority || "level not stated"})\n` +
      `Required: ${job.mustHave.join("; ") || "not listed"}\nPreferred: ${job.niceToHave.join("; ") || "not listed"}\n` +
      `Responsibilities: ${job.responsibilities.slice(0, 10).join("; ")}\n\n` +
      `CANDIDATE:\n${profileForPrompt(ctx.state.profile)}\n\n` +
      `Resume passages retrieved for each requirement:\n${evidence || "(none found)"}` +
      (ctx.state.extraEvidence ? `\n\nExtra evidence from connected tools:\n${ctx.state.extraEvidence.slice(0, 3000)}` : "") +
      feedbackNote(feedback),
  });

  // Blend the model's score with one computed from the skill table, so a
  // generous or harsh model cannot drift far from its own evidence.
  const weight = { critical: 3, important: 2, nice: 1 } as const;
  const credit = { matched: 1, partial: 0.5, missing: 0 } as const;
  const total = fit.skills.reduce((n, s) => n + weight[s.importance], 0);
  const earned = fit.skills.reduce((n, s) => n + weight[s.importance] * credit[s.status], 0);
  const computed = total ? (100 * earned) / total : NaN;
  const stated = fit.score >= 1 && fit.score <= 100 ? fit.score : NaN;
  fit.score = Math.round(
    Number.isNaN(computed) ? (Number.isNaN(stated) ? 0 : stated) : Number.isNaN(stated) ? computed : 0.6 * computed + 0.4 * stated,
  );
  const order = { missing: 0, partial: 1, matched: 2 } as const;
  fit.skills.sort((a, b) => weight[b.importance] - weight[a.importance] || order[a.status] - order[b.status]);
  ctx.log("gap-analyst", `Fit score ${fit.score}. ${fit.skills.filter((s) => s.status === "missing").length} skills missing, ${fit.skills.filter((s) => s.status === "partial").length} partial`);
  return fit;
}

// ------------------------------------------------------------ Study Coach

export async function studyCoach(ctx: RunContext, feedback?: string): Promise<StudyPath> {
  const job = ctx.state.job!;
  const fit = ctx.state.fit!;
  const gaps = fit.skills.filter((s) => s.status !== "matched");
  if (gaps.length === 0) {
    return {
      totalWeeks: 0,
      hoursPerWeek: 0,
      overview: "Your resume already covers every listed requirement. Spend your time on interview practice instead of new study.",
      weeks: [],
    };
  }

  // Look up real learning resources for the biggest gaps, so links are not invented.
  const links: { skill: string; title: string; url: string }[] = [];
  for (const gap of gaps.slice(0, 3)) {
    ctx.check();
    try {
      const query = `best ${gap.name} course tutorial documentation`;
      const response = await webSearch(query, { limit: 4 });
      ctx.counters.searches++;
      ctx.emit("study-coach", "search", query, { engine: response.engine, count: response.results.length, cached: response.cached });
      for (const r of response.results) links.push({ skill: gap.name, title: r.title, url: r.url });
    } catch {
      // links are a bonus, the plan works without them
    }
  }

  ctx.log("study-coach", `Planning around ${gaps.length} gap${gaps.length === 1 ? "" : "s"}`);
  const path = await generateJSON({
    schema: StudyPathSchema,
    signal: ctx.signal,
    system:
      "You are a pragmatic technical mentor. Build a week-by-week study plan that closes the candidate's gaps for this job, most important gaps first. " +
      "Assume about 8 hours a week unless the gaps are small. Keep it between 2 and 10 weeks. " +
      "Every week needs concrete goals and one small project that produces something to show in an interview. " +
      "For resource links, use only URLs from the provided list. Leave url empty for anything else.",
    prompt:
      `Target job: ${job.title}${job.company ? ` at ${job.company}` : ""}\n` +
      `Candidate level: ${ctx.state.profile.structured?.headline || "see skills"}; existing skills: ${(ctx.state.profile.structured?.skills ?? []).slice(0, 40).join(", ")}\n\n` +
      `Gaps to close (importance, status):\n${gaps.map((g) => `- ${g.name} (${g.importance}, ${g.status}): ${g.note}`).join("\n")}\n\n` +
      `Real resources you may link:\n${links.map((l) => `- [${l.skill}] ${l.title}: ${l.url}`).join("\n") || "(none)"}` +
      feedbackNote(feedback),
  });
  const allowed = new Set(links.map((l) => l.url));
  path.weeks.forEach((week, i) => {
    week.week = i + 1;
    for (const resource of week.resources) if (!allowed.has(resource.url)) resource.url = "";
  });
  path.totalWeeks = path.weeks.length;
  if (!path.hoursPerWeek || path.hoursPerWeek > 60) path.hoursPerWeek = 8;
  return path;
}

// -------------------------------------------------------- Interview Coach

export async function interviewCoach(ctx: RunContext, feedback?: string): Promise<InterviewPrep> {
  const job = ctx.state.job!;
  const fit = ctx.state.fit!;
  const passages = await retrieve({
    scopes: [ctx.companyScope],
    query: `${job.company} ${job.title} interview process rounds questions asked`,
    k: 5,
  });
  ctx.log("interview-coach", "Writing likely questions and your talking points");
  return generateJSON({
    schema: InterviewSchema,
    signal: ctx.signal,
    system:
      "You are an interview coach who has prepared hundreds of candidates. Prepare this candidate for this specific job. " +
      "Give 6 to 8 technical questions aimed at the role's core skills and the candidate's weak spots, and 4 to 5 behavioural questions. " +
      "Each behavioural talking point must draw on something real from the candidate's resume. " +
      "Base the process on the research when it exists, otherwise describe the typical process for this kind of role and say so in the tips.",
    prompt:
      `JOB: ${job.title}${job.company ? ` at ${job.company}` : ""}\nSummary: ${job.summary}\nRequired: ${job.mustHave.join("; ")}\n\n` +
      `CANDIDATE:\n${profileForPrompt(ctx.state.profile, 3500)}\n\n` +
      `Strengths: ${fit.strengths.join("; ")}\nGaps: ${fit.skills.filter((s) => s.status !== "matched").map((s) => s.name).join(", ") || "none"}\n\n` +
      `Known interview process from research: ${(ctx.state.culture?.interviewProcess ?? []).join(" > ") || "unknown"}\n` +
      `Research passages:\n${passages.map((p) => `- ${p.text.slice(0, 500)}`).join("\n") || "(none)"}` +
      feedbackNote(feedback),
  });
}

// ----------------------------------------------------------- Resume Coach

export async function resumeCoach(ctx: RunContext, feedback?: string): Promise<ResumeTips> {
  const job = ctx.state.job!;
  const fit = ctx.state.fit!;
  ctx.log("resume-coach", "Rewriting resume lines for this posting");
  return generateJSON({
    schema: ResumeTipsSchema,
    signal: ctx.signal,
    system:
      "You are a resume writer who tailors resumes to specific postings. Suggest truthful improvements only. " +
      "Never suggest claiming a skill the candidate lacks. For rewrites, quote a real line from the resume in 'before' " +
      "and make 'after' more specific, quantified where the resume supports it, and aligned with the posting's language. Give 3 to 5 rewrites.",
    prompt:
      `JOB: ${job.title}${job.company ? ` at ${job.company}` : ""}\nKeywords: ${job.keywords.join(", ")}\nRequired: ${job.mustHave.join("; ")}\n\n` +
      `Matched skills: ${fit.skills.filter((s) => s.status === "matched").map((s) => s.name).join(", ")}\n` +
      `Partial skills: ${fit.skills.filter((s) => s.status === "partial").map((s) => s.name).join(", ")}\n\n` +
      `RESUME TEXT:\n${ctx.state.profile.rawText.slice(0, 7000)}` +
      feedbackNote(feedback),
  });
}

// ----------------------------------------------------------------- Critic

export async function critic(ctx: RunContext): Promise<CriticReview> {
  const s = ctx.state;
  const digest = {
    job: { title: s.job!.title, company: s.job!.company, mustHave: s.job!.mustHave },
    researchFound: {
      company: !!s.company?.overview,
      culture: !!s.culture?.summary,
      compensation: !!(s.compensation && s.compensation.mid > 0),
      sourceCount: ctx.sources.length,
    },
    compensation: s.compensation ? { low: s.compensation.low, mid: s.compensation.mid, high: s.compensation.high, currency: s.compensation.currency, confidence: s.compensation.confidence } : null,
    fit: s.fit && { score: s.fit.score, verdict: s.fit.verdict, skills: s.fit.skills.map((k) => `${k.name}: ${k.status}${k.evidence ? ` (evidence: ${k.evidence.slice(0, 80)})` : ""}`) },
    studyPath: s.studyPath && { weeks: s.studyPath.weeks.map((w) => `${w.week}: ${w.focus} [${w.skills.join(", ")}]`) },
    interview: s.interview && { technical: s.interview.technicalQuestions.map((q) => q.question), behavioural: s.interview.behavioralQuestions.length },
    resumeTips: s.resumeTips && { keywords: s.resumeTips.keywordsToAdd, rewrites: s.resumeTips.bulletRewrites.length },
  };
  ctx.log("critic", "Checking every section against the evidence");
  const review = await generateJSON({
    schema: CriticSchema,
    signal: ctx.signal,
    temperature: 0.1,
    system:
      "You are a sceptical reviewer checking a career report before the candidate reads it. Look for: skills marked matched without resume evidence, " +
      "a study plan that ignores critical gaps, interview questions unrelated to the role, resume advice that would mean lying, and conclusions resting on thin research. " +
      "Report an issue only when a section needs a rewrite. Put smaller caveats in notes. Set confidence by how well sourced the research is.",
    prompt: `Candidate skills on record: ${(s.profile.structured?.skills ?? []).slice(0, 50).join(", ")}\n\nReport digest:\n${JSON.stringify(digest, null, 1).slice(0, 9000)}`,
  });
  review.issues = review.issues.filter((i) => i.problem && i.fix);
  return review;
}

