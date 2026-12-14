"use client";

import { AnimatePresence, motion } from "motion/react";
import { Briefcase, FileText, GraduationCap, Plus, RefreshCw, Sparkles, Trash2, UploadCloud, Wrench, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Badge, Button, Card, Eyebrow, Field, Input, PageHeader, Skeleton, Spinner, Textarea, useToast } from "@/components/ui";
import { api, cn, timeAgo } from "@/lib/cn";
import type { Profile } from "@/lib/types";

type Stored = { fileName: string | null; rawText: string; structured: Profile | null; updatedAt: number | null };

export default function ProfilePage() {
  const toast = useToast();
  const [stored, setStored] = useState<Stored | null>(null);
  const [draft, setDraft] = useState<Profile | null>(null);
  const [dirty, setDirty] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [structuring, setStructuring] = useState(false);
  const [structureError, setStructureError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [showRaw, setShowRaw] = useState(false);
  const [newSkill, setNewSkill] = useState("");
  const [saving, setSaving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const apply = useCallback((s: Stored) => {
    setStored(s);
    setDraft(s.structured);
    setDirty(false);
  }, []);

  useEffect(() => {
    api<Stored>("/api/profile").then(apply).catch(() => setStored({ fileName: null, rawText: "", structured: null, updatedAt: null }));
  }, [apply]);

  const structure = useCallback(async () => {
    setStructuring(true);
    setStructureError("");
    try {
      apply(await api<Stored>("/api/profile/structure", { method: "POST" }));
      toast("Profile extracted from your resume.");
    } catch (err) {
      setStructureError(err instanceof Error ? err.message : "Extraction failed.");
    } finally {
      setStructuring(false);
    }
  }, [apply, toast]);

  async function upload(body: FormData | string) {
    setUploading(true);
    try {
      apply(await api<Stored>("/api/profile", { method: "POST", body }));
      setPasteOpen(false);
      setPasteText("");
      toast("Resume saved.");
      void structure();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Upload failed.", "bad");
    } finally {
      setUploading(false);
    }
  }

  function onFiles(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    void upload(form);
  }

  async function remove() {
    if (!confirm("Remove your resume and profile from Career Lens?")) return;
    await api("/api/profile", { method: "DELETE" });
    apply({ fileName: null, rawText: "", structured: null, updatedAt: null });
    toast("Resume removed.");
  }

  async function save() {
    if (!draft) return;
    setSaving(true);
    try {
      apply(await api<Stored>("/api/profile", { method: "PUT", body: JSON.stringify(draft) }));
      toast("Profile saved.");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not save.", "bad");
    } finally {
      setSaving(false);
    }
  }

  const edit = (patch: Partial<Profile>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d));
    setDirty(true);
  };
  const addSkill = () => {
    const skill = newSkill.trim();
    if (!skill || !draft) return;
    if (!draft.skills.some((s) => s.toLowerCase() === skill.toLowerCase())) edit({ skills: [...draft.skills, skill] });
    setNewSkill("");
  };

  if (!stored) {
    return (
      <div>
        <PageHeader eyebrow="Profile" title="Your resume" />
        <Skeleton className="h-72 rounded-3xl" />
      </div>
    );
  }

  const dropzone = (compact: boolean) => (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        onFiles(e.dataTransfer.files);
      }}
      onClick={() => fileInput.current?.click()}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && fileInput.current?.click()}
      role="button"
      tabIndex={0}
      aria-label="Upload resume"
      className={cn(
        "group flex cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed text-center transition-all duration-200",
        compact ? "px-6 py-8" : "px-6 py-20",
        dragging ? "scale-[1.01] border-accent bg-accent-soft" : "border-line bg-surface hover:border-accent/50",
      )}
    >
      <input ref={fileInput} type="file" accept=".pdf,.docx,.txt,.md" className="hidden" onChange={(e) => onFiles(e.target.files)} />
      <motion.div animate={dragging ? { y: -6 } : { y: 0 }} className={cn("grid place-items-center rounded-2xl bg-surface-2 text-muted transition-colors group-hover:bg-accent-soft group-hover:text-accent", compact ? "size-11" : "size-16")}>
        {uploading ? <Spinner className={compact ? "size-5" : "size-7"} /> : <UploadCloud className={compact ? "size-5" : "size-7"} />}
      </motion.div>
      <p className={cn("mt-4 font-display", compact ? "text-xl" : "text-3xl")}>{uploading ? "Reading your resume…" : compact ? "Replace resume" : "Drop your resume here"}</p>
      <p className="mt-1 text-sm text-muted">PDF, DOCX, TXT or Markdown, up to 10 MB. It never leaves your machine unless you pick a cloud model.</p>
    </div>
  );

  return (
    <div>
      <PageHeader
        eyebrow="Profile"
        title="Your resume"
        body="Upload it once. Every job you analyse is compared against this profile, so keep the skills list honest and complete."
        actions={
          stored.rawText ? (
            <Button variant="ghost" onClick={remove}>
              <Trash2 className="size-4" /> Remove
            </Button>
          ) : undefined
        }
      />

      {!stored.rawText ? (
        <div className="mx-auto max-w-2xl">
          {dropzone(false)}
          <div className="mt-4 text-center">
            <button onClick={() => setPasteOpen((v) => !v)} className="text-sm text-muted underline-offset-4 hover:text-ink hover:underline">
              or paste your resume as text
            </button>
          </div>
          <AnimatePresence>
            {pasteOpen && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                <Textarea value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder="Paste the full text of your resume…" className="mt-4 h-56" aria-label="Resume text" />
                <div className="mt-3 flex justify-end">
                  <Button variant="primary" loading={uploading} disabled={pasteText.trim().length < 80} onClick={() => upload(JSON.stringify({ text: pasteText }))}>
                    Save resume
                  </Button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
          <aside className="space-y-4">
            <Card className="p-5">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                  <FileText className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{stored.fileName ?? "Pasted resume"}</p>
                  <p className="text-xs text-muted">
                    {stored.rawText.length.toLocaleString()} characters{stored.updatedAt ? ` · updated ${timeAgo(stored.updatedAt)}` : ""}
                  </p>
                </div>
              </div>
              <button onClick={() => setShowRaw((v) => !v)} className="mt-4 text-[13px] text-muted underline-offset-4 hover:text-ink hover:underline">
                {showRaw ? "Hide extracted text" : "Show extracted text"}
              </button>
              <AnimatePresence>
                {showRaw && (
                  <motion.pre initial={{ height: 0, opacity: 0 }} animate={{ height: 260, opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="scroll-thin mt-3 overflow-auto rounded-xl bg-surface-2 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-muted">
                    {stored.rawText}
                  </motion.pre>
                )}
              </AnimatePresence>
            </Card>
            {dropzone(true)}
          </aside>

          <div className="space-y-4">
            {structuring ? (
              <Card className="p-6">
                <div className="flex items-center gap-3">
                  <span className="relative grid size-10 place-items-center">
                    <span className="absolute size-3 animate-pulse-ring rounded-full bg-accent" />
                    <Sparkles className="size-5 text-accent" />
                  </span>
                  <div>
                    <p className="font-medium">Extracting your profile…</p>
                    <p className="text-sm text-muted">The model is reading your resume. Local models can take a minute.</p>
                  </div>
                </div>
                <div className="mt-6 space-y-3">
                  <Skeleton className="h-10 w-2/3" />
                  <Skeleton className="h-20" />
                  <Skeleton className="h-32" />
                </div>
              </Card>
            ) : !draft ? (
              <Card className="p-6">
                <p className="font-display text-2xl">Your resume is saved</p>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">
                  {structureError
                    ? `The profile could not be extracted: ${structureError}`
                    : "Extract a structured profile so you can review the skills the agents will use."}{" "}
                  Analyses still work from the raw text.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button variant="primary" onClick={structure}>
                    <Sparkles className="size-4" /> Extract profile
                  </Button>
                  {structureError && (
                    <Link href="/settings">
                      <Button>Check model settings</Button>
                    </Link>
                  )}
                </div>
              </Card>
            ) : (
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
                <Card className="p-6">
                  <div className="mb-5 flex items-center justify-between gap-3">
                    <Eyebrow>About</Eyebrow>
                    <Button size="sm" variant="ghost" onClick={structure}>
                      <RefreshCw className="size-3.5" /> Re-extract
                    </Button>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-[1fr_1fr_120px]">
                    <Field label="Name">
                      <Input value={draft.name} onChange={(e) => edit({ name: e.target.value })} />
                    </Field>
                    <Field label="Headline">
                      <Input value={draft.headline} onChange={(e) => edit({ headline: e.target.value })} />
                    </Field>
                    <Field label="Years">
                      <Input type="number" min={0} max={60} value={draft.yearsExperience} onChange={(e) => edit({ yearsExperience: Number(e.target.value) })} />
                    </Field>
                  </div>
                  <Field label="Summary" className="mt-4">
                    <Textarea rows={3} value={draft.summary} onChange={(e) => edit({ summary: e.target.value })} />
                  </Field>
                </Card>

                <Card className="p-6">
                  <div className="mb-4 flex items-center gap-2">
                    <Wrench className="size-4 text-muted" />
                    <Eyebrow>Skills · {draft.skills.length}</Eyebrow>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <AnimatePresence mode="popLayout">
                      {draft.skills.map((skill) => (
                        <motion.span key={skill} layout initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.8, opacity: 0 }} className="group inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 py-1 pr-1.5 pl-3 text-[13px]">
                          {skill}
                          <button aria-label={`Remove ${skill}`} onClick={() => edit({ skills: draft.skills.filter((s) => s !== skill) })} className="grid size-5 place-items-center rounded-full text-muted hover:bg-bad-soft hover:text-bad">
                            <X className="size-3" />
                          </button>
                        </motion.span>
                      ))}
                    </AnimatePresence>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        addSkill();
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-dashed border-line pr-1 pl-3 focus-within:border-accent"
                    >
                      <input value={newSkill} onChange={(e) => setNewSkill(e.target.value)} placeholder="Add a skill" aria-label="Add a skill" className="w-28 bg-transparent py-1 text-[13px] outline-none placeholder:text-muted" />
                      <button type="submit" aria-label="Add skill" className="grid size-5 place-items-center rounded-full text-muted hover:bg-accent-soft hover:text-accent">
                        <Plus className="size-3.5" />
                      </button>
                    </form>
                  </div>
                </Card>

                {draft.experience.length > 0 && (
                  <Card className="p-6">
                    <div className="mb-4 flex items-center gap-2">
                      <Briefcase className="size-4 text-muted" />
                      <Eyebrow>Experience</Eyebrow>
                    </div>
                    <ol className="relative space-y-6 border-l border-line pl-6">
                      {draft.experience.map((job, i) => (
                        <li key={i} className="relative">
                          <span className="absolute top-1.5 -left-[29px] size-2.5 rounded-full border-2 border-accent bg-surface" />
                          <p className="font-medium">{job.title}</p>
                          <p className="text-sm text-muted">
                            {job.company}
                            {job.period ? ` · ${job.period}` : ""}
                          </p>
                          <ul className="mt-2 space-y-1 text-sm leading-relaxed text-ink/80">
                            {job.highlights.map((h, j) => (
                              <li key={j} className="flex gap-2">
                                <span className="mt-2 size-1 shrink-0 rounded-full bg-muted" />
                                {h}
                              </li>
                            ))}
                          </ul>
                        </li>
                      ))}
                    </ol>
                  </Card>
                )}

                {(draft.projects.length > 0 || draft.education.length > 0 || draft.certifications.length > 0) && (
                  <div className="grid gap-4 md:grid-cols-2">
                    {draft.projects.length > 0 && (
                      <Card className="p-6">
                        <Eyebrow className="mb-4">Projects</Eyebrow>
                        <div className="space-y-4">
                          {draft.projects.map((p, i) => (
                            <div key={i}>
                              <p className="text-sm font-medium">{p.name}</p>
                              <p className="mt-0.5 text-sm leading-relaxed text-muted">{p.description}</p>
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {p.tech.map((t) => (
                                  <Badge key={t}>{t}</Badge>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </Card>
                    )}
                    {(draft.education.length > 0 || draft.certifications.length > 0) && (
                      <Card className="p-6">
                        <div className="mb-4 flex items-center gap-2">
                          <GraduationCap className="size-4 text-muted" />
                          <Eyebrow>Education</Eyebrow>
                        </div>
                        <div className="space-y-3">
                          {draft.education.map((e, i) => (
                            <div key={i}>
                              <p className="text-sm font-medium">{e.degree}</p>
                              <p className="text-sm text-muted">
                                {e.school}
                                {e.year ? ` · ${e.year}` : ""}
                              </p>
                            </div>
                          ))}
                          {draft.certifications.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {draft.certifications.map((c) => (
                                <Badge key={c} tone="accent">
                                  {c}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </div>
                      </Card>
                    )}
                  </div>
                )}
              </motion.div>
            )}
          </div>
        </div>
      )}

      <AnimatePresence>
        {dirty && (
          <motion.div initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} className="fixed inset-x-0 bottom-20 z-30 flex justify-center px-4 md:bottom-6">
            <div className="flex items-center gap-3 rounded-full border border-line bg-surface py-2 pr-2 pl-5 shadow-2xl">
              <span className="text-sm text-muted">Unsaved changes</span>
              <Button size="sm" variant="ghost" onClick={() => stored && apply(stored)}>
                Discard
              </Button>
              <Button size="sm" variant="primary" loading={saving} onClick={save}>
                Save profile
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
