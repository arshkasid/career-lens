"use client";

import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, MessageCircle, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import { cn } from "@/lib/cn";
import { Spinner } from "./ui";

type Message = { role: "user" | "assistant"; content: string };

const SUGGESTIONS = [
  "What should I study first, and why?",
  "How do I explain my biggest gap in an interview?",
  "Draft a short cover letter for this role.",
  "What salary should I ask for?",
];

export function ChatPanel({ analysisId, initial, jobTitle }: { analysisId: string; initial: Message[]; jobTitle: string }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>(initial);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [messages, open]);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 250);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  async function send(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    setInput("");
    setBusy(true);
    setMessages((m) => [...m, { role: "user", content: question }, { role: "assistant", content: "" }]);
    try {
      const res = await fetch(`/api/analyses/${analysisId}/chat`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: question }) });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({}))).error || "The model could not answer.");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const piece = decoder.decode(value, { stream: true });
        setMessages((m) => [...m.slice(0, -1), { role: "assistant", content: m[m.length - 1].content + piece }]);
      }
    } catch (err) {
      setMessages((m) => [...m.slice(0, -1), { role: "assistant", content: `*${err instanceof Error ? err.message : "Something went wrong."}*` }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <motion.button
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: open ? 0 : 1, opacity: open ? 0 : 1 }}
        transition={{ type: "spring", stiffness: 300, damping: 22, delay: open ? 0 : 0.4 }}
        onClick={() => setOpen(true)}
        className="no-print fixed right-5 bottom-20 z-40 flex h-13 items-center gap-2.5 rounded-full bg-ink px-4 py-3.5 text-sm sm:pr-5 font-medium text-bg shadow-2xl hover:brightness-110 md:bottom-6"
        aria-label="Ask about this report"
      >
        <MessageCircle className="size-5" /> <span className="hidden sm:inline">Ask about this report</span>
      </motion.button>

      <AnimatePresence>
        {open && (
          <>
            <motion.div className="no-print fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} />
            <motion.aside
              role="dialog"
              aria-label="Chat about this report"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 320, damping: 34 }}
              className="no-print fixed inset-y-0 right-0 z-50 flex w-full max-w-[440px] flex-col border-l border-line bg-surface shadow-2xl"
            >
              <header className="flex items-center gap-3 border-b border-line px-5 py-4">
                <span className="grid size-9 place-items-center rounded-xl bg-accent-soft text-accent">
                  <Sparkles className="size-[18px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">Ask Career Lens</p>
                  <p className="truncate text-xs text-muted">Grounded in this report, the research and your resume</p>
                </div>
                <button aria-label="Close chat" onClick={() => setOpen(false)} className="grid size-8 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink">
                  <X className="size-4" />
                </button>
              </header>

              <div ref={scroller} className="scroll-thin flex-1 space-y-4 overflow-y-auto px-5 py-5">
                {messages.length === 0 && (
                  <div className="pt-6">
                    <p className="font-display text-3xl leading-tight">
                      What do you want to know about <em className="text-accent">{jobTitle}</em>?
                    </p>
                    <div className="mt-6 space-y-2">
                      {SUGGESTIONS.map((s, i) => (
                        <motion.button
                          key={s}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.15 + i * 0.05 }}
                          onClick={() => send(s)}
                          className="block w-full rounded-2xl border border-line px-4 py-3 text-left text-sm transition-colors hover:border-accent/50 hover:bg-accent-soft/40"
                        >
                          {s}
                        </motion.button>
                      ))}
                    </div>
                  </div>
                )}
                {messages.map((m, i) => (
                  <div key={i} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                    <div className={cn("max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed", m.role === "user" ? "rounded-br-md bg-ink text-bg" : "rounded-bl-md bg-surface-2")}>
                      {m.role === "assistant" ? (
                        m.content ? (
                          <div className="prose-chat">
                            <Markdown>{m.content}</Markdown>
                          </div>
                        ) : (
                          <span className="flex items-center gap-2 text-muted">
                            <Spinner className="size-3.5" /> Thinking…
                          </span>
                        )
                      ) : (
                        m.content
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void send(input);
                }}
                className="border-t border-line p-3"
              >
                <div className="flex items-end gap-2 rounded-2xl border border-line bg-bg p-2 focus-within:border-accent">
                  <textarea
                    ref={inputRef}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void send(input);
                      }
                    }}
                    rows={1}
                    placeholder="Ask a follow-up question…"
                    aria-label="Message"
                    className="scroll-thin max-h-32 min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none placeholder:text-muted"
                  />
                  <button type="submit" disabled={!input.trim() || busy} aria-label="Send" className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-on-accent transition disabled:opacity-40">
                    {busy ? <Spinner className="size-4 text-on-accent" /> : <ArrowUp className="size-4" strokeWidth={2.5} />}
                  </button>
                </div>
              </form>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
