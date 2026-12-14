import { z } from "zod";
import { addEvent } from "../analyses";
import { generateJSON } from "../llm";
import { callExternalTool, listExternalTools } from "../mcp/client";
import type { Settings } from "../settings";
import type { StoredProfile } from "../resume";
import type {
  AgentId,
  CompanyBrief,
  CompensationBrief,
  CultureBrief,
  Fit,
  InterviewPrep,
  Job,
  ResumeTips,
  RunEvent,
  Source,
  StudyPath,
} from "../types";

export type RunState = {
  jobText: string;
  job?: Job;
  profile: StoredProfile;
  /** Resume lines that back up each requirement, found by retrieval. */
  evidence: Record<string, string>;
  /** Extra facts gathered through external MCP tools. */
  extraEvidence: string;
  company?: CompanyBrief | null;
  culture?: CultureBrief | null;
  compensation?: CompensationBrief | null;
  fit?: Fit;
  studyPath?: StudyPath | null;
  interview?: InterviewPrep | null;
  resumeTips?: ResumeTips | null;
};

export class RunContext {
  sources: Source[] = [];
  counters = { searches: 0, pagesRead: 0 };
  state: RunState;

  constructor(
    public analysisId: string,
    public settings: Settings,
    public signal: AbortSignal,
    state: RunState,
  ) {
    this.state = state;
  }

  emit(agent: AgentId, type: RunEvent["type"], message: string, data?: Record<string, unknown>) {
    addEvent(this.analysisId, agent, type, message, data);
  }

  log(agent: AgentId, message: string) {
    this.emit(agent, "log", message);
  }

  check() {
    this.signal.throwIfAborted();
  }

  /** Register a source once and return its report-wide citation number. */
  addSource(url: string, title: string, snippet: string): number {
    const existing = this.sources.find((s) => s.url === url);
    if (existing) return existing.id;
    const source: Source = { id: this.sources.length + 1, url, title: title || url, snippet: snippet.slice(0, 280) };
    this.sources.push(source);
    return source.id;
  }

  /** Research scope shared by every posting from the same company. */
  get companyScope(): string {
    const name = this.state.job?.company?.trim();
    if (!name) return `job:${this.analysisId}`;
    return `company:${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
  }
}

const ToolPlanSchema = z.object({
  calls: z
    .array(
      z.object({
        tool: z.string().describe("Exact tool id from the list, in the form server/tool"),
        arguments: z.record(z.string(), z.unknown()).catch({}).describe("Arguments matching the tool's input schema"),
      }),
    )
    .catch([])
    .describe("Up to 3 tool calls. Empty when no tool would help."),
});

/**
 * Let an agent use tools from the user's external MCP servers. The model picks
 * the calls as JSON, so this works with any provider, including small local
 * models without native tool calling.
 */
export async function callExternalTools(ctx: RunContext, agent: AgentId, goal: string): Promise<string> {
  let tools;
  try {
    tools = await listExternalTools();
  } catch {
    return "";
  }
  if (tools.length === 0) return "";
  ctx.log(agent, `${tools.length} external MCP tool${tools.length === 1 ? "" : "s"} available`);
  const catalog = tools
    .slice(0, 40)
    .map((t) => `- ${t.serverName}/${t.name}: ${t.description.slice(0, 240)}\n  input schema: ${JSON.stringify(t.inputSchema).slice(0, 500)}`)
    .join("\n");
  let plan;
  try {
    plan = await generateJSON({
      schema: ToolPlanSchema,
      signal: ctx.signal,
      temperature: 0,
      system:
        "You decide whether external tools can help with a goal. Only choose a tool when it clearly helps and you can fill its arguments from the information given. Otherwise return no calls.",
      prompt: `Goal: ${goal}\n\nAvailable tools:\n${catalog}`,
    });
  } catch {
    return "";
  }
  const outputs: string[] = [];
  for (const call of plan.calls.slice(0, 3)) {
    const tool = tools.find((t) => `${t.serverName}/${t.name}` === call.tool || t.name === call.tool);
    if (!tool) continue;
    ctx.check();
    try {
      ctx.log(agent, `Calling MCP tool ${tool.serverName}/${tool.name}`);
      const result = await callExternalTool(tool.serverId, tool.name, call.arguments);
      outputs.push(`Result of ${tool.serverName}/${tool.name}:\n${result.slice(0, 3000)}`);
    } catch (err) {
      ctx.log(agent, `MCP tool ${tool.name} failed: ${err instanceof Error ? err.message : err}`);
    }
  }
  return outputs.join("\n\n");
}
