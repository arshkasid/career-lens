import { fail } from "@/lib/http";
import { disconnectServer, listServerTools } from "@/lib/mcp/client";
import type { McpServerConfig } from "@/lib/settings";

export async function POST(request: Request) {
  const server = (await request.json()) as McpServerConfig;
  try {
    await disconnectServer(server.id);
    const tools = await listServerTools(server);
    return Response.json({ tools: tools.map((t) => ({ name: t.name, description: t.description })) });
  } catch (err) {
    await disconnectServer(server.id);
    return fail(err, 502);
  }
}
