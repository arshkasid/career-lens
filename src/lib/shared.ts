// Types and constants shared by server and browser code. No server-only imports here.

export type ProviderId = "ollama" | "openai" | "anthropic" | "gemini" | "custom";

export type ProviderConfig = {
  baseUrl: string;
  apiKey: string;
  model: string;
};

export type McpServerConfig = {
  id: string;
  name: string;
  transport: "stdio" | "http";
  command?: string;
  args?: string[];
  url?: string;
  enabled: boolean;
};

export type Settings = {
  provider: ProviderId;
  providers: Record<ProviderId, ProviderConfig>;
  embeddings: {
    provider: "ollama" | "openai" | "none";
    model: string;
  };
  search: {
    engine: "google" | "duckduckgo";
    fallback: boolean;
    headless: boolean;
    resultsPerQuery: number;
    pagesPerAgent: number;
  };
  generation: {
    temperature: number;
    contextWindow: number;
    parallelAgents: "auto" | "on" | "off";
  };
  mcpServers: McpServerConfig[];
};

export const PROVIDER_META: Record<
  ProviderId,
  { label: string; needsKey: boolean; defaultBaseUrl: string; defaultModel: string; blurb: string }
> = {
  ollama: {
    label: "Ollama",
    needsKey: false,
    defaultBaseUrl: "http://localhost:11434",
    defaultModel: "llama3.1",
    blurb: "Runs on your machine. Free and private.",
  },
  openai: {
    label: "OpenAI",
    needsKey: true,
    defaultBaseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    blurb: "GPT models through the OpenAI API.",
  },
  anthropic: {
    label: "Anthropic",
    needsKey: true,
    defaultBaseUrl: "https://api.anthropic.com",
    defaultModel: "claude-sonnet-5-5",
    blurb: "Claude models through the Anthropic API.",
  },
  gemini: {
    label: "Google Gemini",
    needsKey: true,
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultModel: "gemini-2.5-flash",
    blurb: "Gemini models through Google AI Studio.",
  },
  custom: {
    label: "OpenAI-compatible",
    needsKey: false,
    defaultBaseUrl: "http://localhost:1234/v1",
    defaultModel: "",
    blurb: "LM Studio, vLLM, OpenRouter, Groq, or any compatible endpoint.",
  },
};

