import { getAnalysis, getEvents, subscribe } from "@/lib/analyses";
import type { RunEvent } from "@/lib/types";

/** Server-sent events: replay everything so far, then stream live agent activity. */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!getAnalysis(id)) return Response.json({ error: "Not found" }, { status: 404 });

  const encoder = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let lastId = 0;
      const send = (event: RunEvent) => {
        if (closed || event.id <= lastId) return;
        lastId = event.id;
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };
      const close = () => {
        if (closed) return;
        closed = true;
        cleanup();
        try {
          controller.close();
        } catch {
          // already closed by the client
        }
      };
      const finishIfOver = () => {
        const current = getAnalysis(id);
        if (!current || current.status !== "running") {
          controller.enqueue(encoder.encode(`event: end\ndata: ${JSON.stringify({ status: current?.status ?? "error" })}\n\n`));
          close();
        }
      };
      const buffered: RunEvent[] = [];
      let replaying = true;
      const unsubscribe = subscribe(id, (event) => {
        if (replaying) buffered.push(event);
        else {
          send(event);
          if (event.type === "done" || event.type === "error") setTimeout(finishIfOver, 50);
        }
      });
      const heartbeat = setInterval(() => {
        if (closed) return;
        controller.enqueue(encoder.encode(": ping\n\n"));
        finishIfOver();
      }, 15000);
      cleanup = () => {
        unsubscribe();
        clearInterval(heartbeat);
      };
      request.signal.addEventListener("abort", close);

      for (const event of getEvents(id)) send(event);
      replaying = false;
      for (const event of buffered) send(event);
      finishIfOver();
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
