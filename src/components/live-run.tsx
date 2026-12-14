"use client";

import { AnimatePresence, motion } from "motion/react";
import {
  BadgeDollarSign,
  Building2,
  Check,
  FileSearch,
  GraduationCap,
  Globe,
  HeartHandshake,
  MessagesSquare,
  PenLine,
  ScanSearch,
  Scale,
  Search,
  ShieldCheck,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn, duration, hostOf } from "@/lib/cn";
import { AGENTS, type AgentId, type AnalysisSummary, type RunEvent } from "@/lib/types";
import { Button, Card, Eyebrow } from "./ui";

export const AGENT_ICONS: Record<AgentId, LucideIcon> = {
  orchestrator: ScanSearch,
  "job-analyst": FileSearch,
  "resume-analyst": ScanSearch,
  "company-researcher": Building2,
  "culture-researcher": HeartHandshake,
  "compensation-researcher": BadgeDollarSign,
  "gap-analyst": Scale,
  "study-coach": GraduationCap,
  "interview-coach": MessagesSquare,
  "resume-coach": PenLine,
  critic: ShieldCheck,
};

type AgentState = { status: "idle" | "running" | "done" | "error"; line: string; searches: number; sources: number; ms?: number };

function useAgentStates(events: RunEvent[]) {
  return useMemo(() => {
    const states = {} as Record<AgentId, AgentState>;
    for (const a of AGENTS) states[a.id] = { status: "idle", line: a.role, searches: 0, sources: 0 };
    for (const e of events) {
      const s = states[e.agent];
      if (!s) continue;
      if (e.type === "status") {
        s.status = (e.data?.status as AgentState["status"]) ?? s.status;
        if (typeof e.data?.ms === "number") s.ms = e.data.ms;
        if (s.status === "error") s.line = e.message;
        if (s.status === "running") s.line = "Working…";
      } else if (e.type === "log") s.line = e.message;
      else if (e.type === "search") {
        s.searches++;
        s.line = `Searching: ${e.message}`;
      } else if (e.type === "source") {
        s.sources++;
        s.line = `Reading: ${e.message}`;
      }
    }
    return states;
  }, [events]);
}

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="font-mono tabular-nums">{duration(now - since)}</span>;
}

function AgentCard({ id, name, state, index }: { id: AgentId; name: string; state: AgentState; index: number }) {
  const Icon = AGENT_ICONS[id];
  const running = state.status === "running";
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.035 }}
      className={cn(
        "relative overflow-hidden rounded-2xl border bg-surface p-4 transition-[border-color,box-shadow,opacity] duration-300",
        running ? "border-accent/60 shadow-[0_0_0_3px_var(--accent-soft)]" : "border-line",
        state.status === "idle" && "opacity-55",
        state.status === "error" && "border-bad/40",
      )}
    >
      {running && <motion.div className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-transparent via-accent to-transparent" animate={{ x: ["-100%", "100%"] }} transition={{ duration: 1.6, repeat: Infinity, ease: "linear" }} />}
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "grid size-9 shrink-0 place-items-center rounded-xl transition-colors",
            running ? "bg-accent text-on-accent" : state.status === "done" ? "bg-good-soft text-good" : state.status === "error" ? "bg-bad-soft text-bad" : "bg-surface-2 text-muted",
          )}
        >
          <Icon className="size-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-sm font-semibold">{name}</p>
            <span className="shrink-0">
              {state.status === "done" && <Check className="size-4 text-good" strokeWidth={2.5} />}
              {state.status === "error" && <X className="size-4 text-bad" strokeWidth={2.5} />}
              {running && (
                <span className="relative grid size-4 place-items-center">
                  <span className="absolute size-2 animate-pulse-ring rounded-full bg-accent" />
                  <span className="size-2 rounded-full bg-accent" />
                </span>
              )}
            </span>
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.p key={state.line} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className={cn("mt-0.5 line-clamp-2 text-[13px] leading-snug", state.status === "error" ? "text-bad" : "text-muted")}>
              {state.status === "done" && state.ms ? `Done in ${duration(state.ms)}` : state.line}
            </motion.p>
          </AnimatePresence>
          {(state.searches > 0 || state.sources > 0) && (
            <div className="mt-2 flex gap-3 font-mono text-[11px] text-muted">
              {state.searches > 0 && (
                <span className="flex items-center gap-1">
                  <Search className="size-3" /> {state.searches}
                </span>
              )}
              {state.sources > 0 && (
                <span className="flex items-center gap-1">
                  <Globe className="size-3" /> {state.sources}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}

function FeedItem({ event }: { event: RunEvent }) {
  const name = AGENTS.find((a) => a.id === event.agent)?.name ?? "Orchestrator";
  const url = typeof event.data?.url === "string" ? event.data.url : null;
  const note = typeof event.data?.note === "string" ? event.data.note : null;
  let body: React.ReactNode = event.message;
  let tone = "text-ink/80";
  if (event.type === "search") {
    body = (
      <>
        <Search className="mr-1.5 inline size-3.5 -translate-y-px text-accent" />
        <span className="font-medium">{event.message}</span>
        <span className="text-muted">
          {" "}
          · {String(event.data?.count ?? 0)} results{event.data?.engine ? ` · ${event.data.engine}` : ""}
          {event.data?.cached ? " · cached" : ""}
        </span>
        {note && <span className="mt-0.5 block text-xs text-warn">{note}</span>}
      </>
    );
  } else if (event.type === "source" && url) {
    body = (
      <a href={url} target="_blank" rel="noreferrer" className="group inline-flex max-w-full items-center gap-1.5 hover:text-accent">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`https://www.google.com/s2/favicons?domain=${hostOf(url)}&sz=32`} alt="" className="size-3.5 rounded-sm" onError={(e) => (e.currentTarget.style.display = "none")} />
        <span className="truncate">{event.message}</span>
        <span className="shrink-0 font-mono text-[11px] text-muted">{hostOf(url)}</span>
      </a>
    );
  } else if (event.type === "status") {
    const status = event.data?.status;
    tone = status === "error" ? "text-bad" : status === "done" ? "text-good" : "text-muted";
  } else if (event.type === "error") tone = "text-bad";
  else if (event.type === "done") tone = "text-good font-medium";

  return (
    <motion.li initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.2 }} className="grid grid-cols-[52px_1fr] gap-2 py-1.5 text-[13px] leading-snug">
      <time className="pt-px font-mono text-[11px] text-muted/70 tabular-nums">{new Date(event.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).slice(3)}</time>
      <div className="min-w-0">
        <span className="mr-1.5 font-mono text-[10px] tracking-wider text-muted uppercase">{name}</span>
        <span className={cn("break-words", tone)}>{body}</span>
      </div>
    </motion.li>
  );
}

export function LiveRun({ analysis, events, onCancel }: { analysis: AnalysisSummary; events: RunEvent[]; onCancel: () => void }) {
  const states = useAgentStates(events);
  const feed = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const finished = AGENTS.filter((a) => states[a.id].status === "done" || states[a.id].status === "error").length;
  const progress = finished / AGENTS.length;
  const active = AGENTS.filter((a) => states[a.id].status === "running").map((a) => a.name);

  useEffect(() => {
    const el = feed.current;
    if (el && pinned.current) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [events.length]);

  return (
    <div>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <Eyebrow className="flex items-center gap-2">
            <span className="relative grid size-2 place-items-center">
              <span className="absolute size-2 animate-pulse-ring rounded-full bg-accent" />
              <span className="size-2 rounded-full bg-accent" />
            </span>
            Live · <Elapsed since={analysis.createdAt} />
          </Eyebrow>
          <h1 className="mt-2 font-display text-4xl leading-[1.05] sm:text-5xl">
            {analysis.title ? (
              <>
                Researching <em className="text-accent">{analysis.title}</em>
                {analysis.company ? ` at ${analysis.company}` : ""}
              </>
            ) : (
              "Reading the job posting…"
            )}
          </h1>
          <p className="mt-3 text-[15px] text-muted">{active.length ? `${active.join(", ")} ${active.length === 1 ? "is" : "are"} working.` : "Handing over to the next agent…"} You can leave this page. The run continues in the background.</p>
        </div>
        <Button variant="danger" onClick={onCancel}>
          <X className="size-4" /> Cancel run
        </Button>
      </div>

      <div className="mb-6 h-1.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Run progress">
        <motion.div className="h-full rounded-full bg-accent" animate={{ width: `${Math.max(4, progress * 100)}%` }} transition={{ type: "spring", stiffness: 60, damping: 18 }} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
        <div className="grid content-start gap-3 sm:grid-cols-2">
          {AGENTS.map((a, i) => (
            <AgentCard key={a.id} id={a.id} name={a.name} state={states[a.id]} index={i} />
          ))}
        </div>
        <Card className="flex h-[560px] flex-col overflow-hidden lg:sticky lg:top-24">
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <Eyebrow>Activity</Eyebrow>
            <span className="font-mono text-[11px] text-muted">{events.length} events</span>
          </div>
          <div
            ref={feed}
            onScroll={(e) => {
              const el = e.currentTarget;
              pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
            }}
            className="scroll-thin flex-1 overflow-y-auto px-5 py-3"
            aria-live="polite"
          >
            {events.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted">Waking up the agents…</p>
            ) : (
              <ul>
                {events.map((e) => (
                  <FeedItem key={e.id} event={e} />
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
