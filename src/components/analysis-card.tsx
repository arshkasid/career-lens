"use client";

import { AlertTriangle, Ban, Trash2 } from "lucide-react";
import Link from "next/link";
import { cn, timeAgo } from "@/lib/cn";
import type { AnalysisSummary } from "@/lib/types";
import { FitRing } from "./fit-ring";

export function AnalysisCard({ analysis, onDelete }: { analysis: AnalysisSummary; onDelete?: (id: string) => void }) {
  const running = analysis.status === "running";
  return (
    <Link
      href={`/analysis/${analysis.id}`}
      className="group relative flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-muted/40"
    >
      <div className="grid size-14 shrink-0 place-items-center">
        {analysis.status === "done" && analysis.fitScore !== null ? (
          <FitRing score={analysis.fitScore} size={56} stroke={5} />
        ) : running ? (
          <span className="relative grid size-10 place-items-center">
            <span className="absolute size-3 animate-pulse-ring rounded-full bg-accent" />
            <span className="size-3 rounded-full bg-accent" />
          </span>
        ) : analysis.status === "cancelled" ? (
          <Ban className="size-6 text-muted" />
        ) : (
          <AlertTriangle className="size-6 text-bad" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-medium">{analysis.title ?? (running ? "Reading the posting…" : "Untitled analysis")}</p>
        <p className="truncate text-sm text-muted">
          {analysis.company ? `${analysis.company} · ` : ""}
          {running ? "Agents at work" : analysis.status === "error" ? "Failed" : analysis.status === "cancelled" ? "Cancelled" : timeAgo(analysis.createdAt)}
        </p>
      </div>
      {onDelete && (
        <button
          aria-label="Delete analysis"
          onClick={(e) => {
            e.preventDefault();
            onDelete(analysis.id);
          }}
          className={cn("grid size-8 place-items-center rounded-full text-muted opacity-0 transition hover:bg-bad-soft hover:text-bad focus-visible:opacity-100 group-hover:opacity-100")}
        >
          <Trash2 className="size-4" />
        </button>
      )}
    </Link>
  );
}
