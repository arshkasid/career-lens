import { ragStats } from "@/lib/rag";
import { getProfile } from "@/lib/resume";
import { getSettings } from "@/lib/settings";

export async function GET() {
  const settings = getSettings();
  const profile = getProfile();
  return Response.json({
    hasResume: !!profile.rawText,
    profileName: profile.structured?.name ?? null,
    provider: settings.provider,
    model: settings.providers[settings.provider].model,
    rag: ragStats(),
    projectDir: process.cwd(),
  });
}
