import { fail } from "@/lib/http";
import { listModels } from "@/lib/llm";
import { getSettings, mergeIncoming, type ProviderId } from "@/lib/settings";

/** List the models a provider offers, using unsaved form values when given. */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { provider: ProviderId; settings?: ReturnType<typeof getSettings> };
    const settings = body.settings ? mergeIncoming(body.settings) : getSettings();
    const models = await listModels(body.provider, settings.providers[body.provider]);
    return Response.json({ models });
  } catch (err) {
    return fail(err, 502);
  }
}
