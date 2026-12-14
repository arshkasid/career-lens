"use client";

import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Building2,
  Check,
  ChevronDown,
  CircleDashed,
  Copy,
  Download,
  ExternalLink,
  Hammer,
  Lightbulb,
  MapPin,
  Minus,
  Printer,
  RotateCcw,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { api, cn, duration, hostOf } from "@/lib/cn";
import { formatMoney } from "@/lib/markdown";
import type { Report, Skill, Source } from "@/lib/types";
import { FitRing, fitTone } from "./fit-ring";
import { Badge, Button, Card, Eyebrow, useToast } from "./ui";

const TABS = [
  ["overview", "Overview"],
  ["skills", "Skills"],
  ["company", "Company"],
  ["pay", "Compensation"],
  ["study", "Study path"],
  ["interview", "Interview"],
  ["resume", "Resume"],
  ["sources", "Sources"],
] as const;
type TabId = (typeof TABS)[number][0];

// ---------------------------------------------------------------- helpers

function Cites({ ids, sources }: { ids: number[]; sources: Source[] }) {
  if (!ids?.length) return null;
  return (
    <span className="ml-1.5 inline-flex flex-wrap gap-1 align-middle">
      {ids.map((id) => {
        const source = sources.find((s) => s.id === id);
        if (!source) return null;
        return (
          <a
            key={id}
            href={source.url}
            target="_blank"
            rel="noreferrer"
            title={`${source.title} · ${hostOf(source.url)}`}
            className="grid h-[18px] min-w-[18px] place-items-center rounded-md bg-surface-2 px-1 font-mono text-[10px] font-medium text-muted no-underline transition-colors hover:bg-accent hover:text-on-accent"
          >
            {id}
          </a>
        );
      })}
    </span>
  );
}

function SectionTitle({ eyebrow, title, cites }: { eyebrow: string; title: string; cites?: React.ReactNode }) {
  return (
    <div className="mb-5">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="mt-1.5 font-display text-3xl leading-tight">
        {title}
        {cites}
      </h2>
    </div>
  );
}

function BulletList({ items, icon, tone = "muted" }: { items: string[]; icon?: React.ReactNode; tone?: "muted" | "good" | "bad" | "warn" | "accent" }) {
  if (!items.length) return null;
  const color = { muted: "text-muted", good: "text-good", bad: "text-bad", warn: "text-warn", accent: "text-accent" }[tone];
  return (
    <ul className="space-y-2.5">
      {items.map((item, i) => (
        <li key={i} className="flex gap-2.5 text-[14.5px] leading-relaxed">
          <span className={cn("mt-1 shrink-0", color)}>{icon ?? <span className="mt-1.5 block size-1.5 rounded-full bg-current" />}</span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function Missing({ what, reason }: { what: string; reason?: string }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-line px-6 py-12 text-center">
      <CircleDashed className="size-8 text-muted" />
      <p className="mt-3 font-display text-2xl">{what} is not available</p>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted">{reason || "The agent responsible for this section did not finish."} Run the analysis again to retry.</p>
    </div>
  );
}

const STATUS = {
  matched: { label: "Matched", tone: "good", icon: Check },
  partial: { label: "Partial", tone: "warn", icon: Minus },
  missing: { label: "Missing", tone: "bad", icon: X },
} as const;

// ----------------------------------------------------------------- skills

function SkillRow({ skill }: { skill: Skill }) {
  const [open, setOpen] = useState(false);
  const meta = STATUS[skill.status];
  const detail = skill.evidence || skill.note;
  return (
    <li className="border-b border-line last:border-0">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center gap-3 px-1 py-3 text-left transition-colors hover:bg-surface-2/50">
        <span className={cn("grid size-6 shrink-0 place-items-center rounded-full", `bg-${meta.tone}-soft text-${meta.tone}`)}>
          <meta.icon className="size-3.5" strokeWidth={2.75} />
        </span>
        <span className="min-w-0 flex-1 text-[14.5px] font-medium">{skill.name}</span>
        {skill.importance === "critical" && <Badge tone="accent">critical</Badge>}
        {skill.importance === "nice" && <Badge>nice to have</Badge>}
        {detail && <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform", open && "rotate-180")} />}
      </button>
      <AnimatePresence initial={false}>
        {open && detail && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="space-y-2 pr-2 pb-4 pl-10 text-sm leading-relaxed text-muted">
              {skill.note && <p className="text-ink/80">{skill.note}</p>}
              {skill.evidence && (
                <p className="border-l-2 border-good/50 pl-3 italic">
                  From your resume: {skill.evidence}
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

function SkillBar({ skills }: { skills: Skill[] }) {
  const counts = { matched: 0, partial: 0, missing: 0 };
  for (const s of skills) counts[s.status]++;
  const total = skills.length || 1;
  return (
    <div>
      <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
        {(["matched", "partial", "missing"] as const).map((k, i) =>
          counts[k] ? (
            <motion.div key={k} initial={{ width: 0 }} animate={{ width: `${(counts[k] / total) * 100}%` }} transition={{ duration: 0.7, delay: 0.1 * i, ease: [0.2, 0.7, 0.2, 1] }} className={cn("h-full rounded-full", k === "matched" ? "bg-good" : k === "partial" ? "bg-warn" : "bg-bad")} />
          ) : null,
        )}
      </div>
      <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-muted">
        {(["matched", "partial", "missing"] as const).map((k) => (
          <span key={k} className="flex items-center gap-1.5">
            <span className={cn("size-2 rounded-full", k === "matched" ? "bg-good" : k === "partial" ? "bg-warn" : "bg-bad")} />
            <span className="font-mono text-ink">{counts[k]}</span> {STATUS[k].label.toLowerCase()}
          </span>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------ pay range bar

function PayRange({ low, mid, high, currency, period }: { low: number; mid: number; high: number; currency: string; period: string }) {
  const lo = low || mid || high;
  const hi = high || mid || low;
  const span = hi - lo || 1;
  const midPct = Math.min(96, Math.max(4, ((mid - lo) / span) * 100));
  return (
    <div className="pt-12 pb-2">
      <div className="relative h-3 rounded-full bg-gradient-to-r from-accent/25 via-accent to-accent/25">
        {mid > 0 && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} className="absolute -top-11 -translate-x-1/2 text-center" style={{ left: `${hi === lo ? 50 : midPct}%` }}>
            <span className="block font-display text-3xl leading-none whitespace-nowrap">{formatMoney(mid, currency)}</span>
            <span className="mx-auto mt-1.5 block h-6 w-px bg-ink" />
          </motion.div>
        )}
      </div>
      <div className="mt-3 flex justify-between font-mono text-[13px] text-muted">
        <span>{formatMoney(lo, currency)}</span>
        <span className="text-[11px] tracking-widest uppercase">per {period}</span>
        <span>{formatMoney(hi, currency)}</span>
      </div>
    </div>
  );
}

// ----------------------------------------------------------------- report

export function ReportView({
  id,
  report,
  jobUrl,
  createdAt,
  initialProgress,
  onRerun,
}: {
  id: string;
  report: Report;
  jobUrl: string | null;
  createdAt: number;
  initialProgress: Record<string, boolean>;
  onRerun: () => void;
}) {
  const toast = useToast();
  const [tab, setTab] = useState<TabId>("overview");
  const [filter, setFilter] = useState<"all" | Skill["status"]>("all");
  const [progress, setProgress] = useState(initialProgress);
  const [openQuestion, setOpenQuestion] = useState<number | null>(0);
  const { job, company, culture, compensation, fit, studyPath, interview, resumeTips, critic, sources, problems } = report;

  const gaps = fit.skills.filter((s) => s.status !== "matched");
  const shownSkills = fit.skills.filter((s) => filter === "all" || s.status === filter);
  const goalKeys = useMemo(() => (studyPath?.weeks ?? []).flatMap((w) => w.goals.map((_, i) => `w${w.week}-g${i}`)), [studyPath]);
  const doneGoals = goalKeys.filter((k) => progress[k]).length;
  const hasPay = !!compensation && (compensation.low > 0 || compensation.mid > 0 || compensation.high > 0);

  function toggleGoal(key: string) {
    const next = { ...progress, [key]: !progress[key] };
    setProgress(next);
    api(`/api/analyses/${id}/progress`, { method: "PUT", body: JSON.stringify(next) }).catch(() => toast("Could not save your progress.", "bad"));
  }

  const copy = (text: string, what: string) => navigator.clipboard.writeText(text).then(() => toast(`${what} copied.`));

  const section = (name: TabId) => cn(tab === name ? "block" : "hidden");

  return (
    <div>
      {/* Header */}
      <motion.header initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-8 md:flex-row md:items-center">
        <FitRing score={fit.score} size={148} stroke={11} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={fitTone(fit.score)}>{fit.verdict || "Fit assessed"}</Badge>
            {critic && (
              <Badge>
                <ShieldCheck className="size-3" /> {critic.confidence} confidence
              </Badge>
            )}
          </div>
          <h1 className="mt-3 font-display text-4xl leading-[1.04] sm:text-[56px]">{job.title}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[15px] text-muted">
            {job.company && (
              <span className="flex items-center gap-1.5 font-medium text-ink">
                <Building2 className="size-4 text-muted" /> {job.company}
              </span>
            )}
            {job.location && (
              <span className="flex items-center gap-1.5">
                <MapPin className="size-4" /> {job.location}
              </span>
            )}
            {job.workMode !== "unknown" && <span className="capitalize">{job.workMode}</span>}
            {job.seniority && <span>{job.seniority}</span>}
            {job.employmentType && <span>{job.employmentType}</span>}
          </div>
        </div>
        <div className="no-print flex flex-wrap gap-2 md:flex-col md:items-stretch">
          <a href={`/api/analyses/${id}/export`}>
            <Button size="sm" className="w-full">
              <Download className="size-3.5" /> Markdown
            </Button>
          </a>
          <Button size="sm" onClick={() => window.print()}>
            <Printer className="size-3.5" /> Print / PDF
          </Button>
          <Button size="sm" variant="ghost" onClick={onRerun}>
            <RotateCcw className="size-3.5" /> Run again
          </Button>
        </div>
      </motion.header>

      {/* Tabs */}
      <div className="no-print sticky top-16 z-30 -mx-4 mt-10 border-b border-line bg-bg/85 px-4 backdrop-blur-xl sm:-mx-6 sm:px-6">
        <div className="scroll-thin -mb-px flex gap-1 overflow-x-auto" role="tablist" aria-label="Report sections">
          {TABS.map(([value, label]) => (
            <button
              key={value}
              role="tab"
              aria-selected={tab === value}
              onClick={() => {
                setTab(value);
                window.scrollTo({ top: Math.min(window.scrollY, 280), behavior: "smooth" });
              }}
              className={cn("relative shrink-0 px-3.5 py-3.5 text-sm font-medium transition-colors", tab === value ? "text-ink" : "text-muted hover:text-ink")}
            >
              {label}
              {value === "skills" && gaps.length > 0 && <span className="ml-1.5 rounded-full bg-bad-soft px-1.5 py-0.5 font-mono text-[10px] text-bad">{gaps.length}</span>}
              {value === "study" && goalKeys.length > 0 && <span className="ml-1.5 font-mono text-[10px] text-muted">{doneGoals}/{goalKeys.length}</span>}
              {tab === value && <motion.span layoutId="report-tab" className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-accent" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
            </button>
          ))}
        </div>
      </div>

      <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }} className="print-all pt-8">
        {/* ------------------------------------------------ Overview */}
        <section className={section("overview")}>
          <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
            <div className="space-y-6">
              <Card className="p-6 sm:p-7">
                <Eyebrow>The verdict</Eyebrow>
                <p className="mt-3 font-display text-[26px] leading-snug sm:text-[30px]">{fit.summary}</p>
              </Card>
              <div className="grid gap-6 md:grid-cols-2">
                <Card className="p-6">
                  <Eyebrow className="mb-4 flex items-center gap-2 text-good">
                    <ThumbsUp className="size-3.5" /> Your strengths
                  </Eyebrow>
                  <BulletList items={fit.strengths} tone="good" icon={<Check className="size-4" strokeWidth={2.5} />} />
                </Card>
                <Card className="p-6">
                  <Eyebrow className="mb-4 flex items-center gap-2 text-warn">
                    <AlertTriangle className="size-3.5" /> What may hold you back
                  </Eyebrow>
                  <BulletList items={fit.risks.length ? fit.risks : gaps.slice(0, 5).map((g) => `${g.name}: ${g.note}`)} tone="warn" icon={<Minus className="size-4" strokeWidth={2.5} />} />
                </Card>
              </div>
              <Card className="p-6">
                <Eyebrow>The role</Eyebrow>
                <p className="mt-3 text-[15px] leading-relaxed">{job.summary}</p>
                {job.responsibilities.length > 0 && (
                  <div className="mt-5">
                    <BulletList items={job.responsibilities} />
                  </div>
                )}
                {jobUrl && (
                  <a href={jobUrl} target="_blank" rel="noreferrer" className="mt-5 inline-flex items-center gap-1.5 text-sm text-accent hover:underline">
                    Open the original posting <ArrowUpRight className="size-3.5" />
                  </a>
                )}
              </Card>
            </div>

            <aside className="space-y-4">
              <Card className="p-5">
                <Eyebrow className="mb-3">Skill coverage</Eyebrow>
                <SkillBar skills={fit.skills} />
                <button onClick={() => setTab("skills")} className="no-print mt-4 text-sm text-accent hover:underline">
                  See all {fit.skills.length} skills →
                </button>
              </Card>
              <div className="grid grid-cols-2 gap-4">
                <button onClick={() => setTab("pay")} className="rounded-2xl border border-line bg-surface p-4 text-left shadow-card transition-colors hover:border-muted/40">
                  <Eyebrow>Typical pay</Eyebrow>
                  <p className="mt-2 font-display text-[26px] leading-none">{hasPay ? formatMoney(compensation!.mid || compensation!.high || compensation!.low, compensation!.currency) : "n/a"}</p>
                  <p className="mt-1 text-xs text-muted">{hasPay ? `per ${compensation!.period}` : "no data found"}</p>
                </button>
                <button onClick={() => setTab("study")} className="rounded-2xl border border-line bg-surface p-4 text-left shadow-card transition-colors hover:border-muted/40">
                  <Eyebrow>Study path</Eyebrow>
                  <p className="mt-2 font-display text-[26px] leading-none">{studyPath?.totalWeeks ? `${studyPath.totalWeeks} wk` : "n/a"}</p>
                  <p className="mt-1 text-xs text-muted">{studyPath?.totalWeeks ? `~${studyPath.hoursPerWeek} h per week` : "nothing to study"}</p>
                </button>
              </div>
              {culture && culture.redFlags.length > 0 && (
                <Card className="border-bad/30 bg-bad-soft/40 p-5">
                  <Eyebrow className="mb-3 flex items-center gap-2 text-bad">
                    <AlertTriangle className="size-3.5" /> Red flags
                  </Eyebrow>
                  <BulletList items={culture.redFlags} tone="bad" />
                </Card>
              )}
              {critic && critic.notes.length > 0 && (
                <Card className="p-5">
                  <Eyebrow className="mb-3 flex items-center gap-2">
                    <ShieldCheck className="size-3.5" /> Reviewer notes
                  </Eyebrow>
                  <BulletList items={critic.notes} />
                </Card>
              )}
              <p className="px-1 font-mono text-[11px] leading-relaxed text-muted">
                {report.meta.provider}/{report.meta.model} · {duration(report.meta.durationMs)} · {report.meta.searches} searches · {report.meta.pagesRead} pages read · {new Date(createdAt).toLocaleDateString()}
              </p>
            </aside>
          </div>
        </section>

        {/* -------------------------------------------------- Skills */}
        <section className={section("skills")}>
          <SectionTitle eyebrow="Skills" title={gaps.length ? `${gaps.length} gap${gaps.length === 1 ? "" : "s"} to close` : "You cover every listed skill"} />
          <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
            <Card className="p-5 sm:p-6">
              <div className="no-print mb-3 flex flex-wrap gap-1.5">
                {(["all", "missing", "partial", "matched"] as const).map((f) => (
                  <button key={f} onClick={() => setFilter(f)} className={cn("rounded-full border px-3 py-1 text-[13px] font-medium capitalize transition-colors", filter === f ? "border-ink bg-ink text-bg" : "border-line text-muted hover:text-ink")}>
                    {f} <span className="font-mono text-[11px] opacity-70">{f === "all" ? fit.skills.length : fit.skills.filter((s) => s.status === f).length}</span>
                  </button>
                ))}
              </div>
              {shownSkills.length ? (
                <ul>
                  {shownSkills.map((s, i) => (
                    <SkillRow key={`${s.name}-${i}`} skill={s} />
                  ))}
                </ul>
              ) : (
                <p className="py-10 text-center text-sm text-muted">No skills in this group.</p>
              )}
            </Card>
            <aside className="space-y-4">
              <Card className="p-5">
                <Eyebrow className="mb-3">Coverage</Eyebrow>
                <SkillBar skills={fit.skills} />
              </Card>
              {job.keywords.length > 0 && (
                <Card className="p-5">
                  <Eyebrow className="mb-3">Posting keywords</Eyebrow>
                  <div className="flex flex-wrap gap-1.5">
                    {job.keywords.map((k) => (
                      <Badge key={k}>{k}</Badge>
                    ))}
                  </div>
                </Card>
              )}
            </aside>
          </div>
        </section>

        {/* ------------------------------------------------- Company */}
        <section className={section("company")}>
          {!company && !culture ? (
            <Missing what="Company research" reason={problems.company || problems.culture} />
          ) : (
            <div className="space-y-6">
              {company && (
                <div>
                  <SectionTitle eyebrow="Company" title={job.company || "The company"} cites={<Cites ids={company.sources} sources={sources} />} />
                  <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
                    <Card className="p-6">
                      <p className="text-[15px] leading-relaxed">{company.overview || "No overview could be found for this company."}</p>
                      {company.products.length > 0 && (
                        <div className="mt-6">
                          <Eyebrow className="mb-3">Products</Eyebrow>
                          <BulletList items={company.products} />
                        </div>
                      )}
                      {company.recentNews.length > 0 && (
                        <div className="mt-6">
                          <Eyebrow className="mb-3">Recent news</Eyebrow>
                          <ul className="space-y-3">
                            {company.recentNews.map((n, i) => (
                              <li key={i} className="border-l-2 border-accent/50 pl-3.5">
                                <p className="text-[14.5px] font-medium">{n.headline}</p>
                                {n.detail && <p className="mt-0.5 text-sm leading-relaxed text-muted">{n.detail}</p>}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </Card>
                    <Card className="h-fit divide-y divide-line px-5 py-2">
                      {(
                        [
                          ["Industry", company.industry],
                          ["Size", company.size],
                          ["Founded", company.founded],
                          ["Headquarters", company.headquarters],
                          ["Funding", company.funding],
                        ] as const
                      )
                        .filter(([, v]) => v)
                        .map(([k, v]) => (
                          <div key={k} className="py-3">
                            <Eyebrow>{k}</Eyebrow>
                            <p className="mt-1 text-[14.5px]">{v}</p>
                          </div>
                        ))}
                    </Card>
                  </div>
                </div>
              )}
              {culture ? (
                <div className="pt-4">
                  <SectionTitle eyebrow="Culture" title="What it is like to work there" cites={<Cites ids={culture.sources} sources={sources} />} />
                  <Card className="p-6">
                    <p className="text-[15px] leading-relaxed">{culture.summary || "No employee feedback could be found."}</p>
                    {culture.workLifeBalance && (
                      <p className="mt-4 rounded-xl bg-surface-2 px-4 py-3 text-sm leading-relaxed">
                        <span className="font-medium">Work-life balance: </span>
                        {culture.workLifeBalance}
                      </p>
                    )}
                  </Card>
                  <div className="mt-6 grid gap-6 md:grid-cols-2">
                    <Card className="p-6">
                      <Eyebrow className="mb-4 flex items-center gap-2 text-good">
                        <ThumbsUp className="size-3.5" /> People like
                      </Eyebrow>
                      {culture.positives.length ? <BulletList items={culture.positives} tone="good" /> : <p className="text-sm text-muted">Nothing found.</p>}
                    </Card>
                    <Card className="p-6">
                      <Eyebrow className="mb-4 flex items-center gap-2 text-bad">
                        <ThumbsDown className="size-3.5" /> People criticise
                      </Eyebrow>
                      {culture.concerns.length ? <BulletList items={culture.concerns} tone="bad" /> : <p className="text-sm text-muted">Nothing found.</p>}
                    </Card>
                  </div>
                  {culture.redFlags.length > 0 && (
                    <Card className="mt-6 border-bad/30 bg-bad-soft/40 p-6">
                      <Eyebrow className="mb-4 flex items-center gap-2 text-bad">
                        <AlertTriangle className="size-3.5" /> Red flags
                      </Eyebrow>
                      <BulletList items={culture.redFlags} tone="bad" />
                    </Card>
                  )}
                </div>
              ) : (
                <Missing what="Culture research" reason={problems.culture} />
              )}
            </div>
          )}
        </section>

        {/* -------------------------------------------- Compensation */}
        <section className={section("pay")}>
          {!compensation ? (
            <Missing what="Compensation research" reason={problems.compensation} />
          ) : (
            <>
              <SectionTitle eyebrow="Compensation" title={hasPay ? "What this role is likely to pay" : "No reliable pay data was found"} cites={<Cites ids={compensation.sources} sources={sources} />} />
              <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
                <Card className="self-start p-6 sm:p-8">
                  {hasPay ? (
                    <PayRange low={compensation.low} mid={compensation.mid} high={compensation.high} currency={compensation.currency} period={compensation.period} />
                  ) : (
                    <p className="text-[15px] leading-relaxed text-muted">The sources did not contain usable numbers for this role and location. Ask the recruiter for the range early, and check a salary site for the title and city.</p>
                  )}
                  <div className="mt-6 flex flex-wrap gap-2">
                    <Badge tone={compensation.confidence === "high" ? "good" : compensation.confidence === "medium" ? "warn" : "neutral"}>{compensation.confidence} confidence</Badge>
                    {job.statedCompensation && <Badge tone="accent">Posting says: {job.statedCompensation}</Badge>}
                  </div>
                  {compensation.breakdown && <p className="mt-5 text-[15px] leading-relaxed">{compensation.breakdown}</p>}
                  {compensation.notes && <p className="mt-3 text-sm leading-relaxed text-muted">{compensation.notes}</p>}
                </Card>
                <div className="space-y-4">
                  {compensation.benefits.length > 0 && (
                    <Card className="p-5">
                      <Eyebrow className="mb-3">Benefits</Eyebrow>
                      <BulletList items={compensation.benefits} />
                    </Card>
                  )}
                  {compensation.negotiationTips.length > 0 && (
                    <Card className="p-5">
                      <Eyebrow className="mb-3 flex items-center gap-2 text-accent">
                        <Lightbulb className="size-3.5" /> Negotiation
                      </Eyebrow>
                      <BulletList items={compensation.negotiationTips} tone="accent" />
                    </Card>
                  )}
                </div>
              </div>
            </>
          )}
        </section>

        {/* ---------------------------------------------- Study path */}
        <section className={section("study")}>
          {!studyPath ? (
            <Missing what="The study path" reason={problems.studyPath} />
          ) : studyPath.weeks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line px-6 py-14 text-center">
              <Check className="mx-auto size-8 text-good" />
              <p className="mt-3 font-display text-3xl">Nothing to study</p>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">{studyPath.overview}</p>
            </div>
          ) : (
            <>
              <SectionTitle eyebrow="Study path" title={`${studyPath.totalWeeks} weeks to close the gap`} />
              <Card className="mb-8 flex flex-col gap-5 p-6 sm:flex-row sm:items-center">
                <p className="flex-1 text-[15px] leading-relaxed">{studyPath.overview}</p>
                <div className="w-full shrink-0 sm:w-56">
                  <div className="flex items-baseline justify-between">
                    <span className="font-display text-3xl">{goalKeys.length ? Math.round((doneGoals / goalKeys.length) * 100) : 0}%</span>
                    <span className="font-mono text-xs text-muted">
                      {doneGoals}/{goalKeys.length} goals · ~{studyPath.hoursPerWeek} h/wk
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2">
                    <motion.div className="h-full rounded-full bg-good" animate={{ width: `${goalKeys.length ? (doneGoals / goalKeys.length) * 100 : 0}%` }} transition={{ type: "spring", stiffness: 80, damping: 18 }} />
                  </div>
                </div>
              </Card>
              <ol className="relative space-y-6 before:absolute before:top-3 before:bottom-3 before:left-[19px] before:w-px before:bg-line">
                {studyPath.weeks.map((week) => {
                  const keys = week.goals.map((_, i) => `w${week.week}-g${i}`);
                  const complete = keys.length > 0 && keys.every((k) => progress[k]);
                  return (
                    <li key={week.week} className="relative pl-14">
                      <span className={cn("absolute top-0 left-0 grid size-10 place-items-center rounded-full border-2 bg-bg font-mono text-sm font-semibold transition-colors", complete ? "border-good bg-good text-white" : "border-line text-muted")}>
                        {complete ? <Check className="size-4" strokeWidth={3} /> : week.week}
                      </span>
                      <Card className="p-5 sm:p-6">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <Eyebrow>Week {week.week}</Eyebrow>
                            <h3 className="mt-1 font-display text-2xl leading-tight">{week.focus}</h3>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {week.skills.map((s) => (
                              <Badge key={s} tone="accent">
                                {s}
                              </Badge>
                            ))}
                          </div>
                        </div>
                        <ul className="mt-4 space-y-1">
                          {week.goals.map((goal, i) => {
                            const key = keys[i];
                            const checked = !!progress[key];
                            return (
                              <li key={key}>
                                <label className="flex cursor-pointer items-start gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-surface-2/60">
                                  <input type="checkbox" checked={checked} onChange={() => toggleGoal(key)} className="peer sr-only" />
                                  <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border-2 transition-all peer-focus-visible:ring-2 peer-focus-visible:ring-accent", checked ? "border-good bg-good text-white" : "border-line")}>
                                    {checked && <Check className="size-3.5" strokeWidth={3} />}
                                  </span>
                                  <span className={cn("text-[14.5px] leading-relaxed transition-colors", checked && "text-muted line-through")}>{goal}</span>
                                </label>
                              </li>
                            );
                          })}
                        </ul>
                        {week.resources.length > 0 && (
                          <div className="mt-4 border-t border-line pt-4">
                            <Eyebrow className="mb-2.5 flex items-center gap-2">
                              <BookOpen className="size-3.5" /> Resources
                            </Eyebrow>
                            <div className="flex flex-wrap gap-2">
                              {week.resources.map((r, i) => (
                                <a
                                  key={i}
                                  href={r.url || `https://www.google.com/search?q=${encodeURIComponent(r.title)}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  title={r.url ? hostOf(r.url) : "Search for this resource"}
                                  className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-[13px] transition-colors hover:border-accent hover:text-accent"
                                >
                                  <span className="font-mono text-[10px] text-muted uppercase">{r.type}</span>
                                  <span className="truncate">{r.title}</span>
                                  <ExternalLink className="size-3 shrink-0" />
                                </a>
                              ))}
                            </div>
                          </div>
                        )}
                        {week.project && (
                          <div className="mt-4 flex gap-3 rounded-xl bg-accent-soft/50 p-4">
                            <Hammer className="mt-0.5 size-4 shrink-0 text-accent" />
                            <p className="text-sm leading-relaxed">
                              <span className="font-semibold">Build: </span>
                              {week.project}
                            </p>
                          </div>
                        )}
                      </Card>
                    </li>
                  );
                })}
              </ol>
            </>
          )}
        </section>

        {/* ----------------------------------------------- Interview */}
        <section className={section("interview")}>
          {!interview ? (
            <Missing what="Interview prep" reason={problems.interview} />
          ) : (
            <>
              <SectionTitle eyebrow="Interview" title="Walk in prepared" />
              {interview.process.length > 0 && (
                <Card className="mb-6 p-6">
                  <Eyebrow className="mb-4">The process</Eyebrow>
                  <ol className="flex flex-col gap-3 md:flex-row md:gap-0">
                    {interview.process.map((step, i) => (
                      <li key={i} className="relative flex flex-1 gap-3 md:flex-col md:pr-4">
                        <div className="flex items-center gap-2">
                          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ink font-mono text-xs text-bg">{i + 1}</span>
                          {i < interview.process.length - 1 && <span className="hidden h-px flex-1 bg-line md:block" />}
                        </div>
                        <p className="text-sm leading-snug md:mt-1">{step}</p>
                      </li>
                    ))}
                  </ol>
                </Card>
              )}
              <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
                <div className="space-y-6">
                  <Card className="p-5 sm:p-6">
                    <Eyebrow className="mb-2">Technical questions · tap one to see how to answer</Eyebrow>
                    <ul>
                      {interview.technicalQuestions.map((q, i) => (
                        <li key={i} className="border-b border-line last:border-0">
                          <button onClick={() => setOpenQuestion(openQuestion === i ? null : i)} aria-expanded={openQuestion === i} className="flex w-full items-start gap-3 py-3.5 text-left">
                            <span className="mt-0.5 font-mono text-xs text-accent">Q{i + 1}</span>
                            <span className="flex-1 text-[15px] leading-snug font-medium">{q.question}</span>
                            <ChevronDown className={cn("mt-0.5 size-4 shrink-0 text-muted transition-transform", openQuestion === i && "rotate-180")} />
                          </button>
                          <AnimatePresence initial={false}>
                            {openQuestion === i && (
                              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                                <div className="space-y-2.5 pb-4 pl-8 text-sm leading-relaxed">
                                  {q.why && (
                                    <p className="text-muted">
                                      <span className="font-medium text-ink">Why they ask: </span>
                                      {q.why}
                                    </p>
                                  )}
                                  {q.hint && (
                                    <p className="rounded-xl bg-good-soft/60 px-3.5 py-2.5">
                                      <span className="font-medium">Approach: </span>
                                      {q.hint}
                                    </p>
                                  )}
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </li>
                      ))}
                    </ul>
                  </Card>
                  {interview.behavioralQuestions.length > 0 && (
                    <Card className="p-5 sm:p-6">
                      <Eyebrow className="mb-4">Behavioural questions, with your story</Eyebrow>
                      <div className="space-y-5">
                        {interview.behavioralQuestions.map((q, i) => (
                          <div key={i}>
                            <p className="text-[15px] leading-snug font-medium">{q.question}</p>
                            {q.talkingPoint && <p className="mt-1.5 border-l-2 border-accent/50 pl-3.5 text-sm leading-relaxed text-muted">{q.talkingPoint}</p>}
                          </div>
                        ))}
                      </div>
                    </Card>
                  )}
                </div>
                <aside className="space-y-4">
                  {interview.tips.length > 0 && (
                    <Card className="p-5">
                      <Eyebrow className="mb-3 flex items-center gap-2 text-accent">
                        <Lightbulb className="size-3.5" /> Tips
                      </Eyebrow>
                      <BulletList items={interview.tips} tone="accent" />
                    </Card>
                  )}
                  {interview.questionsToAsk.length > 0 && (
                    <Card className="p-5">
                      <Eyebrow className="mb-3">Questions to ask them</Eyebrow>
                      <BulletList items={interview.questionsToAsk} />
                    </Card>
                  )}
                  {culture?.interviewDifficulty && (
                    <Card className="p-5">
                      <Eyebrow className="mb-2">Reported difficulty</Eyebrow>
                      <p className="text-sm leading-relaxed">{culture.interviewDifficulty}</p>
                    </Card>
                  )}
                </aside>
              </div>
            </>
          )}
        </section>

        {/* -------------------------------------------------- Resume */}
        <section className={section("resume")}>
          {!resumeTips ? (
            <Missing what="Resume tailoring" reason={problems.resumeTips} />
          ) : (
            <>
              <SectionTitle eyebrow="Resume" title="Tailor it to this posting" />
              {resumeTips.keywordsToAdd.length > 0 && (
                <Card className="mb-6 p-6">
                  <div className="mb-3 flex items-center justify-between">
                    <Eyebrow>Keywords to work in</Eyebrow>
                    <Button size="sm" variant="ghost" className="no-print" onClick={() => copy(resumeTips.keywordsToAdd.join(", "), "Keywords")}>
                      <Copy className="size-3.5" /> Copy all
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {resumeTips.keywordsToAdd.map((k) => (
                      <Badge key={k} tone="accent" className="px-3 py-1 text-[13px]">
                        {k}
                      </Badge>
                    ))}
                  </div>
                </Card>
              )}
              <div className="space-y-4">
                {resumeTips.bulletRewrites.map((b, i) => (
                  <Card key={i} className="overflow-hidden">
                    <div className="grid md:grid-cols-2">
                      <div className="border-b border-line p-5 md:border-r md:border-b-0">
                        <Eyebrow className="mb-2">Before</Eyebrow>
                        <p className="text-sm leading-relaxed text-muted line-through decoration-bad/40">{b.before}</p>
                      </div>
                      <div className="bg-good-soft/30 p-5">
                        <div className="mb-2 flex items-center justify-between">
                          <Eyebrow className="text-good">After</Eyebrow>
                          <button aria-label="Copy rewrite" onClick={() => copy(b.after, "Rewrite")} className="no-print text-muted hover:text-ink">
                            <Copy className="size-3.5" />
                          </button>
                        </div>
                        <p className="text-sm leading-relaxed font-medium">{b.after}</p>
                      </div>
                    </div>
                    {b.why && <p className="border-t border-line bg-surface-2/40 px-5 py-3 text-[13px] leading-relaxed text-muted">{b.why}</p>}
                  </Card>
                ))}
              </div>
              {resumeTips.generalTips.length > 0 && (
                <Card className="mt-6 p-6">
                  <Eyebrow className="mb-4">Also consider</Eyebrow>
                  <BulletList items={resumeTips.generalTips} />
                </Card>
              )}
            </>
          )}
        </section>

        {/* ------------------------------------------------- Sources */}
        <section className={section("sources")}>
          <SectionTitle eyebrow="Sources" title={sources.length ? `${sources.length} sources behind this report` : "No web sources were used"} />
          {sources.length === 0 ? (
            <p className="max-w-xl text-[15px] leading-relaxed text-muted">Web research found nothing for this company, so the company, culture and pay sections rest on the posting alone. Check Settings if searches keep failing.</p>
          ) : (
            <ol className="grid gap-3 md:grid-cols-2">
              {sources.map((s) => (
                <li key={s.id}>
                  <a href={s.url} target="_blank" rel="noreferrer" className="group flex h-full gap-3 rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-accent/50">
                    <span className="grid size-6 shrink-0 place-items-center rounded-md bg-surface-2 font-mono text-[11px] text-muted group-hover:bg-accent group-hover:text-on-accent">{s.id}</span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{s.title}</p>
                      <p className="flex items-center gap-1.5 font-mono text-[11px] text-muted">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`https://www.google.com/s2/favicons?domain=${hostOf(s.url)}&sz=32`} alt="" className="size-3 rounded-sm" onError={(e) => (e.currentTarget.style.display = "none")} />
                        {hostOf(s.url)}
                      </p>
                      <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-muted">{s.snippet}</p>
                    </div>
                  </a>
                </li>
              ))}
            </ol>
          )}
        </section>
      </motion.div>
    </div>
  );
}
