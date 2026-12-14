import { getAnalysis, updateAnalysis } from "@/lib/analyses";

/** Save which study-path items the user has ticked off. */
export async function PUT(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!getAnalysis(id)) return Response.json({ error: "Not found" }, { status: 404 });
  const progress = (await request.json()) as Record<string, boolean>;
  updateAnalysis(id, { progress });
  return Response.json({ ok: true });
}
