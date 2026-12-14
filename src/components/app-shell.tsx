"use client";

import { Command } from "cmdk";
import { AnimatePresence, motion } from "motion/react";
import { Clock, Moon, Search, Settings, Sparkles, Sun, UserRound } from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, cn } from "@/lib/cn";
import type { AnalysisSummary } from "@/lib/types";
import { useMounted } from "./ui";

const NAV = [
  { href: "/", label: "Analyse", icon: Sparkles },
  { href: "/history", label: "History", icon: Clock },
  { href: "/profile", label: "Profile", icon: UserRound },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function Logo() {
  return (
    <Link href="/" className="group flex items-center gap-2.5">
      <span className="relative grid size-8 place-items-center rounded-[10px] bg-ink">
        <svg viewBox="0 0 32 32" className="size-8 transition-transform duration-300 group-hover:rotate-12" aria-hidden>
          <circle cx="14.5" cy="14.5" r="6.5" fill="none" stroke="var(--accent)" strokeWidth="2.6" />
          <path d="M19.5 19.5 25 25" stroke="var(--accent)" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="14.5" cy="14.5" r="2" fill="var(--bg)" />
        </svg>
      </span>
      <span className="font-display text-[22px] leading-none tracking-tight">Career Lens</span>
    </Link>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  const dark = mounted && resolvedTheme === "dark";
  return (
    <button
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      onClick={() => setTheme(dark ? "light" : "dark")}
      className="grid size-9 place-items-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-ink"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={dark ? "moon" : "sun"} initial={{ rotate: -60, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 60, opacity: 0 }} transition={{ duration: 0.15 }}>
          {dark ? <Moon className="size-[18px]" /> : <Sun className="size-[18px]" />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

function CommandPalette({ open, setOpen }: { open: boolean; setOpen: (v: boolean) => void }) {
  const router = useRouter();
  const { setTheme } = useTheme();
  const [recent, setRecent] = useState<AnalysisSummary[]>([]);

  useEffect(() => {
    if (open) api<AnalysisSummary[]>("/api/analyses").then(setRecent).catch(() => {});
  }, [open]);

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };
  const item = "flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-ink data-[selected=true]:bg-surface-2";

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="no-print fixed inset-0 z-[90] flex items-start justify-center bg-black/40 px-4 pt-[14vh] backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setOpen(false)}
        >
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <Command label="Command menu" loop>
              <div className="flex items-center gap-3 border-b border-line px-4">
                <Search className="size-4 text-muted" />
                <Command.Input autoFocus placeholder="Jump to a page or a report…" className="h-13 w-full bg-transparent py-4 text-[15px] outline-none placeholder:text-muted" />
                <kbd className="rounded-md border border-line px-1.5 py-0.5 font-mono text-[10px] text-muted">esc</kbd>
              </div>
              <Command.List className="scroll-thin max-h-[50vh] overflow-y-auto p-2">
                <Command.Empty className="px-3 py-8 text-center text-sm text-muted">Nothing matches.</Command.Empty>
                <Command.Group heading="Go to" className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-widest [&_[cmdk-group-heading]]:text-muted">
                  {NAV.map((n) => (
                    <Command.Item key={n.href} value={n.label} onSelect={() => go(n.href)} className={item}>
                      <n.icon className="size-4 text-muted" /> {n.label}
                    </Command.Item>
                  ))}
                </Command.Group>
                {recent.length > 0 && (
                  <Command.Group heading="Reports" className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-widest [&_[cmdk-group-heading]]:text-muted">
                    {recent.slice(0, 8).map((a) => (
                      <Command.Item key={a.id} value={`${a.title} ${a.company} ${a.id}`} onSelect={() => go(`/analysis/${a.id}`)} className={item}>
                        <span className="grid size-6 place-items-center rounded-md bg-surface-2 font-mono text-[10px] text-muted">{a.fitScore ?? "·"}</span>
                        <span className="truncate">{a.title ?? "Untitled analysis"}</span>
                        {a.company && <span className="truncate text-muted">{a.company}</span>}
                      </Command.Item>
                    ))}
                  </Command.Group>
                )}
                <Command.Group heading="Theme" className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-widest [&_[cmdk-group-heading]]:text-muted">
                  <Command.Item value="light theme" onSelect={() => (setTheme("light"), setOpen(false))} className={item}>
                    <Sun className="size-4 text-muted" /> Light theme
                  </Command.Item>
                  <Command.Item value="dark theme" onSelect={() => (setTheme("dark"), setOpen(false))} className={item}>
                    <Moon className="size-4 text-muted" /> Dark theme
                  </Command.Item>
                </Command.Group>
              </Command.List>
            </Command>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
      if (e.key === "Escape") setPaletteOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const isActive = (href: string) => (href === "/" ? pathname === "/" || pathname.startsWith("/analysis") : pathname.startsWith(href));

  return (
    <div className="relative flex min-h-screen flex-col">
      <div className="lens-grid no-print pointer-events-none absolute inset-x-0 top-0 h-[520px]" aria-hidden />
      <header className="no-print sticky top-0 z-40 border-b border-line/70 bg-bg/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
          <Logo />
          <nav className="ml-6 hidden items-center gap-1 md:flex" aria-label="Main">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={cn("relative rounded-full px-3.5 py-1.5 text-sm transition-colors", isActive(n.href) ? "text-ink" : "text-muted hover:text-ink")}
              >
                {isActive(n.href) && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-full bg-surface shadow-card ring-1 ring-line" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                <span className="relative">{n.label}</span>
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              onClick={() => setPaletteOpen(true)}
              className="hidden h-9 items-center gap-2 rounded-full border border-line bg-surface pr-2 pl-3 text-[13px] text-muted transition-colors hover:text-ink sm:flex"
            >
              <Search className="size-3.5" /> Search
              <kbd className="rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-[10px]">⌘K</kbd>
            </button>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="relative mx-auto w-full max-w-6xl flex-1 px-4 pt-10 pb-28 sm:px-6 md:pb-16">{children}</main>

      {/* Mobile tab bar */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg/90 backdrop-blur-xl md:hidden" aria-label="Main">
        <div className="mx-auto grid max-w-md grid-cols-4">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={cn("flex flex-col items-center gap-1 py-2.5 text-[11px]", isActive(n.href) ? "text-accent" : "text-muted")}>
              <n.icon className="size-5" />
              {n.label}
            </Link>
          ))}
        </div>
      </nav>

      <CommandPalette open={paletteOpen} setOpen={setPaletteOpen} />
    </div>
  );
}
