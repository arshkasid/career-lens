import { startAnalysis } from "@/lib/agents/orchestrator";
import { getAnalysis, listAnalyses } from "@/lib/analyses";
import { fail } from "@/lib/http";
import { getProfile } from "@/lib/resume";
import { getSettings } from "@/lib/settings";

export async function GET() {
  return Response.json(listAnalyses());
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { jobUrl?: string; jobText?: string; rerunOf?: string };
    let jobUrl = (body.jobUrl ?? "").trim();
    let jobText = (body.jobText ?? "").trim();
    if (body.rerunOf) {
      const previous = getAnalysis(body.rerunOf);
      if (!previous) throw new Error("The original analysis no longer exists.");
      jobUrl = previous.jobUrl ?? "";
      jobText = previous.jobText;
    }
    if (!jobUrl && !jobText) throw new Error("Paste a job posting or a link to one.");
    if (jobUrl && !/^https?:\/\//i.test(jobUrl)) throw new Error("The link must start with http:// or https://");
    if (!jobUrl && jobText.length < 120) throw new Error("That posting looks too short. Paste the full text.");
    if (!getProfile().rawText) throw new Error("Add your resume on the Profile page first.");
    const settings = getSettings();
    if (!settings.providers[settings.provider].model) throw new Error("No AI model is selected. Choose one in Settings.");
    const id = startAnalysis({ jobUrl: jobUrl || null, jobText });
    return Response.json({ id });
  } catch (err) {
    return fail(err);
  }
}
