import { z } from "zod";
import { generateJSON } from "../llm";
import { indexDocument, isDocumentFresh, retrieve } from "../rag";
import { fetchPage } from "../search/fetch-page";
import { webSearch, type SearchResult } from "../search";
import { CompanySchema, CompensationSchema, CultureSchema, type AgentId } from "../types";
import { callExternalTools, type RunContext } from "./context";

// Sites that block automated readers. Their search snippets are still useful evidence.
const SNIPPET_ONLY = /(glassdoor|linkedin|indeed|ambitionbox|facebook|instagram|twitter|x\.com|youtube|tiktok|reddit|quora|teamblind|pinterest)\./i;

const QueriesSchema = z.object({
  queries: z.array(z.string()).catch([]).describe("Short, specific web search queries"),
});

type ResearchSpec<T extends { sources: number[] }> = {
  agent: AgentId;
  topic: string;
  /** What the final answer should cover. Also used as the retrieval query. */
  question: string;
  fallbackQueries: string[];
  schema: z.ZodType<T>;
  system: string;
  useMcp?: boolean;
};

/**
 * The loop every research agent follows: plan queries, search the web, read
 * the best pages, store everything in the vector store, then retrieve the most
 * relevant passages and write a sourced brief.
 */
export async function runResearch<T extends { sources: number[] }>(ctx: RunContext, spec: ResearchSpec<T>): Promise<T> {
  const job = ctx.state.job!;
  const scope = ctx.companyScope;
  const subject = `${job.company || "the hiring company"} (${job.title}${job.location ? `, ${job.location}` : ""})`;

  // 1. Plan
  let queries: string[] = [];
  try {
    const planned = await generateJSON({
      schema: QueriesSchema,
      signal: ctx.signal,
      temperature: 0.2,
      system:
        "You are a research planner. Write exactly 3 web search queries that would surface the most useful pages. Keep each under 12 words and include the company name.",
      prompt: `Research goal: ${spec.topic}\nSubject: ${subject}\nIndustry hints from the job posting: ${job.summary.slice(0, 400)}`,
    });
    queries = planned.queries.map((q) => q.trim()).filter(Boolean);
  } catch {
    queries = [];
  }
  if (queries.length === 0) queries = spec.fallbackQueries;
  queries = [...new Set(queries)].slice(0, 3);
  ctx.check();

  // 2. Search
  const found: SearchResult[] = [];
  for (const query of queries) {
    ctx.check();
    try {
      const response = await webSearch(query);
      ctx.counters.searches++;
      ctx.emit(spec.agent, "search", query, {
        engine: response.engine,
        count: response.results.length,
        cached: response.cached,
        note: response.note,
      });
      for (const r of response.results) if (!found.some((f) => f.url === r.url)) found.push(r);
    } catch (err) {
      ctx.emit(spec.agent, "search", query, { count: 0, note: err instanceof Error ? err.message : String(err) });
    }
  }

  // 3. Read the most promising pages, keep snippets for the rest
  const readable = found.filter((r) => !SNIPPET_ONLY.test(r.url));
  const toRead = readable.slice(0, ctx.settings.search.pagesPerAgent);
  await Promise.allSettled(
    toRead.map(async (result) => {
      if (isDocumentFresh(scope, result.url)) {
        ctx.emit(spec.agent, "source", result.title, { url: result.url, reused: true });
        return;
      }
      try {
        const page = await fetchPage(result.url);
        ctx.check();
        await indexDocument({ scope, url: result.url, title: page.title || result.title, text: page.text, kind: "page", force: true });
        ctx.counters.pagesRead++;
        ctx.emit(spec.agent, "source", page.title || result.title, { url: result.url });
      } catch {
        await indexDocument({ scope, url: result.url, title: result.title, text: `${result.title}. ${result.snippet}`, kind: "snippet" });
      }
    }),
  );
  ctx.check();
  for (const result of found) {
    if (toRead.includes(result) || !result.snippet) continue;
    await indexDocument({ scope, url: result.url, title: result.title, text: `${result.title}. ${result.snippet}`, kind: "snippet" });
  }

  // Optional: extra facts from the user's own MCP servers
  if (spec.useMcp) {
    const extra = await callExternalTools(ctx, spec.agent, `${spec.topic} for ${subject}`);
    if (extra) {
      await indexDocument({ scope, url: `mcp://${spec.agent}/${ctx.analysisId}`, title: "External tool results", text: extra, kind: "tool", force: true });
    }
  }

  // 4. Retrieve and write
  const passages = await retrieve({ scopes: [scope], query: `${job.company} ${job.title} ${spec.question}`, k: 10 });
  const local: { url: string; title: string; snippet: string }[] = [];
  const context = passages
    .map((p) => {
      let n = local.findIndex((s) => s.url === p.url) + 1;
      if (!n) {
        local.push({ url: p.url, title: p.title, snippet: p.text });
        n = local.length;
      }
      return `[${n}] ${p.title} (${p.url})\n${p.text}`;
    })
    .join("\n\n");
  ctx.log(spec.agent, passages.length ? `Writing brief from ${passages.length} passages across ${local.length} sources` : "No web data found, reporting what is unknown");

  const result = await generateJSON({
    schema: spec.schema,
    signal: ctx.signal,
    system:
      `${spec.system}\nUse only the numbered sources below. Never invent facts, figures or quotes. ` +
      `When the sources do not cover something, leave that field empty or say it was not found. ` +
      `List the numbers of the sources you relied on in "sources".`,
    prompt: `Subject: ${subject}\nWhat to cover: ${spec.question}\n\nSources:\n${context || "(no sources were found)"}`,
  });

  // Translate this agent's source numbers into report-wide citation numbers.
  const cited = result.sources.filter((n) => Number.isInteger(n) && n >= 1 && n <= local.length);
  const use = cited.length ? cited : local.slice(0, 4).map((_, i) => i + 1);
  result.sources = [...new Set(use.map((n) => ctx.addSource(local[n - 1].url, local[n - 1].title, local[n - 1].snippet)))];
  return result;
}

export function companyResearcher(ctx: RunContext) {
  const { company, title } = ctx.state.job!;
  return runResearch(ctx, {
    agent: "company-researcher",
    topic: "Company background: what it does, size, funding, products and recent news",
    question: "company overview, industry, employee count, founding year, headquarters, funding or valuation, main products, recent news",
    fallbackQueries: [`${company} company overview`, `${company} funding employees headquarters`, `${company} news ${new Date().getFullYear()}`],
    schema: CompanySchema,
    system: `You are a company research analyst briefing a candidate who is applying for a ${title} role.`,
    useMcp: true,
  });
}

export function cultureResearcher(ctx: RunContext) {
  const { company, title } = ctx.state.job!;
  return runResearch(ctx, {
    agent: "culture-researcher",
    topic: "Work culture, employee reviews, work-life balance, layoffs, and the interview process",
    question: "employee reviews, culture, pros and cons, work-life balance, management, layoffs, interview process, interview questions and difficulty",
    fallbackQueries: [`${company} employee reviews culture glassdoor`, `${company} ${title} interview process questions`, `${company} work life balance layoffs`],
    schema: CultureSchema,
    system: `You are a workplace culture researcher. Give a balanced, honest picture for a candidate considering a ${title} role. Report criticism as plainly as praise.`,
  });
}

export async function compensationResearcher(ctx: RunContext) {
  const { company, title, location, seniority, statedCompensation } = ctx.state.job!;
  const result = await runResearch(ctx, {
    agent: "compensation-researcher",
    topic: `Pay for a ${seniority} ${title} at this company${location ? ` in ${location}` : ""}`,
    question: `salary range, base pay, bonus, equity, total compensation, benefits for ${seniority} ${title} ${location}. ${statedCompensation ? `The posting states: ${statedCompensation}` : ""}`,
    fallbackQueries: [`${company} ${title} salary ${location}`, `${company} ${title} total compensation levels.fyi`, `${title} ${seniority} salary ${location}`],
    schema: CompensationSchema,
    system:
      "You are a compensation analyst. Estimate total pay for this exact role, level and location from the sources. " +
      "Use the local currency for the job's location. If the posting states pay, treat that as the strongest evidence. " +
      "Set low, mid and high to 0 when the sources give no usable numbers, and mark confidence honestly.",
  });
  if (result.low > result.high && result.high > 0) [result.low, result.high] = [result.high, result.low];
  if (!result.mid && result.low && result.high) result.mid = Math.round((result.low + result.high) / 2);
  return result;
}
