"use client";

import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, ClipboardPaste, FileText, Link2, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AnalysisCard } from "@/components/analysis-card";
import { Button, Eyebrow, Input, Skeleton, Textarea, useToast } from "@/components/ui";
import { api, cn } from "@/lib/cn";
import { AGENTS, type AnalysisSummary } from "@/lib/types";

type Status = { hasResume: boolean; profileName: string | null; provider: string; model: string };

export default function HomePage() {
  const router = useRouter();
  const toast = useToast();
  const [mode, setMode] = useState<"text" | "link">("text");
  const [jobText, setJobText] = useState("");
  const [jobUrl, setJobUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [recent, setRecent] = useState<AnalysisSummary[] | null>(null);

  useEffect(() => {
    api<Status>("/api/status").then(setStatus).catch(() => {});
    api<AnalysisSummary[]>("/api/analyses").then(setRecent).catch(() => setRecent([]));
  }, []);

  const ready = status?.hasResume && status?.model;
  const canSubmit = mode === "text" ? jobText.trim().length >= 120 : /^https?:\/\/\S+\.\S+/.test(jobUrl.trim());

  async function submit() {
    if (!canSubmit || busy) return;
    setBusy(true);
    try {
      const { id } = await api<{ id: string }>("/api/analyses", {
        method: "POST",
        body: JSON.stringify(mode === "text" ? { jobText } : { jobUrl: jobUrl.trim() }),
      });
      router.push(`/analysis/${id}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not start the analysis.", "bad");
      setBusy(false);
    }
  }

  async function paste() {
    try {
      const clip = await navigator.clipboard.readText();
      if (/^https?:\/\/\S+$/.test(clip.trim())) {
        setMode("link");
        setJobUrl(clip.trim());
      } else {
        setMode("text");
        setJobText(clip);
      }
    } catch {
      toast("Clipboard access was blocked. Paste with Ctrl+V instead.", "bad");
    }
  }

  return (
    <div>
      <section className="mx-auto max-w-3xl pt-6 text-center sm:pt-12">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
          <Eyebrow className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5">
            <span className="size-1.5 rounded-full bg-accent" /> {AGENTS.length} agents · live web research · your resume
          </Eyebrow>
          <h1 className="mt-6 font-display text-[44px] leading-[1.02] tracking-tight sm:text-7xl">
            See the job <em className="text-accent">clearly</em>
            <br className="hidden sm:block" /> before you apply.
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-[16px] leading-relaxed text-muted">
            Paste any job posting. Career Lens researches the company, pay and culture, compares it all with your resume, and
            tells you what is missing and how to close the gap.
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.12 }}
          className="mt-10 rounded-[28px] border border-line bg-surface p-2 text-left shadow-[0_30px_80px_-40px_rgb(0_0_0/0.35)] transition-shadow focus-within:border-accent/40 focus-within:shadow-[0_30px_80px_-40px_var(--accent)]"
        >
          <div className="flex items-center justify-between gap-2 px-2 pt-1.5 pb-2">
            <div className="relative flex rounded-full bg-surface-2 p-1" role="tablist" aria-label="Input type">
              {(
                [
                  ["text", "Paste text", FileText],
                  ["link", "Link", Link2],
                ] as const
              ).map(([value, label, Icon]) => (
                <button
                  key={value}
                  role="tab"
                  aria-selected={mode === value}
                  onClick={() => setMode(value)}
                  className={cn("relative flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors", mode === value ? "text-ink" : "text-muted hover:text-ink")}
                >
                  {mode === value && <motion.span layoutId="mode-pill" className="absolute inset-0 rounded-full bg-surface shadow-sm ring-1 ring-line" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                  <Icon className="relative size-3.5" />
                  <span className="relative">{label}</span>
                </button>
              ))}
            </div>
            <Button variant="ghost" size="sm" onClick={paste}>
              <ClipboardPaste className="size-3.5" /> Paste from clipboard
            </Button>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {mode === "text" ? (
              <motion.div key="text" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}>
                <Textarea
                  value={jobText}
                  onChange={(e) => setJobText(e.target.value)}
                  onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === "Enter" && submit()}
                  placeholder="Paste the full job posting here: title, company, responsibilities, requirements…"
                  aria-label="Job posting text"
                  className="h-52 resize-none rounded-[20px] border-transparent bg-transparent text-[15px] hover:border-transparent focus:border-transparent focus:ring-0"
                />
              </motion.div>
            ) : (
              <motion.div key="link" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }} className="px-2 py-6">
                <Input
                  autoFocus
                  type="url"
                  inputMode="url"
                  value={jobUrl}
                  onChange={(e) => setJobUrl(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && submit()}
                  placeholder="https://company.com/careers/senior-engineer"
                  aria-label="Job posting link"
                  className="h-12 text-[15px]"
                />
                <p className="mt-2.5 px-1 text-xs leading-relaxed text-muted">
                  Company career pages work best. LinkedIn and some job boards block automated readers. If a link fails, paste the text instead.
                </p>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="flex items-center justify-between gap-3 border-t border-line px-3 pt-2.5 pb-1.5">
            <p className="truncate font-mono text-[11px] text-muted">
              {status ? (status.model ? `${status.provider} · ${status.model}` : "no model selected") : " "}
            </p>
            <Button variant="primary" onClick={submit} loading={busy} disabled={!canSubmit || !ready}>
              {!busy && <Sparkles className="size-4" />} Analyse this job
            </Button>
          </div>
        </motion.div>

        {status && !ready && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mx-auto mt-5 flex max-w-xl flex-col gap-2 text-left">
            {[
              { done: status.hasResume, label: "Add your resume", body: "Everything is compared against it.", href: "/profile" },
              { done: !!status.model, label: "Choose an AI model", body: "Ollama runs locally and needs no key.", href: "/settings" },
            ].map((step) => (
              <Link
                key={step.label}
                href={step.href}
                className={cn("flex items-center gap-3 rounded-2xl border bg-surface px-4 py-3 transition-colors", step.done ? "border-line opacity-60" : "border-accent/40 hover:border-accent")}
              >
                <span className={cn("grid size-6 place-items-center rounded-full", step.done ? "bg-good-soft text-good" : "border border-accent text-accent")}>
                  {step.done ? <Check className="size-3.5" /> : <ArrowRight className="size-3.5" />}
                </span>
                <span className="text-sm font-medium">{step.label}</span>
                <span className="hidden text-sm text-muted sm:inline">{step.body}</span>
              </Link>
            ))}
          </motion.div>
        )}
      </section>

      <section className="mt-20">
        <div className="mb-4 flex items-end justify-between">
          <div>
            <Eyebrow>Recent</Eyebrow>
            <h2 className="mt-1.5 font-display text-3xl">Your analyses</h2>
          </div>
          {recent && recent.length > 6 && (
            <Link href="/history" className="text-sm text-muted hover:text-ink">
              View all {recent.length} →
            </Link>
          )}
        </div>
        {recent === null ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-[90px] rounded-2xl" />
            ))}
          </div>
        ) : recent.length === 0 ? (
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ["01", "Research", "Agents search the web for the company, its culture, pay and interview process."],
              ["02", "Compare", "Every requirement is checked against your resume, with the evidence shown."],
              ["03", "Prepare", "You get a week-by-week study path, likely interview questions and resume edits."],
            ].map(([n, title, body]) => (
              <div key={n} className="rounded-2xl border border-dashed border-line p-5">
                <span className="font-mono text-xs text-accent">{n}</span>
                <h3 className="mt-2 font-display text-2xl">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{body}</p>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {recent.slice(0, 6).map((a, i) => (
              <motion.div key={a.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
                <AnalysisCard analysis={a} />
              </motion.div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
