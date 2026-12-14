#!/usr/bin/env node
/**
 * Career Lens MCP server (stdio).
 *
 * Exposes the app's tools to any MCP client. It shares the same local database
 * as the web app, so reports created in either place show up in both.
 *
 *   npm run mcp
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { TOOLS } from "../src/lib/tools/registry";
import { closeBrowser } from "../src/lib/search/browser";

// stdout carries the protocol, so all logging must go to stderr.
console.log = (...args: unknown[]) => console.error(...args);
console.warn = (...args: unknown[]) => console.error(...args);

const server = new McpServer({ name: "career-lens", version: "1.0.0" });

for (const tool of TOOLS) {
  server.registerTool(
    tool.name,
    { title: tool.title, description: tool.description, inputSchema: tool.input },
    async (args: Record<string, unknown>) => {
      try {
        return { content: [{ type: "text" as const, text: await tool.run(args ?? {}) }] };
      } catch (err) {
        return { content: [{ type: "text" as const, text: err instanceof Error ? err.message : String(err) }], isError: true };
      }
    },
  );
}

const shutdown = async () => {
  await closeBrowser();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

server
  .connect(new StdioServerTransport())
  .then(() => console.error("Career Lens MCP server is running on stdio."))
  .catch((err) => {
    console.error("Career Lens MCP server failed to start:", err);
    process.exit(1);
  });
