import { fail } from "@/lib/http";
import { deleteProfile, extractResumeText, getProfile, saveResumeText, saveStructuredProfile } from "@/lib/resume";
import { ProfileSchema } from "@/lib/types";

export async function GET() {
  return Response.json(getProfile());
}

/** Upload a resume file, or send { text } to paste one. */
export async function POST(request: Request) {
  try {
    const type = request.headers.get("content-type") || "";
    if (type.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) throw new Error("No file was uploaded.");
      if (file.size > 10 * 1024 * 1024) throw new Error("That file is larger than 10 MB.");
      const text = await extractResumeText(new Uint8Array(await file.arrayBuffer()), file.name);
      return Response.json(await saveResumeText(text, file.name));
    }
    const body = (await request.json()) as { text?: string };
    const text = (body.text ?? "").trim();
    if (text.length < 80) throw new Error("That resume text is too short.");
    return Response.json(await saveResumeText(text, null));
  } catch (err) {
    return fail(err);
  }
}

/** Save edits to the structured profile. */
export async function PUT(request: Request) {
  try {
    const parsed = ProfileSchema.parse(await request.json());
    return Response.json(saveStructuredProfile(parsed));
  } catch (err) {
    return fail(err);
  }
}

export async function DELETE() {
  deleteProfile();
  return Response.json({ ok: true });
}
