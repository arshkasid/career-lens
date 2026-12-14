import { db, parseJSON } from "./db";
import { generateJSON } from "./llm";
import { indexDocument } from "./rag";
import { ProfileSchema, type Profile } from "./types";

export type StoredProfile = {
  fileName: string | null;
  rawText: string;
  structured: Profile | null;
  updatedAt: number | null;
};

export async function extractResumeText(data: Uint8Array, fileName: string): Promise<string> {
  const lower = fileName.toLowerCase();
  let text = "";
  if (lower.endsWith(".pdf")) {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(data));
    const result = await extractText(pdf, { mergePages: true });
    text = result.text;
  } else if (lower.endsWith(".docx")) {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ buffer: Buffer.from(data) });
    text = result.value;
  } else if (/\.(txt|md|markdown|text)$/.test(lower)) {
    text = Buffer.from(data).toString("utf8");
  } else {
    throw new Error("Unsupported file type. Upload a PDF, DOCX, TXT or Markdown file.");
  }
  text = text.replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (text.length < 80) {
    throw new Error("Almost no text could be read from that file. If it is a scanned PDF, export a text-based copy instead.");
  }
  return text;
}

export function getProfile(): StoredProfile {
  const row = db().prepare("SELECT file_name, raw_text, structured, updated_at FROM profile WHERE id=1").get() as
    | { file_name: string | null; raw_text: string; structured: string | null; updated_at: number }
    | undefined;
  if (!row) return { fileName: null, rawText: "", structured: null, updatedAt: null };
  return {
    fileName: row.file_name,
    rawText: row.raw_text,
    structured: parseJSON<Profile | null>(row.structured, null),
    updatedAt: row.updated_at,
  };
}

export async function saveResumeText(rawText: string, fileName: string | null): Promise<StoredProfile> {
  db()
    .prepare(
      `INSERT INTO profile(id, file_name, raw_text, structured, updated_at) VALUES(1, ?, ?, NULL, ?)
       ON CONFLICT(id) DO UPDATE SET file_name=excluded.file_name, raw_text=excluded.raw_text, structured=NULL, updated_at=excluded.updated_at`,
    )
    .run(fileName, rawText, Date.now());
  await indexResume();
  return getProfile();
}

export function saveStructuredProfile(profile: Profile): StoredProfile {
  db().prepare("UPDATE profile SET structured=?, updated_at=? WHERE id=1").run(JSON.stringify(profile), Date.now());
  return getProfile();
}

export function deleteProfile() {
  db().prepare("DELETE FROM profile WHERE id=1").run();
  db().prepare("DELETE FROM documents WHERE scope='resume'").run();
}

/** Put the resume into the vector store so agents and chat can cite exact lines. */
export async function indexResume(): Promise<void> {
  const profile = getProfile();
  if (!profile.rawText) return;
  await indexDocument({
    scope: "resume",
    url: "resume://current",
    title: "Your resume",
    text: profile.rawText,
    kind: "resume",
    force: true,
  });
}

export async function structureResume(signal?: AbortSignal): Promise<StoredProfile> {
  const profile = getProfile();
  if (!profile.rawText) throw new Error("Upload a resume first.");
  const structured = await generateJSON({
    schema: ProfileSchema,
    signal,
    temperature: 0.1,
    system:
      "You are a meticulous resume parser. Extract the candidate's profile from the resume text. " +
      "Copy facts exactly as written and never invent anything. List every concrete skill and tool you can find.",
    prompt: `Resume text:\n\n${profile.rawText.slice(0, 14000)}`,
  });
  structured.skills = [...new Set(structured.skills.map((s) => s.trim()).filter(Boolean))];
  return saveStructuredProfile(structured);
}

/** Compact text version of the profile for prompts. */
export function profileForPrompt(profile: StoredProfile, maxChars = 6000): string {
  const p = profile.structured;
  if (!p) return profile.rawText.slice(0, maxChars);
  const lines: string[] = [];
  if (p.name) lines.push(`Name: ${p.name}`);
  if (p.headline) lines.push(`Headline: ${p.headline}`);
  if (p.yearsExperience) lines.push(`Experience: about ${p.yearsExperience} years`);
  if (p.summary) lines.push(`Summary: ${p.summary}`);
  if (p.skills.length) lines.push(`Skills: ${p.skills.join(", ")}`);
  for (const e of p.experience) {
    lines.push(`\n${e.title} at ${e.company} (${e.period})`);
    for (const h of e.highlights.slice(0, 6)) lines.push(`- ${h}`);
  }
  if (p.projects.length) {
    lines.push("\nProjects:");
    for (const pr of p.projects) lines.push(`- ${pr.name}: ${pr.description} [${pr.tech.join(", ")}]`);
  }
  if (p.education.length) {
    lines.push("\nEducation:");
    for (const ed of p.education) lines.push(`- ${ed.degree}, ${ed.school} ${ed.year}`);
  }
  if (p.certifications.length) lines.push(`Certifications: ${p.certifications.join(", ")}`);
  return lines.join("\n").slice(0, maxChars);
}
