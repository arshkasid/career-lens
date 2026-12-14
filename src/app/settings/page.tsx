"use client";

import { AnimatePresence, motion } from "motion/react";
import { Check, CircleAlert, Copy, Cpu, Database, Globe, Plug, Plus, RefreshCw, Trash2, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Badge, Button, Card, Eyebrow, Field, Input, PageHeader, Select, Skeleton, Switch, useToast } from "@/components/ui";
import { api, cn } from "@/lib/cn";
import { PROVIDER_META, type McpServerConfig, type ProviderId, type Settings } from "@/lib/shared";

type Status = { rag: { documents: number; chunks: number; embedded: number; nativeVectorSearch: boolean }; projectDir: string };
type TestState = { state: "idle" | "busy" | "ok" | "fail"; message?: string };

function Section({ icon, title, body, children }: { icon: React.ReactNode; title: string; body: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-5 border-t border-line py-10 first:border-0 first:pt-0 lg:grid-cols-[260px_1fr] lg:gap-10">
      <div>
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-lg bg-surface-2 text-muted">{icon}</span>
          <h2 className="font-display text-2xl">{title}</h2>
        </div>
        <p className="mt-2.5 text-sm leading-relaxed text-muted">{body}</p>
      </div>
      <div className="min-w-0 space-y-4">{children}</div>
    </section>
  );
}

function Row({ title, body, children }: { title: string; body: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 py-3.5">
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-0.5 text-[13px] leading-relaxed text-muted">{body}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export default function SettingsPage() {
  const toast = useToast();
  const [saved, setSaved] = useState<Settings | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [models, setModels] = useState<Partial<Record<ProviderId, string[]>>>({});
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelError, setModelError] = useState("");
  const [test, setTest] = useState<TestState>({ state: "idle" });
  const [saving, setSaving] = useState(false);
  const [mcpTests, setMcpTests] = useState<Record<string, TestState>>({});

  useEffect(() => {
    api<Settings>("/api/settings").then((s) => {
      setSaved(s);
      setDraft(s);
    });
    api<Status>("/api/status").then(setStatus).catch(() => {});
  }, []);

  const dirty = useMemo(() => JSON.stringify(saved) !== JSON.stringify(draft), [saved, draft]);
  const provider = draft?.provider ?? "ollama";
  const config = draft?.providers[provider];
  const meta = PROVIDER_META[provider];

  const update = (fn: (s: Settings) => void) =>
    setDraft((d) => {
      if (!d) return d;
      const next: Settings = JSON.parse(JSON.stringify(d));
      fn(next);
      return next;
    });

  const loadModels = useCallback(
    async (settings: Settings, id: ProviderId, quiet = false) => {
      setLoadingModels(true);
      setModelError("");
      try {
        const res = await api<{ models: string[] }>("/api/settings/models", { method: "POST", body: JSON.stringify({ provider: id, settings }) });
        setModels((m) => ({ ...m, [id]: res.models }));
        if (!quiet) toast(`Found ${res.models.length} model${res.models.length === 1 ? "" : "s"}.`);
        return res.models;
      } catch (err) {
        setModels((m) => ({ ...m, [id]: [] }));
        setModelError(err instanceof Error ? err.message : "Could not list models.");
        return [];
      } finally {
        setLoadingModels(false);
      }
    },
    [toast],
  );

  // Load the model list whenever the selected provider changes.
  useEffect(() => {
    if (!draft) return;
    setTest({ state: "idle" });
    const cfg = draft.providers[draft.provider];
    if (PROVIDER_META[draft.provider].needsKey && !cfg.apiKey) {
      setModelError("");
      return;
    }
    void loadModels(draft, draft.provider, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.provider, saved === null]);

  async function runTest() {
    if (!draft) return;
    setTest({ state: "busy" });
    try {
      const res = await api<{ reply: string; ms: number }>("/api/settings/test", { method: "POST", body: JSON.stringify({ provider, settings: draft }) });
      setTest({ state: "ok", message: `Replied in ${(res.ms / 1000).toFixed(1)}s` });
    } catch (err) {
      setTest({ state: "fail", message: err instanceof Error ? err.message : "Test failed." });
    }
  }

  async function save() {
    if (!draft) return;
    setSaving(true);
    try {
      const next = await api<Settings>("/api/settings", { method: "PUT", body: JSON.stringify(draft) });
      setSaved(next);
      setDraft(next);
      toast("Settings saved.");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not save settings.", "bad");
    } finally {
      setSaving(false);
    }
  }

  async function testMcp(server: McpServerConfig) {
    setMcpTests((t) => ({ ...t, [server.id]: { state: "busy" } }));
    try {
      const res = await api<{ tools: { name: string }[] }>("/api/mcp/test", { method: "POST", body: JSON.stringify(server) });
      setMcpTests((t) => ({ ...t, [server.id]: { state: "ok", message: `${res.tools.length} tools: ${res.tools.map((x) => x.name).slice(0, 6).join(", ")}${res.tools.length > 6 ? "…" : ""}` } }));
    } catch (err) {
      setMcpTests((t) => ({ ...t, [server.id]: { state: "fail", message: err instanceof Error ? err.message : "Connection failed." } }));
    }
  }

  if (!draft || !config) {
    return (
      <div>
        <PageHeader eyebrow="Settings" title="Models, search and tools" />
        <Skeleton className="h-96 rounded-3xl" />
      </div>
    );
  }

  const modelList = models[provider] ?? [];
  const dir = (status?.projectDir ?? "/path/to/career-lens").replace(/\\/g, "/");
  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        "career-lens": {
          command: "node",
          args: [`${dir}/node_modules/tsx/dist/cli.mjs`, `${dir}/mcp/server.ts`],
          env: { CAREER_LENS_DATA_DIR: `${dir}/data` },
        },
      },
    },
    null,
    2,
  );

  return (
    <div>
      <PageHeader eyebrow="Settings" title="Models, search and tools" body="Everything is stored in a local database on this machine. API keys are only ever sent to the provider they belong to." />

      <Section icon={<Cpu className="size-4" />} title="AI model" body="The model that powers every agent. Bigger models write noticeably better reports. Local models keep everything private.">
        <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3" role="radiogroup" aria-label="AI provider">
          {(Object.keys(PROVIDER_META) as ProviderId[]).map((id) => {
            const selected = provider === id;
            return (
              <button
                key={id}
                role="radio"
                aria-checked={selected}
                onClick={() => update((s) => void (s.provider = id))}
                className={cn(
                  "relative rounded-2xl border p-4 text-left transition-all duration-150",
                  selected ? "border-accent bg-accent-soft/50 shadow-[0_0_0_3px_var(--accent-soft)]" : "border-line bg-surface hover:border-muted/50",
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">{PROVIDER_META[id].label}</span>
                  {selected ? (
                    <span className="grid size-5 place-items-center rounded-full bg-accent text-on-accent">
                      <Check className="size-3" strokeWidth={3} />
                    </span>
                  ) : (
                    id === "ollama" && <Badge>default</Badge>
                  )}
                </div>
                <p className="mt-1 text-[13px] leading-snug text-muted">{PROVIDER_META[id].blurb}</p>
              </button>
            );
          })}
        </div>

        <Card className="space-y-4 p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Base URL" hint={provider === "ollama" ? "Where Ollama is listening." : undefined}>
              <Input value={config.baseUrl} onChange={(e) => update((s) => void (s.providers[provider].baseUrl = e.target.value))} spellCheck={false} className="font-mono text-[13px]" />
            </Field>
            {(meta.needsKey || provider === "custom") && (
              <Field label={`API key${provider === "custom" ? " (optional)" : ""}`} hint="Stored locally. Shown masked after saving.">
                <Input
                  type="password"
                  autoComplete="off"
                  value={config.apiKey}
                  onChange={(e) => update((s) => void (s.providers[provider].apiKey = e.target.value))}
                  onFocus={(e) => e.target.select()}
                  placeholder={provider === "openai" ? "sk-…" : provider === "anthropic" ? "sk-ant-…" : "Paste your key"}
                  className="font-mono text-[13px]"
                />
              </Field>
            )}
          </div>

          <Field label="Model" hint={modelList.length ? undefined : provider === "ollama" ? "No models found yet. Pull one with: ollama pull llama3.1" : "Type a model name, or load the list once your key is entered."}>
            <div className="flex gap-2">
              {modelList.length > 0 ? (
                <Select value={modelList.includes(config.model) ? config.model : "__custom"} onChange={(e) => e.target.value !== "__custom" && update((s) => void (s.providers[provider].model = e.target.value))} className="font-mono text-[13px]">
                  {!modelList.includes(config.model) && <option value="__custom">{config.model ? `${config.model} (not in list)` : "Choose a model"}</option>}
                  {modelList.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </Select>
              ) : (
                <Input value={config.model} onChange={(e) => update((s) => void (s.providers[provider].model = e.target.value))} placeholder={meta.defaultModel || "model-name"} spellCheck={false} className="font-mono text-[13px]" />
              )}
              <Button onClick={() => loadModels(draft, provider)} loading={loadingModels} aria-label="Refresh model list">
                {!loadingModels && <RefreshCw className="size-4" />}
                <span className="hidden sm:inline">Refresh</span>
              </Button>
            </div>
          </Field>
          {modelError && (
            <p className="flex items-start gap-2 rounded-xl bg-warn-soft px-3.5 py-2.5 text-[13px] leading-relaxed text-warn">
              <CircleAlert className="mt-0.5 size-4 shrink-0" /> {modelError}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <Button onClick={runTest} loading={test.state === "busy"} disabled={!config.model}>
              {test.state !== "busy" && <Zap className="size-4" />} Test connection
            </Button>
            <AnimatePresence mode="wait">
              {test.state === "ok" && (
                <motion.span key="ok" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-1.5 text-sm text-good">
                  <Check className="size-4" /> Working. {test.message}
                </motion.span>
              )}
              {test.state === "fail" && (
                <motion.span key="fail" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="flex min-w-0 flex-1 items-start gap-1.5 text-sm text-bad">
                  <CircleAlert className="mt-0.5 size-4 shrink-0" /> <span className="break-words">{test.message}</span>
                </motion.span>
              )}
            </AnimatePresence>
          </div>
        </Card>

        <Card className="divide-y divide-line px-5 py-1.5">
          <Row title="Creativity" body="Lower is more factual and consistent. Higher is more varied.">
            <div className="flex items-center gap-3">
              <input type="range" min={0} max={1} step={0.05} value={draft.generation.temperature} onChange={(e) => update((s) => void (s.generation.temperature = Number(e.target.value)))} aria-label="Temperature" className="w-32 accent-[var(--accent)]" />
              <span className="w-8 font-mono text-xs text-muted">{draft.generation.temperature.toFixed(2)}</span>
            </div>
          </Row>
          <Row title="Run agents in parallel" body="Auto runs them together on cloud models and one at a time on Ollama.">
            <Select value={draft.generation.parallelAgents} onChange={(e) => update((s) => void (s.generation.parallelAgents = e.target.value as Settings["generation"]["parallelAgents"]))} className="w-28">
              <option value="auto">Auto</option>
              <option value="on">Always</option>
              <option value="off">Never</option>
            </Select>
          </Row>
          {provider === "ollama" && (
            <Row title="Context window" body="Tokens Ollama may use per request. Larger needs more memory.">
              <Select value={draft.generation.contextWindow} onChange={(e) => update((s) => void (s.generation.contextWindow = Number(e.target.value)))} className="w-28">
                {[4096, 8192, 16384, 32768].map((n) => (
                  <option key={n} value={n}>
                    {n / 1024}k
                  </option>
                ))}
              </Select>
            </Row>
          )}
        </Card>
      </Section>

      <Section icon={<Globe className="size-4" />} title="Web research" body="Searches run in a real browser on your machine, so no search API key is needed. Google sometimes shows a CAPTCHA to automated browsers.">
        <Card className="divide-y divide-line px-5 py-1.5">
          <Row title="Search engine" body="Tried first for every query.">
            <Select value={draft.search.engine} onChange={(e) => update((s) => void (s.search.engine = e.target.value as Settings["search"]["engine"]))} className="w-40">
              <option value="google">Google</option>
              <option value="duckduckgo">DuckDuckGo</option>
            </Select>
          </Row>
          <Row title="Fall back to the other engine" body="Keeps research going when one engine blocks a query.">
            <Switch label="Fallback engine" checked={draft.search.fallback} onChange={(v) => update((s) => void (s.search.fallback = v))} />
          </Row>
          <Row title="Show the browser window" body="Lets you solve a Google CAPTCHA yourself when one appears. The run waits up to two minutes.">
            <Switch label="Show browser window" checked={!draft.search.headless} onChange={(v) => update((s) => void (s.search.headless = !v))} />
          </Row>
          <Row title="Results per search" body="More results give more evidence and take longer.">
            <Select value={draft.search.resultsPerQuery} onChange={(e) => update((s) => void (s.search.resultsPerQuery = Number(e.target.value)))} className="w-24">
              {[4, 6, 8, 10].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </Select>
          </Row>
          <Row title="Pages read per researcher" body="Full pages each research agent opens and reads.">
            <Select value={draft.search.pagesPerAgent} onChange={(e) => update((s) => void (s.search.pagesPerAgent = Number(e.target.value)))} className="w-24">
              {[2, 3, 4, 6, 8].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </Select>
          </Row>
        </Card>
      </Section>

      <Section icon={<Database className="size-4" />} title="Memory" body="Research pages and your resume are split into passages and stored as vectors, so agents and chat can pull the exact evidence they need.">
        <Card className="space-y-4 p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Embedding provider">
              <Select value={draft.embeddings.provider} onChange={(e) => update((s) => {
                s.embeddings.provider = e.target.value as Settings["embeddings"]["provider"];
                s.embeddings.model = s.embeddings.provider === "openai" ? "text-embedding-3-small" : s.embeddings.provider === "ollama" ? "nomic-embed-text" : "";
              })}>
                <option value="ollama">Ollama (local)</option>
                <option value="openai">OpenAI</option>
                <option value="none">Off, keyword search only</option>
              </Select>
            </Field>
            {draft.embeddings.provider !== "none" && (
              <Field label="Embedding model" hint={draft.embeddings.provider === "ollama" ? "Pull it once: ollama pull nomic-embed-text" : "Uses the OpenAI key above."}>
                <Input value={draft.embeddings.model} onChange={(e) => update((s) => void (s.embeddings.model = e.target.value))} spellCheck={false} className="font-mono text-[13px]" />
              </Field>
            )}
          </div>
          {status && (
            <div className="flex flex-wrap gap-2 border-t border-line pt-4">
              <Badge>{status.rag.documents.toLocaleString()} documents</Badge>
              <Badge>{status.rag.chunks.toLocaleString()} passages</Badge>
              <Badge tone={status.rag.embedded ? "good" : "neutral"}>{status.rag.embedded.toLocaleString()} with vectors</Badge>
              <Badge tone={status.rag.nativeVectorSearch ? "good" : "warn"}>{status.rag.nativeVectorSearch ? "sqlite-vec active" : "sqlite-vec unavailable, using built-in search"}</Badge>
            </div>
          )}
          <p className="text-[13px] leading-relaxed text-muted">If the embedding model is unavailable, retrieval quietly falls back to keyword matching, so analyses keep working.</p>
        </Card>
      </Section>

      <Section icon={<Plug className="size-4" />} title="MCP" body="Model Context Protocol connects Career Lens to other tools, in both directions.">
        <Card className="p-5">
          <Eyebrow>Give agents more tools</Eyebrow>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Add MCP servers and the Resume Analyst and Company Researcher can call their tools during a run. A GitHub server, for example, lets your repositories count as skill evidence.
          </p>
          <div className="mt-4 space-y-3">
            <AnimatePresence initial={false}>
              {draft.mcpServers.map((server, index) => {
                const result = mcpTests[server.id];
                return (
                  <motion.div key={server.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} className="rounded-xl border border-line bg-surface-2/50 p-3.5">
                    <div className="grid gap-2.5 sm:grid-cols-[1fr_130px]">
                      <Input value={server.name} placeholder="Name, for example github" aria-label="Server name" onChange={(e) => update((s) => void (s.mcpServers[index].name = e.target.value))} />
                      <Select value={server.transport} aria-label="Transport" onChange={(e) => update((s) => void (s.mcpServers[index].transport = e.target.value as McpServerConfig["transport"]))}>
                        <option value="stdio">Command</option>
                        <option value="http">HTTP URL</option>
                      </Select>
                    </div>
                    {server.transport === "stdio" ? (
                      <Input
                        value={[server.command ?? "", ...(server.args ?? [])].join(" ").trimStart()}
                        placeholder="npx -y @modelcontextprotocol/server-github"
                        aria-label="Command"
                        spellCheck={false}
                        className="mt-2.5 font-mono text-[13px]"
                        onChange={(e) =>
                          update((s) => {
                            const parts = e.target.value.split(/\s+/);
                            s.mcpServers[index].command = parts[0] ?? "";
                            s.mcpServers[index].args = parts.slice(1);
                          })
                        }
                      />
                    ) : (
                      <Input value={server.url ?? ""} placeholder="https://example.com/mcp" aria-label="Server URL" spellCheck={false} className="mt-2.5 font-mono text-[13px]" onChange={(e) => update((s) => void (s.mcpServers[index].url = e.target.value))} />
                    )}
                    <div className="mt-3 flex flex-wrap items-center gap-2.5">
                      <Switch label="Enabled" checked={server.enabled} onChange={(v) => update((s) => void (s.mcpServers[index].enabled = v))} />
                      <span className="text-[13px] text-muted">{server.enabled ? "Enabled" : "Disabled"}</span>
                      <div className="ml-auto flex gap-1.5">
                        <Button size="sm" onClick={() => testMcp(server)} loading={result?.state === "busy"}>
                          Test
                        </Button>
                        <Button size="sm" variant="ghost" aria-label="Remove server" onClick={() => update((s) => void s.mcpServers.splice(index, 1))}>
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                    {result?.message && <p className={cn("mt-2.5 text-[13px] leading-relaxed break-words", result.state === "ok" ? "text-good" : "text-bad")}>{result.message}</p>}
                  </motion.div>
                );
              })}
            </AnimatePresence>
            <Button
              size="sm"
              onClick={() => update((s) => void s.mcpServers.push({ id: Math.random().toString(36).slice(2, 10), name: "", transport: "stdio", command: "", args: [], enabled: true }))}
            >
              <Plus className="size-3.5" /> Add server
            </Button>
          </div>
        </Card>

        <Card className="p-5">
          <Eyebrow>Use Career Lens from other apps</Eyebrow>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Career Lens is also an MCP server. Add this to an MCP client such as Claude Desktop to search, read pages, query your research and run analyses from there.
          </p>
          <div className="relative mt-4">
            <pre className="scroll-thin overflow-x-auto rounded-xl bg-surface-2 p-4 font-mono text-[12px] leading-relaxed">{mcpSnippet}</pre>
            <Button
              size="sm"
              className="absolute top-2.5 right-2.5"
              onClick={() => navigator.clipboard.writeText(mcpSnippet).then(() => toast("Copied to clipboard."))}
            >
              <Copy className="size-3.5" /> Copy
            </Button>
          </div>
          <p className="mt-3 text-[13px] text-muted">
            Tools: <span className="font-mono text-[12px]">google_search, fetch_page, search_research, get_resume, list_analyses, get_report, analyze_job</span>
          </p>
        </Card>
      </Section>

      <AnimatePresence>
        {dirty && (
          <motion.div initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} className="fixed inset-x-0 bottom-20 z-30 flex justify-center px-4 md:bottom-6">
            <div className="flex items-center gap-3 rounded-full border border-line bg-surface py-2 pr-2 pl-5 shadow-2xl">
              <span className="text-sm text-muted">Unsaved changes</span>
              <Button size="sm" variant="ghost" onClick={() => setDraft(saved)}>
                Discard
              </Button>
              <Button size="sm" variant="primary" loading={saving} onClick={save}>
                Save settings
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
