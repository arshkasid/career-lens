"use client";

import { AnimatePresence, motion } from "motion/react";
import { Clock, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AnalysisCard } from "@/components/analysis-card";
import { Button, EmptyState, Input, PageHeader, Skeleton, useToast } from "@/components/ui";
import { api } from "@/lib/cn";
import type { AnalysisSummary } from "@/lib/types";

export default function HistoryPage() {
  const toast = useToast();
  const [items, setItems] = useState<AnalysisSummary[] | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"recent" | "fit">("recent");

  useEffect(() => {
    api<AnalysisSummary[]>("/api/analyses").then(setItems).catch(() => setItems([]));
  }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (items ?? []).filter((a) => !q || `${a.title} ${a.company}`.toLowerCase().includes(q));
    return sort === "fit" ? [...list].sort((a, b) => (b.fitScore ?? -1) - (a.fitScore ?? -1)) : list;
  }, [items, query, sort]);

  async function remove(id: string) {
    if (!confirm("Delete this analysis and its chat? This cannot be undone.")) return;
    setItems((list) => (list ?? []).filter((a) => a.id !== id));
    try {
      await api(`/api/analyses/${id}`, { method: "DELETE" });
      toast("Analysis deleted.");
    } catch {
      toast("Could not delete that analysis.", "bad");
    }
  }

  return (
    <div>
      <PageHeader eyebrow="History" title="Every job you have looked at" body="Reports stay on your machine. Open one to keep working through its study path or ask follow-up questions." />
      {items === null ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-[90px] rounded-2xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Clock className="size-5" />}
          title="Nothing here yet"
          body="Analyse your first job posting and it will show up here."
          action={
            <Link href="/">
              <Button variant="primary">Analyse a job</Button>
            </Link>
          }
        />
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <div className="relative min-w-56 flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter by title or company" aria-label="Filter analyses" className="pl-10" />
            </div>
            <div className="flex rounded-full bg-surface-2 p-1 text-[13px]">
              {(["recent", "fit"] as const).map((s) => (
                <button key={s} onClick={() => setSort(s)} className={`rounded-full px-3.5 py-1.5 font-medium transition-colors ${sort === s ? "bg-surface text-ink shadow-sm ring-1 ring-line" : "text-muted"}`}>
                  {s === "recent" ? "Most recent" : "Best fit"}
                </button>
              ))}
            </div>
            <span className="ml-auto font-mono text-xs text-muted">
              {shown.length} of {items.length}
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <AnimatePresence mode="popLayout">
              {shown.map((a) => (
                <motion.div key={a.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.96 }}>
                  <AnalysisCard analysis={a} onDelete={remove} />
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
          {shown.length === 0 && <p className="py-12 text-center text-sm text-muted">No analysis matches “{query}”.</p>}
        </>
      )}
    </div>
  );
}
