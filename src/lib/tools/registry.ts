import { z } from "zod";
import { getAnalysis, listAnalyses } from "../analyses";
import { reportToMarkdown } from "../markdown";
import { retrieve } from "../rag";
import { getProfile, profileForPrompt } from "../resume";
import { fetchPage } from "../search/fetch-page";
import { webSearch } from "../search";

export type ToolDefinition = {
  name: string;
  title: string;
  description: string;
  input: z.ZodRawShape;
  run: (args: Record<string, unknown>) => Promise<string>;
};

/**
 * Career Lens capabilities as tools. The app's agents use the same underlying
 * functions, and the MCP server in mcp/server.ts exposes this list to any MCP
 * client such as Claude Desktop.
 */
export const TOOLS: ToolDefinition[] = [
  {
    name: "google_search",
    title: "Web search",
    description: "Search the web through a local browser (Google, with DuckDuckGo as fallback). No API key needed. Returns titles, links and snippets.",
    input: { query: z.string().describe("Search query"), limit: z.number().int().min(1).max(10).optional().describe("Number of results, default 6") },
    run: async (args) => {
      const response = await webSearch(String(args.query), { limit: typeof args.limit === "number" ? args.limit : undefined });
      if (!response.results.length) return `No results. ${response.note ?? ""}`.trim();
      return response.results.map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}\n   ${r.snippet}`).join("\n");
    },
  },
  {
    name: "fetch_page",
    title: "Read a web page",
    description: "Fetch a web page and return its main content as plain text. Renders JavaScript-heavy pages in a local browser when needed.",
    input: { url: z.string().url().describe("Page URL") },
    run: async (args) => {
      const page = await fetchPage(String(args.url));
      return `# ${page.title}\n${page.url}\n\n${page.text}`;
    },
  },
  {
    name: "search_research",
    title: "Search stored research",
    description: "Semantic search over everything Career Lens has stored: company research pages, job postings and the user's resume.",
    input: {
      query: z.string().describe("What to look for"),
      company: z.string().optional().describe("Limit to research about this company"),
      analysis_id: z.string().optional().describe("Limit to one analysis, including its job posting"),
    },
    run: async (args) => {
      const scopes = ["resume"];
      if (typeof args.company === "string" && args.company) scopes.push(`company:${args.company.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`);
      if (typeof args.analysis_id === "string" && args.analysis_id) {
        scopes.push(`job:${args.analysis_id}`);
        const analysis = getAnalysis(args.analysis_id);
        if (analysis?.company) scopes.push(`company:${analysis.company.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`);
      }
      const hits = await retrieve({ scopes: [...new Set(scopes)], query: String(args.query), k: 6 });
      if (!hits.length) return "Nothing relevant is stored yet.";
      return hits.map((h) => `[${h.title}] (${h.url})\n${h.text}`).join("\n\n");
    },
  },
  {
    name: "get_resume",
    title: "Get the user's resume",
    description: "Return the user's resume profile as stored in Career Lens.",
    input: {},
    run: async () => {
      const profile = getProfile();
      if (!profile.rawText) return "No resume has been uploaded yet.";
      return profileForPrompt(profile, 12000);
    },
  },
  {
    name: "list_analyses",
    title: "List job analyses",
    description: "List past job analyses with their ids, titles, companies and fit scores.",
    input: {},
    run: async () => {
      const items = listAnalyses();
      if (!items.length) return "No analyses yet.";
      return items.map((a) => `${a.id} | ${a.status} | ${a.title ?? "Untitled"}${a.company ? ` at ${a.company}` : ""} | fit ${a.fitScore ?? "n/a"}`).join("\n");
    },
  },
  {
    name: "get_report",
    title: "Get a report",
    description: "Return the full report for one analysis as Markdown: fit, missing skills, company research, compensation, study path and interview prep.",
    input: { analysis_id: z.string().describe("Analysis id from list_analyses") },
    run: async (args) => {
      const analysis = getAnalysis(String(args.analysis_id));
      if (!analysis) return "No analysis with that id.";
      if (!analysis.report) return `This analysis has no report (status: ${analysis.status}${analysis.error ? `, ${analysis.error}` : ""}).`;
      return reportToMarkdown(analysis.report);
    },
  },
  {
    name: "analyze_job",
    title: "Analyse a job posting",
    description: "Run the full multi-agent analysis of a job posting against the user's resume and return the report. Takes a few minutes. Provide the posting text or a link.",
    input: {
      job_text: z.string().optional().describe("Full text of the job posting"),
      job_url: z.string().optional().describe("Link to the job posting"),
    },
    run: async (args) => {
      const jobText = typeof args.job_text === "string" ? args.job_text : "";
      const jobUrl = typeof args.job_url === "string" ? args.job_url : "";
      if (!jobText && !jobUrl) return "Provide job_text or job_url.";
      if (!getProfile().rawText) return "No resume has been uploaded yet. Add one on the Profile page of Career Lens first.";
      const { analyzeAndWait } = await import("../agents/orchestrator");
      const analysis = await analyzeAndWait({ jobText, jobUrl });
      if (!analysis?.report) return `The analysis failed: ${analysis?.error ?? "unknown error"}`;
      return `Analysis id: ${analysis.id}\n\n${reportToMarkdown(analysis.report)}`;
    },
  },
];
