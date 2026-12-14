import { z } from "zod";
import { getSettings, type ProviderConfig, type ProviderId, type Settings } from "../settings";

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

export type ChatOptions = {
  temperature?: number;
  /** Ask the provider for a JSON object. A JSON schema is used natively where supported. */
  json?: boolean;
  jsonSchema?: unknown;
  signal?: AbortSignal;
  /** Override the configured provider, used by "test connection". */
  provider?: ProviderId;
  config?: ProviderConfig;
};

const REQUEST_TIMEOUT_MS = 15 * 60 * 1000;

export class LLMError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message);
    this.name = "LLMError";
  }
}

function resolve(opts: ChatOptions, settings: Settings) {
  const provider = opts.provider ?? settings.provider;
  const config = opts.config ?? settings.providers[provider];
  const baseUrl = config.baseUrl.replace(/\/+$/, "");
  return { provider, config: { ...config, baseUrl } };
}

function friendlyNetworkError(provider: ProviderId, baseUrl: string, err: unknown): LLMError {
  const msg = err instanceof Error ? err.message : String(err);
  if (err instanceof Error && err.name === "AbortError") return new LLMError("The request was cancelled.");
  if (provider === "ollama") {
    return new LLMError(
      `Could not reach Ollama at ${baseUrl}. Make sure Ollama is running ("ollama serve") and the model is pulled. (${msg})`,
    );
  }
  return new LLMError(`Could not reach ${baseUrl}. (${msg})`);
}

async function readError(res: Response): Promise<string> {
  const text = await res.text().catch(() => "");
  try {
    const j = JSON.parse(text);
    return j?.error?.message ?? j?.error ?? j?.message ?? text.slice(0, 400);
  } catch {
    return text.slice(0, 400) || res.statusText;
  }
}

function signalFor(opts: ChatOptions): AbortSignal {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  return opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
}

/** Split a byte stream into lines. */
async function* lines(res: Response): AsyncGenerator<string> {
  if (!res.body) return;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, idx).replace(/\r$/, "");
      buffer = buffer.slice(idx + 1);
      if (line) yield line;
    }
  }
  if (buffer.trim()) yield buffer.trim();
}

// ---------------------------------------------------------------- Ollama

async function* ollamaStream(messages: ChatMessage[], opts: ChatOptions, cfg: ProviderConfig, settings: Settings) {
  const body = (format: unknown) => ({
    model: cfg.model,
    messages,
    stream: true,
    ...(format ? { format } : {}),
    options: {
      temperature: opts.temperature ?? settings.generation.temperature,
      num_ctx: settings.generation.contextWindow,
    },
  });
  const send = (format: unknown) =>
    fetch(`${cfg.baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body(format)),
      signal: signalFor(opts),
    });
  let res: Response;
  try {
    res = await send(opts.jsonSchema ?? (opts.json ? "json" : undefined));
    // Older Ollama builds reject schema objects. Plain JSON mode works everywhere.
    if (res.status === 400 && opts.jsonSchema) res = await send("json");
  } catch (err) {
    throw friendlyNetworkError("ollama", cfg.baseUrl, err);
  }
  if (!res.ok) {
    const detail = await readError(res);
    if (res.status === 404) {
      throw new LLMError(`Ollama does not have the model "${cfg.model}". Run: ollama pull ${cfg.model}`, 404);
    }
    throw new LLMError(`Ollama error (${res.status}): ${detail}`, res.status);
  }
  for await (const line of lines(res)) {
    let j: { message?: { content?: string }; error?: string };
    try {
      j = JSON.parse(line);
    } catch {
      continue;
    }
    if (j.error) throw new LLMError(`Ollama error: ${j.error}`);
    if (j.message?.content) yield j.message.content;
  }
}

// ------------------------------------------------- OpenAI-compatible APIs

async function openaiRequest(
  messages: ChatMessage[],
  opts: ChatOptions,
  provider: ProviderId,
  cfg: ProviderConfig,
  settings: Settings,
  stream: boolean,
): Promise<Response> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
  const body: Record<string, unknown> = {
    model: cfg.model,
    messages,
    stream,
    temperature: opts.temperature ?? settings.generation.temperature,
  };
  if (opts.json) body.response_format = { type: "json_object" };
  // Some models reject optional parameters. Drop whichever one the API complains about and retry.
  for (let attempt = 0; attempt < 3; attempt++) {
    let res: Response;
    try {
      res = await fetch(`${cfg.baseUrl}/chat/completions`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: signalFor(opts),
      });
    } catch (err) {
      throw friendlyNetworkError(provider, cfg.baseUrl, err);
    }
    if (res.ok) return res;
    const detail = await readError(res);
    if (res.status === 400 && /temperature/i.test(detail) && "temperature" in body) {
      delete body.temperature;
      continue;
    }
    if (res.status === 400 && /response_format|json_object/i.test(detail) && "response_format" in body) {
      delete body.response_format;
      continue;
    }
    if (res.status === 401 || res.status === 403) {
      throw new LLMError(`The API key was rejected (${res.status}). Check it in Settings.`, res.status);
    }
    throw new LLMError(`Model API error (${res.status}): ${detail}`, res.status);
  }
  throw new LLMError("The model API kept rejecting the request.");
}

async function* openaiStream(
  messages: ChatMessage[],
  opts: ChatOptions,
  provider: ProviderId,
  cfg: ProviderConfig,
  settings: Settings,
) {
  const res = await openaiRequest(messages, opts, provider, cfg, settings, true);
  for await (const line of lines(res)) {
    if (!line.startsWith("data:")) continue;
    const data = line.slice(5).trim();
    if (data === "[DONE]") break;
    try {
      const j = JSON.parse(data);
      const delta = j.choices?.[0]?.delta?.content;
      if (typeof delta === "string" && delta) yield delta;
    } catch {
      // keep-alive or partial line
    }
  }
}

// -------------------------------------------------------------- Anthropic

async function* anthropicStream(messages: ChatMessage[], opts: ChatOptions, cfg: ProviderConfig, settings: Settings) {
  const system = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n\n");
  const body: Record<string, unknown> = {
    model: cfg.model,
    max_tokens: 8192,
    stream: true,
    ...(system ? { system } : {}),
    messages: messages.filter((m) => m.role !== "system"),
    temperature: opts.temperature ?? settings.generation.temperature,
  };
  let res: Response | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      res = await fetch(`${cfg.baseUrl}/v1/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": cfg.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify(body),
        signal: signalFor(opts),
      });
    } catch (err) {
      throw friendlyNetworkError("anthropic", cfg.baseUrl, err);
    }
    if (res.ok) break;
    const detail = await readError(res);
    if (res.status === 400 && /temperature/i.test(detail) && "temperature" in body) {
      delete body.temperature;
      continue;
    }
    if (res.status === 401 || res.status === 403) {
      throw new LLMError(`The API key was rejected (${res.status}). Check it in Settings.`, res.status);
    }
    throw new LLMError(`Anthropic API error (${res.status}): ${detail}`, res.status);
  }
  if (!res?.ok) throw new LLMError("The Anthropic API kept rejecting the request.");
  for await (const line of lines(res)) {
    if (!line.startsWith("data:")) continue;
    try {
      const j = JSON.parse(line.slice(5).trim());
      if (j.type === "content_block_delta" && j.delta?.type === "text_delta") yield j.delta.text as string;
      if (j.type === "error") throw new LLMError(`Anthropic API error: ${j.error?.message ?? "unknown"}`);
    } catch (err) {
      if (err instanceof LLMError) throw err;
    }
  }
}

// ------------------------------------------------------------- Public API

export async function* streamChat(messages: ChatMessage[], opts: ChatOptions = {}): AsyncGenerator<string> {
  const settings = getSettings();
  const { provider, config } = resolve(opts, settings);
  if (!config.model) throw new LLMError("No model is selected. Pick one in Settings.");
  if (provider === "ollama") yield* ollamaStream(messages, opts, config, settings);
  else if (provider === "anthropic") yield* anthropicStream(messages, opts, config, settings);
  else yield* openaiStream(messages, opts, provider, config, settings);
}

/** Remove reasoning blocks that some local models emit before their answer. */
export function stripThinking(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^[\s\S]*?<\/think>/i, "")
    .trim();
}

export async function chat(messages: ChatMessage[], opts: ChatOptions = {}): Promise<string> {
  let out = "";
  for await (const piece of streamChat(messages, opts)) out += piece;
  return stripThinking(out);
}

export async function listModels(provider: ProviderId, cfg: ProviderConfig): Promise<string[]> {
  const baseUrl = cfg.baseUrl.replace(/\/+$/, "");
  const signal = AbortSignal.timeout(15000);
  try {
    if (provider === "ollama") {
      const res = await fetch(`${baseUrl}/api/tags`, { signal });
      if (!res.ok) throw new LLMError(`Ollama error (${res.status})`, res.status);
      const j = (await res.json()) as { models?: { name: string }[] };
      return (j.models ?? [])
        .map((m) => m.name)
        .filter((name) => !/embed|bge-|minilm/i.test(name))
        .sort();
    }
    if (provider === "anthropic") {
      const res = await fetch(`${baseUrl}/v1/models?limit=100`, {
        headers: { "x-api-key": cfg.apiKey, "anthropic-version": "2023-06-01" },
        signal,
      });
      if (!res.ok) throw new LLMError(await readError(res), res.status);
      const j = (await res.json()) as { data?: { id: string }[] };
      return (j.data ?? []).map((m) => m.id);
    }
    const headers: Record<string, string> = {};
    if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
    const res = await fetch(`${baseUrl}/models`, { headers, signal });
    if (!res.ok) throw new LLMError(await readError(res), res.status);
    const j = (await res.json()) as { data?: { id: string }[] };
    return (j.data ?? [])
      .map((m) => m.id.replace(/^models\//, ""))
      .filter((id) => !/embed|whisper|tts|dall-e|image|audio|moderation|realtime|transcribe/i.test(id))
      .sort();
  } catch (err) {
    if (err instanceof LLMError) throw err;
    throw friendlyNetworkError(provider, baseUrl, err);
  }
}

// ---------------------------------------------------------- Structured output

function extractJSON(text: string): unknown {
  const cleaned = stripThinking(text)
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    // fall through to brace matching
  }
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
  throw new Error("No JSON object found in the response.");
}

export type JSONRequest<T> = {
  schema: z.ZodType<T>;
  system: string;
  prompt: string;
  signal?: AbortSignal;
  temperature?: number;
};

/**
 * Ask the model for an object matching a zod schema. Uses the provider's JSON
 * mode where it exists, validates the result, and feeds validation errors back
 * to the model for up to two repair attempts.
 */
export async function generateJSON<T>(req: JSONRequest<T>): Promise<T> {
  const jsonSchema = z.toJSONSchema(req.schema, { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
  delete jsonSchema.$schema;
  const messages: ChatMessage[] = [
    {
      role: "system",
      content:
        `${req.system}\n\nReply with one JSON object and nothing else. No markdown fences, no commentary.\n` +
        `The object must follow this JSON schema:\n${JSON.stringify(jsonSchema)}`,
    },
    { role: "user", content: req.prompt },
  ];
  let lastError = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    const raw = await chat(messages, {
      json: true,
      jsonSchema,
      signal: req.signal,
      temperature: req.temperature,
    });
    try {
      const parsed = req.schema.safeParse(extractJSON(raw));
      if (parsed.success) return parsed.data;
      lastError = z.prettifyError(parsed.error).slice(0, 800);
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    messages.push({ role: "assistant", content: raw.slice(0, 6000) });
    messages.push({
      role: "user",
      content: `That reply was not valid. Problem: ${lastError}\nSend the corrected JSON object only.`,
    });
  }
  throw new LLMError(`The model did not return valid structured output after 3 attempts. Last problem: ${lastError}`);
}

// ------------------------------------------------------------- Embeddings

let embedWarned = false;

/** Embed texts with the configured embedding model. Returns null when embeddings are unavailable. */
export async function embed(texts: string[]): Promise<{ vectors: number[][]; model: string } | null> {
  const settings = getSettings();
  const { provider, model } = settings.embeddings;
  if (provider === "none" || !model || texts.length === 0) return null;
  try {
    const vectors: number[][] = [];
    const batchSize = 24;
    for (let i = 0; i < texts.length; i += batchSize) {
      const batch = texts.slice(i, i + batchSize).map((t) => t.slice(0, 6000));
      if (provider === "ollama") {
        const base = settings.providers.ollama.baseUrl.replace(/\/+$/, "");
        const res = await fetch(`${base}/api/embed`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model, input: batch }),
          signal: AbortSignal.timeout(120000),
        });
        if (!res.ok) throw new Error(`Ollama embeddings ${res.status}: ${await readError(res)}`);
        const j = (await res.json()) as { embeddings: number[][] };
        vectors.push(...j.embeddings);
      } else {
        const cfg = settings.providers.openai;
        const res = await fetch(`${cfg.baseUrl.replace(/\/+$/, "")}/embeddings`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
          body: JSON.stringify({ model, input: batch }),
          signal: AbortSignal.timeout(120000),
        });
        if (!res.ok) throw new Error(`OpenAI embeddings ${res.status}: ${await readError(res)}`);
        const j = (await res.json()) as { data: { embedding: number[] }[] };
        vectors.push(...j.data.map((d) => d.embedding));
      }
    }
    if (vectors.length !== texts.length) throw new Error("Embedding count mismatch");
    embedWarned = false;
    return { vectors, model: `${provider}:${model}` };
  } catch (err) {
    if (!embedWarned) {
      console.warn("[career-lens] Embeddings unavailable, using keyword retrieval instead:", err instanceof Error ? err.message : err);
      embedWarned = true;
    }
    return null;
  }
}
