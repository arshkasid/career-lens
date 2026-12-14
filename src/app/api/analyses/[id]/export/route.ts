import { getAnalysis } from "@/lib/analyses";
import { reportToMarkdown } from "@/lib/markdown";

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const analysis = getAnalysis(id);
  if (!analysis?.report) return Response.json({ error: "No report" }, { status: 404 });
  const name = `${analysis.title ?? "report"}-${analysis.company ?? "career-lens"}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return new Response(reportToMarkdown(analysis.report), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}.md"`,
    },
  });
}
