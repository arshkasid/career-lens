import { fail } from "@/lib/http";
import { chat } from "@/lib/llm";
import { getSettings, mergeIncoming, type ProviderId } from "@/lib/settings";

/** Send a tiny prompt to check that the provider, key and model all work. */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { provider: ProviderId; settings?: ReturnType<typeof getSettings> };
    const settings = body.settings ? mergeIncoming(body.settings) : getSettings();
    const started = Date.now();
    const reply = await chat([{ role: "user", content: "Reply with the single word: ready" }], {
      provider: body.provider,
      config: settings.providers[body.provider],
      temperature: 0,
      signal: AbortSignal.timeout(90000),
    });
    return Response.json({ ok: true, reply: reply.slice(0, 80), ms: Date.now() - started });
  } catch (err) {
    return fail(err, 502);
  }
}
