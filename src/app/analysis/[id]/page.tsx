"use client";

import { AlertTriangle, ArrowLeft, Ban, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ChatPanel } from "@/components/chat-panel";
import { LiveRun } from "@/components/live-run";
import { ReportView } from "@/components/report";
import { Button, Skeleton, useToast } from "@/components/ui";
import { api } from "@/lib/cn";
import type { AnalysisSummary, Report, RunEvent } from "@/lib/types";

type Detail = AnalysisSummary & {
  jobText: string;
  report: Report | null;
  progress: Record<string, boolean>;
  chat: { role: "user" | "assistant"; content: string }[];
};

export default function AnalysisPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const [analysis, setAnalysis] = useState<Detail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [events, setEvents] = useState<RunEvent[]>([]);

  const [reloadKey, setReloadKey] = useState(0);
  const load = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let alive = true;
    api<Detail>(`/api/analyses/${id}`)
      .then((detail) => alive && setAnalysis(detail))
      .catch(() => alive && setNotFound(true));
    return () => {
      alive = false;
    };
  }, [id, reloadKey]);

  // Follow the run live over server-sent events.
  const running = analysis?.status === "running";
  useEffect(() => {
    if (!running) return;
    const source = new EventSource(`/api/analyses/${id}/events`);
    source.onmessage = (message) => {
      const event = JSON.parse(message.data) as RunEvent;
      setEvents((list) => (list.some((e) => e.id === event.id) ? list : [...list, event]));
      // The job analyst fills in the title early. Pick it up for the header.
      if (event.agent === "job-analyst" && event.type === "status" && event.data?.status === "done") load();
    };
    source.addEventListener("end", () => {
      source.close();
      load();
    });
    source.onerror = () => {
      // EventSource reconnects by itself. If the run ended meanwhile, refresh.
      if (source.readyState === EventSource.CLOSED) load();
    };
    return () => source.close();
  }, [id, running, load]);

  useEffect(() => {
    if (analysis?.title) document.title = `${analysis.title}${analysis.company ? ` · ${analysis.company}` : ""} · Career Lens`;
  }, [analysis?.title, analysis?.company]);

  async function rerun() {
    try {
      const res = await api<{ id: string }>("/api/analyses", { method: "POST", body: JSON.stringify({ rerunOf: id }) });
      setEvents([]);
      setAnalysis(null);
      router.push(`/analysis/${res.id}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not start a new run.", "bad");
    }
  }

  async function cancel() {
    await api(`/api/analyses/${id}/cancel`, { method: "POST" }).catch(() => {});
    toast("Cancelling the run…");
  }

  if (notFound) {
    return (
      <div className="py-24 text-center">
        <p className="font-display text-4xl">This analysis does not exist</p>
        <p className="mt-2 text-muted">It may have been deleted.</p>
        <Link href="/" className="mt-6 inline-block">
          <Button variant="primary">Analyse a job</Button>
        </Link>
      </div>
    );
  }

  if (!analysis) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-8">
          <Skeleton className="size-36 rounded-full" />
          <div className="flex-1 space-y-3">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-14 w-3/4" />
            <Skeleton className="h-5 w-1/2" />
          </div>
        </div>
        <Skeleton className="h-12" />
        <Skeleton className="h-80 rounded-2xl" />
      </div>
    );
  }

  if (analysis.status === "running") return <LiveRun analysis={analysis} events={events} onCancel={cancel} />;

  if (!analysis.report) {
    const cancelled = analysis.status === "cancelled";
    return (
      <div className="mx-auto max-w-xl py-16 text-center">
        <span className={`mx-auto grid size-14 place-items-center rounded-2xl ${cancelled ? "bg-surface-2 text-muted" : "bg-bad-soft text-bad"}`}>
          {cancelled ? <Ban className="size-6" /> : <AlertTriangle className="size-6" />}
        </span>
        <h1 className="mt-5 font-display text-4xl">{cancelled ? "Run cancelled" : "This run did not finish"}</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted">{cancelled ? "You stopped this analysis before it finished." : analysis.error}</p>
        <div className="mt-7 flex flex-wrap justify-center gap-2">
          <Link href="/">
            <Button>
              <ArrowLeft className="size-4" /> Back
            </Button>
          </Link>
          <Button variant="primary" onClick={rerun}>
            <RotateCcw className="size-4" /> Try again
          </Button>
          {!cancelled && (
            <Link href="/settings">
              <Button variant="ghost">Check settings</Button>
            </Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <ReportView id={analysis.id} report={analysis.report} jobUrl={analysis.jobUrl} createdAt={analysis.createdAt} initialProgress={analysis.progress} onRerun={rerun} />
      <ChatPanel analysisId={analysis.id} initial={analysis.chat} jobTitle={analysis.report.job.title} />
    </>
  );
}
