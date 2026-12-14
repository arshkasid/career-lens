import { deleteAnalysis, getAnalysis, getChat } from "@/lib/analyses";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const analysis = getAnalysis(id);
  if (!analysis) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ ...analysis, chat: getChat(id) });
}

export async function DELETE(_request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  deleteAnalysis(id);
  return Response.json({ ok: true });
}
