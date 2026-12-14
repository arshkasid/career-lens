import { db, parseJSON } from "./db";

import { PROVIDER_META, type ProviderConfig, type ProviderId, type Settings } from "./shared";
export * from "./shared";

export function defaultSettings(): Settings {
  const providers = {} as Record<ProviderId, ProviderConfig>;
  for (const id of Object.keys(PROVIDER_META) as ProviderId[]) {
    providers[id] = {
      baseUrl: PROVIDER_META[id].defaultBaseUrl,
      apiKey: "",
      model: PROVIDER_META[id].defaultModel,
    };
  }
  return {
    provider: "ollama",
    providers,
    embeddings: { provider: "ollama", model: "nomic-embed-text" },
    search: { engine: "google", fallback: true, headless: true, resultsPerQuery: 6, pagesPerAgent: 4 },
    generation: { temperature: 0.3, contextWindow: 8192, parallelAgents: "auto" },
    mcpServers: [],
  };
}

export function getSettings(): Settings {
  const row = db().prepare("SELECT value FROM settings WHERE key='app'").get() as { value: string } | undefined;
  const base = defaultSettings();
  const saved = parseJSON<Partial<Settings>>(row?.value, {});
  const merged: Settings = {
    ...base,
    ...saved,
    providers: { ...base.providers },
    embeddings: { ...base.embeddings, ...(saved.embeddings ?? {}) },
    search: { ...base.search, ...(saved.search ?? {}) },
    generation: { ...base.generation, ...(saved.generation ?? {}) },
    mcpServers: saved.mcpServers ?? [],
  };
  for (const id of Object.keys(base.providers) as ProviderId[]) {
    merged.providers[id] = { ...base.providers[id], ...(saved.providers?.[id] ?? {}) };
  }
  if (!(merged.provider in PROVIDER_META)) merged.provider = "ollama";
  return merged;
}

export function saveSettings(next: Settings): Settings {
  db()
    .prepare("INSERT INTO settings(key, value) VALUES('app', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .run(JSON.stringify(next));
  return getSettings();
}

const MASK = "••••••••";

/** Settings safe to send to the browser: keys are replaced by a mask. */
export function maskSettings(s: Settings): Settings {
  const copy: Settings = JSON.parse(JSON.stringify(s));
  for (const id of Object.keys(copy.providers) as ProviderId[]) {
    if (copy.providers[id].apiKey) copy.providers[id].apiKey = MASK;
  }
  return copy;
}

/** Merge a browser-submitted settings object, keeping stored keys where the mask was sent back. */
export function mergeIncoming(incoming: Settings): Settings {
  const current = getSettings();
  const next: Settings = { ...current, ...incoming, providers: { ...current.providers } };
  for (const id of Object.keys(current.providers) as ProviderId[]) {
    const inc = incoming.providers?.[id];
    if (!inc) continue;
    next.providers[id] = {
      baseUrl: (inc.baseUrl || PROVIDER_META[id].defaultBaseUrl).trim().replace(/\/+$/, ""),
      model: (inc.model ?? "").trim(),
      apiKey: inc.apiKey === MASK ? current.providers[id].apiKey : (inc.apiKey ?? "").trim(),
    };
  }
  return next;
}
