import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { getSettings, type McpServerConfig } from "../settings";

export type ExternalTool = {
  serverId: string;
  serverName: string;
  name: string;
  description: string;
  inputSchema: unknown;
};

type Connection = { client: Client; signature: string };
type Globals = { __clMcp?: Map<string, Connection> };
const g = globalThis as unknown as Globals;
const connections: Map<string, Connection> = (g.__clMcp ??= new Map<string, Connection>());

const signatureOf = (s: McpServerConfig) => JSON.stringify([s.transport, s.command, s.args, s.url]);

async function connect(server: McpServerConfig): Promise<Client> {
  const existing = connections.get(server.id);
  const signature = signatureOf(server);
  if (existing && existing.signature === signature) return existing.client;
  if (existing) await existing.client.close().catch(() => {});

  const client = new Client({ name: "career-lens", version: "1.0.0" });
  if (server.transport === "stdio") {
    if (!server.command) throw new Error("This server has no command configured.");
    await client.connect(
      new StdioClientTransport({ command: server.command, args: server.args ?? [], stderr: "ignore" }),
    );
  } else {
    if (!server.url) throw new Error("This server has no URL configured.");
    await client.connect(new StreamableHTTPClientTransport(new URL(server.url)));
  }
  client.onclose = () => {
    if (connections.get(server.id)?.client === client) connections.delete(server.id);
  };
  connections.set(server.id, { client, signature });
  return client;
}

function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${what} timed out after ${ms / 1000}s`)), ms)),
  ]);
}

export async function listServerTools(server: McpServerConfig): Promise<ExternalTool[]> {
  const client = await withTimeout(connect(server), 20000, "Connecting");
  const { tools } = await withTimeout(client.listTools(), 15000, "Listing tools");
  return tools.map((t) => ({
    serverId: server.id,
    serverName: server.name,
    name: t.name,
    description: t.description ?? "",
    inputSchema: t.inputSchema,
  }));
}

/** Tools from every enabled external MCP server. Servers that fail to connect are skipped. */
export async function listExternalTools(): Promise<ExternalTool[]> {
  const servers = getSettings().mcpServers.filter((s) => s.enabled);
  const results = await Promise.allSettled(servers.map(listServerTools));
  return results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
}

export async function callExternalTool(serverId: string, name: string, args: Record<string, unknown>): Promise<string> {
  const server = getSettings().mcpServers.find((s) => s.id === serverId && s.enabled);
  if (!server) throw new Error("That MCP server is not configured or is disabled.");
  const client = await withTimeout(connect(server), 20000, "Connecting");
  const result = await withTimeout(client.callTool({ name, arguments: args }), 60000, `Tool ${name}`);
  const content = Array.isArray(result.content) ? result.content : [];
  const text = content
    .map((c: { type: string; text?: string }) => (c.type === "text" ? (c.text ?? "") : `[${c.type} content]`))
    .join("\n");
  if (result.isError) throw new Error(text || "The tool reported an error.");
  return text;
}

export async function disconnectServer(serverId: string) {
  const existing = connections.get(serverId);
  connections.delete(serverId);
  if (existing) await existing.client.close().catch(() => {});
}
