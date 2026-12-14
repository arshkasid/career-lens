import { addChat, getAnalysis, getChat } from "@/lib/analyses";
import { fail } from "@/lib/http";
import { streamChat, type ChatMessage } from "@/lib/llm";
import { reportToMarkdown } from "@/lib/markdown";
import { retrieve } from "@/lib/rag";

/** Answer a follow-up question, grounded in the report, the research and the resume. */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const analysis = getAnalysis(id);
  if (!analysis?.report) return Response.json({ error: "This analysis has no report yet." }, { status: 404 });
  let question = "";
  try {
    question = String(((await request.json()) as { message?: string }).message ?? "").trim();
    if (!question) throw new Error("Type a question first.");
  } catch (err) {
    return fail(err);
  }

  const report = analysis.report;
  const scopes = ["resume", `job:${id}`];
  if (report.job.company) scopes.push(`company:${report.job.company.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`);
  const passages = await retrieve({ scopes, query: question, k: 6, perDocument: 2 });
  const history = getChat(id).slice(-8);
  addChat(id, "user", question);

  const messages: ChatMessage[] = [
    {
      role: "system",
      content:
        "You are Career Lens, a career coach helping a candidate with one specific job application. " +
        "Answer from the report and the retrieved passages below. Be concrete and practical, and keep answers short unless asked for depth. " +
        "If the material does not cover the question, say so and then give your best general advice, clearly labelled as general. Use Markdown.\n\n" +
        `REPORT:\n${reportToMarkdown(report).slice(0, 9000)}\n\n` +
        `RETRIEVED PASSAGES:\n${passages.map((p) => `[${p.title}] ${p.text}`).join("\n\n").slice(0, 6000) || "(none)"}`,
    },
    ...history.map((m) => ({ role: m.role, content: m.content }) as ChatMessage),
    { role: "user", content: question },
  ];

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let answer = "";
      let buffer = "";
      let thinking = false;
      try {
        for await (const piece of streamChat(messages, { signal: request.signal })) {
          // Hide reasoning blocks that some local models stream before the answer.
          buffer += piece;
          for (;;) {
            if (thinking) {
              const end = buffer.indexOf("</think>");
              if (end < 0) {
                buffer = buffer.slice(-8);
                break;
              }
              buffer = buffer.slice(end + 8);
              thinking = false;
            } else {
              const start = buffer.indexOf("<think>");
              if (start < 0) {
                const safe = buffer.length - 7 > 0 ? buffer.slice(0, buffer.length - 7) : "";
                if (safe) {
                  answer += safe;
                  controller.enqueue(encoder.encode(safe));
                  buffer = buffer.slice(safe.length);
                }
                break;
              }
              const before = buffer.slice(0, start);
              if (before) {
                answer += before;
                controller.enqueue(encoder.encode(before));
              }
              buffer = buffer.slice(start + 7);
              thinking = true;
            }
          }
        }
        if (!thinking && buffer) {
          answer += buffer;
          controller.enqueue(encoder.encode(buffer));
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const note = `${answer ? "\n\n" : ""}*${message}*`;
        answer += note;
        try {
          controller.enqueue(encoder.encode(note));
        } catch {
          // client went away
        }
      } finally {
        if (answer.trim()) addChat(id, "assistant", answer.trim());
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache, no-transform" } });
}
