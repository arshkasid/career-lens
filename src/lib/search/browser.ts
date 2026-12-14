import path from "node:path";
import fs from "node:fs";
import type { BrowserContext, Page } from "playwright";
import { DATA_DIR } from "../db";
import { getSettings } from "../settings";

type Globals = {
  __clBrowser?: { context: BrowserContext; headless: boolean } | null;
  __clBrowserStarting?: Promise<BrowserContext> | null;
  __clBrowserIdle?: NodeJS.Timeout;
};
const g = globalThis as unknown as Globals;

const IDLE_MS = 3 * 60 * 1000;

export class BrowserUnavailableError extends Error {
  constructor(detail: string) {
    super(
      `The built-in browser could not start. Run "npx playwright install chromium" in the project folder once, then try again. (${detail})`,
    );
    this.name = "BrowserUnavailableError";
  }
}

async function launch(headless: boolean): Promise<BrowserContext> {
  const { chromium } = await import("playwright");
  const profileDir = path.join(DATA_DIR, "browser-profile");
  fs.mkdirSync(profileDir, { recursive: true });
  const proxyUrl = process.env.CAREER_LENS_PROXY;
  try {
    const context = await chromium.launchPersistentContext(profileDir, {
      headless,
      executablePath: process.env.CAREER_LENS_CHROMIUM || undefined,
      viewport: { width: 1280, height: 900 },
      locale: "en-US",
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      args: ["--disable-blink-features=AutomationControlled", "--no-first-run", "--no-default-browser-check"],
      ignoreHTTPSErrors: !!proxyUrl,
      ...(proxyUrl ? { proxy: { server: proxyUrl } } : {}),
    });
    await context.addInitScript(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => undefined });
    });
    context.on("close", () => {
      if (g.__clBrowser?.context === context) g.__clBrowser = null;
    });
    return context;
  } catch (err) {
    throw new BrowserUnavailableError(err instanceof Error ? err.message.split("\n")[0] : String(err));
  }
}

function touch() {
  if (g.__clBrowserIdle) clearTimeout(g.__clBrowserIdle);
  g.__clBrowserIdle = setTimeout(() => {
    void closeBrowser();
  }, IDLE_MS);
  g.__clBrowserIdle.unref?.();
}

/** One shared browser profile, started on demand and closed after a few idle minutes. */
export async function getContext(): Promise<BrowserContext> {
  const headless = getSettings().search.headless;
  if (g.__clBrowser && g.__clBrowser.headless !== headless) await closeBrowser();
  touch();
  if (g.__clBrowser) return g.__clBrowser.context;
  if (!g.__clBrowserStarting) {
    g.__clBrowserStarting = launch(headless)
      .then((context) => {
        g.__clBrowser = { context, headless };
        return context;
      })
      .finally(() => {
        g.__clBrowserStarting = null;
      });
  }
  return g.__clBrowserStarting;
}

export async function withPage<T>(fn: (page: Page) => Promise<T>): Promise<T> {
  const context = await getContext();
  const page = await context.newPage();
  try {
    return await fn(page);
  } finally {
    touch();
    await page.close().catch(() => {});
  }
}

export async function closeBrowser(): Promise<void> {
  const current = g.__clBrowser;
  g.__clBrowser = null;
  if (current) await current.context.close().catch(() => {});
}
