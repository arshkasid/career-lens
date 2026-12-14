import type { Report } from "./types";

const bullets = (items: string[]) => items.map((i) => `- ${i}`).join("\n");
const cite = (ids: number[]) => (ids.length ? ` ${ids.map((i) => `[${i}]`).join("")}` : "");

export function formatMoney(value: number, currency: string): string {
  if (!value) return "n/a";
  try {
    const compact = value >= 100000;
    // Indian pay is quoted in lakhs and crores, which the en-IN locale produces.
    return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en", {
      style: "currency",
      currency: currency || "USD",
      notation: compact ? "compact" : "standard",
      maximumFractionDigits: compact ? 1 : 0,
    }).format(value);
  } catch {
    return `${currency} ${value.toLocaleString("en")}`;
  }
}

/** Render a report as Markdown, for export and for the MCP server. */
export function reportToMarkdown(report: Report): string {
  const { job, company, culture, compensation, fit, studyPath, interview, resumeTips, critic } = report;
  const out: string[] = [];
  out.push(`# ${job.title}${job.company ? ` at ${job.company}` : ""}`);
  out.push(`**Fit score: ${fit.score}/100** (${fit.verdict})`);
  out.push([job.location, job.workMode !== "unknown" ? job.workMode : "", job.seniority, job.employmentType].filter(Boolean).join(" · "));
  out.push(`## Role\n${job.summary}`);
  if (job.responsibilities.length) out.push(`### Responsibilities\n${bullets(job.responsibilities)}`);

  out.push(`## Your fit\n${fit.summary}`);
  if (fit.strengths.length) out.push(`### Strengths\n${bullets(fit.strengths)}`);
  if (fit.risks.length) out.push(`### Risks\n${bullets(fit.risks)}`);
  if (fit.skills.length) {
    out.push(
      `### Skills\n| Skill | Importance | Status | Notes |\n|---|---|---|---|\n` +
        fit.skills.map((s) => `| ${s.name} | ${s.importance} | ${s.status} | ${(s.note || s.evidence).replace(/\|/g, "/")} |`).join("\n"),
    );
  }

  if (company) {
    out.push(`## Company${cite(company.sources)}\n${company.overview}`);
    const facts = [
      ["Industry", company.industry],
      ["Size", company.size],
      ["Founded", company.founded],
      ["Headquarters", company.headquarters],
      ["Funding", company.funding],
    ].filter(([, v]) => v);
    if (facts.length) out.push(facts.map(([k, v]) => `- **${k}:** ${v}`).join("\n"));
    if (company.products.length) out.push(`### Products\n${bullets(company.products)}`);
    if (company.recentNews.length) out.push(`### Recent news\n${company.recentNews.map((n) => `- **${n.headline}** ${n.detail}`).join("\n")}`);
  }
  if (culture) {
    out.push(`## Culture${cite(culture.sources)}\n${culture.summary}`);
    if (culture.positives.length) out.push(`### What people like\n${bullets(culture.positives)}`);
    if (culture.concerns.length) out.push(`### What people criticise\n${bullets(culture.concerns)}`);
    if (culture.workLifeBalance) out.push(`**Work-life balance:** ${culture.workLifeBalance}`);
    if (culture.redFlags.length) out.push(`### Red flags\n${bullets(culture.redFlags)}`);
  }
  if (compensation) {
    out.push(`## Compensation${cite(compensation.sources)}`);
    if (compensation.mid || compensation.low || compensation.high) {
      out.push(
        `**${formatMoney(compensation.low, compensation.currency)} to ${formatMoney(compensation.high, compensation.currency)}** per ${compensation.period}, typical ${formatMoney(compensation.mid, compensation.currency)} (confidence: ${compensation.confidence})`,
      );
    } else out.push("No reliable pay data was found.");
    if (compensation.breakdown) out.push(compensation.breakdown);
    if (compensation.notes) out.push(compensation.notes);
    if (compensation.benefits.length) out.push(`### Benefits\n${bullets(compensation.benefits)}`);
    if (compensation.negotiationTips.length) out.push(`### Negotiation\n${bullets(compensation.negotiationTips)}`);
  }
  if (studyPath) {
    out.push(`## Study path (${studyPath.totalWeeks} weeks, about ${studyPath.hoursPerWeek} h/week)\n${studyPath.overview}`);
    for (const week of studyPath.weeks) {
      out.push(
        `### Week ${week.week}: ${week.focus}\n${bullets(week.goals)}` +
          (week.resources.length ? `\n\n**Resources**\n${week.resources.map((r) => `- ${r.url ? `[${r.title}](${r.url})` : r.title} (${r.type})`).join("\n")}` : "") +
          (week.project ? `\n\n**Project:** ${week.project}` : ""),
      );
    }
  }
  if (interview) {
    out.push("## Interview prep");
    if (interview.process.length) out.push(`### Process\n${interview.process.map((p, i) => `${i + 1}. ${p}`).join("\n")}`);
    if (interview.technicalQuestions.length)
      out.push(`### Technical questions\n${interview.technicalQuestions.map((q) => `- **${q.question}**\n  - Why: ${q.why}\n  - Approach: ${q.hint}`).join("\n")}`);
    if (interview.behavioralQuestions.length)
      out.push(`### Behavioural questions\n${interview.behavioralQuestions.map((q) => `- **${q.question}**\n  - Talking point: ${q.talkingPoint}`).join("\n")}`);
    if (interview.questionsToAsk.length) out.push(`### Questions to ask\n${bullets(interview.questionsToAsk)}`);
    if (interview.tips.length) out.push(`### Tips\n${bullets(interview.tips)}`);
  }
  if (resumeTips) {
    out.push("## Resume tailoring");
    if (resumeTips.keywordsToAdd.length) out.push(`**Keywords to add:** ${resumeTips.keywordsToAdd.join(", ")}`);
    if (resumeTips.bulletRewrites.length)
      out.push(resumeTips.bulletRewrites.map((b) => `- Before: ${b.before}\n  After: **${b.after}**\n  Why: ${b.why}`).join("\n"));
    if (resumeTips.generalTips.length) out.push(bullets(resumeTips.generalTips));
  }
  if (critic?.notes.length) out.push(`## Caveats (confidence: ${critic.confidence})\n${bullets(critic.notes)}`);
  if (report.sources.length) out.push(`## Sources\n${report.sources.map((s) => `${s.id}. [${s.title}](${s.url})`).join("\n")}`);
  return out.filter(Boolean).join("\n\n") + "\n";
}
