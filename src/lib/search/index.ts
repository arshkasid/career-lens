import { parseHTML } from "linkedom";
import { db, parseJSON } from "../db";
import { getSettings } from "../settings";
import type { Page } from "playwright";
import { withPage } from "./browser";

export type SearchResult = { title: string; url: string; snippet: string };
export type SearchResponse = { query: string; engine: "google" | "duckduckgo"; results: SearchResult[]; cached: boolean; note?: string };

const CACHE_TTL_MS = 3 * 24 * 60 * 60 * 1000;

class BlockedError extends Error {}

type Globals = { __clSearchQueue?: Promise<unknown>; __clLastGoogle?: number };
const g = globalThis as unknown as Globals;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Searches run one at a time, with a human-like pause between Google queries. */
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = (g.__clSearchQueue ?? Promise.resolve()).then(task, task);
  g.__clSearchQueue = run.catch(() => {});
  return run;
}

function cleanResults(results: SearchResult[], limit: number): SearchResult[] {
  const seen = new Set<string>();
  const out: SearchResult[] = [];
  for (const r of results) {
    if (!/^https?:\/\//i.test(r.url)) continue;
    let host = "";
    try {
      host = new URL(r.url).hostname;
    } catch {
      continue;
    }
    if (isGoogleHost(host) || host.endsWith("duckduckgo.com")) continue;
    const key = r.url.replace(/[#?].*$/, "").replace(/\/$/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      title: r.title.replace(/\s+/g, " ").trim().slice(0, 200),
      url: r.url,
      snippet: r.snippet.replace(/\s+/g, " ").trim().slice(0, 400),
    });
    if (out.length >= limit) break;
  }
  return out;
}

const isGoogleHost = (host: string) => /(^|\.)google\.[a-z.]+$/.test(host);

/**
 * Result links are usually direct. Sometimes Google wraps them in a redirect,
 * either with the target in a query parameter or as an opaque token that has
 * to be followed one step to reveal the destination.
 */
async function resolveGoogleLink(page: Page, href: string, cite: string): Promise<string | null> {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  // A shortened address ("example.com/some-pa...") is display text, not a link.
  const usable = (candidate: string) => /^https?:\/\//i.test(candidate) && !/\.\.\.|…/.test(candidate);
  if (!isGoogleHost(url.hostname)) return usable(href) ? href : url.origin;
  if (url.pathname === "/search") return null;
  for (const key of ["q", "url", "adurl"]) {
    const target = url.searchParams.get(key);
    if (target && usable(target)) return target;
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await page.context().request.get(href, { maxRedirects: 0, timeout: 8000 });
      const location = response.headers()["location"];
      if (location && usable(location) && !isGoogleHost(new URL(location).hostname)) return location;
      if (response.status() !== 429 && response.status() < 500) break;
    } catch {
      // try once more, then fall back to the address printed under the result title
    }
    await sleep(700 * (attempt + 1));
  }
  // Last resort: rebuild the address from the breadcrumb, e.g. "https://stripe.com › docs › api".
  const parts = cite.split("›").map((p) => p.trim()).filter(Boolean);
  if (parts.length && /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(parts[0])) {
    const origin = /^https?:/i.test(parts[0]) ? parts[0] : `https://${parts[0]}`;
    const path = parts.slice(1);
    return path.length && path.every((p) => /^[\w.~%-]+$/.test(p) && !p.includes("..")) ? `${origin}/${path.join("/")}` : origin;
  }
  return null;
}

async function googleSearch(query: string, limit: number): Promise<SearchResult[]> {
  const wait = 1500 + Math.random() * 2000 - (Date.now() - (g.__clLastGoogle ?? 0));
  if (wait > 0) await sleep(wait);
  try {
    return await withPage(async (page) => {
      const url = `https://www.google.com/search?q=${encodeURIComponent(query)}&hl=en&num=${Math.min(limit + 4, 20)}`;
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });

      // Cookie consent wall (shown in some regions on a fresh profile).
      if (page.url().includes("consent.google")) {
        const button = page.locator('button:has-text("Reject all"), button:has-text("Accept all"), form button').first();
        await button.click({ timeout: 5000 }).catch(() => {});
        await page.waitForLoadState("domcontentloaded").catch(() => {});
      }

      const isBlocked = async () =>
        page.url().includes("/sorry/") ||
        (await page.locator("#captcha-form, iframe[src*='recaptcha']").count().catch(() => 0)) > 0;

      if (await isBlocked()) {
        // With a visible browser window the user can solve the check themselves.
        if (!getSettings().search.headless) {
          const deadline = Date.now() + 120000;
          while (Date.now() < deadline && (await isBlocked())) await sleep(1500);
        }
        if (await isBlocked()) throw new BlockedError("Google asked for a CAPTCHA.");
      }

      await page.waitForSelector("a h3", { timeout: 10000 }).catch(() => {});
      // Google sometimes reloads the page once right after it appears. Let it settle.
      await page.waitForLoadState("load", { timeout: 5000 }).catch(() => {});
      const scrape = () =>
        page.evaluate(() => {
          const out: { title: string; url: string; snippet: string; cite: string }[] = [];
          document.querySelectorAll("a h3").forEach((h3) => {
            const a = h3.closest("a") as HTMLAnchorElement | null;
            if (!a || !a.href) return;
            const title = (h3.textContent || "").trim();
            let box: HTMLElement | null = a.parentElement;
            // Walk up to the block that holds the whole result, snippet included.
            for (let i = 0; i < 6 && box; i++) {
              if ((box.innerText || "").length > title.length + 80) break;
              box = box.parentElement;
            }
            const snippet = (box?.innerText || "")
              .split("\n")
              .map((l) => l.trim())
              .filter((l) => l && l !== title && !l.includes("›") && !/^https?:\/\//.test(l) && l.length > 30)
              .join(" ");
            const cite = (box?.querySelector("cite")?.textContent || a.querySelector("cite")?.textContent || "").trim();
            out.push({ title, url: a.href, snippet, cite });
          });
          return out;
        });
      const scraped = await scrape().catch(async () => {
        await page.waitForTimeout(1200);
        return scrape();
      });
      // Resolve wrapped links one at a time. A burst of requests gets throttled.
      const wanted = scraped.slice(0, limit + 2);
      const results: SearchResult[] = [];
      let next = 0;
      const worker = async () => {
        while (next < wanted.length) {
          const i = next++;
          const url = await resolveGoogleLink(page, wanted[i].url, wanted[i].cite);
          if (url) results[i] = { title: wanted[i].title, url, snippet: wanted[i].snippet };
        }
      };
      await worker();
      if (results.length === 0 && (await isBlocked())) throw new BlockedError("Google blocked the request.");
      return results.filter(Boolean);
    });
  } finally {
    g.__clLastGoogle = Date.now();
  }
}

function parseDuckDuckGo(html: string): SearchResult[] {
  const { document } = parseHTML(html);
  const out: SearchResult[] = [];
  document.querySelectorAll(".result").forEach((el: Element) => {
    const a = el.querySelector("a.result__a");
    if (!a) return;
    let href = a.getAttribute("href") || "";
    const m = href.match(/[?&]uddg=([^&]+)/);
    if (m) href = decodeURIComponent(m[1]);
    if (href.startsWith("//")) href = `https:${href}`;
    out.push({
      title: a.textContent || "",
      url: href,
      snippet: el.querySelector(".result__snippet")?.textContent || "",
    });
  });
  return out;
}

async function duckDuckGoSearch(query: string): Promise<SearchResult[]> {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(15000),
    });
    if (res.ok) {
      const results = parseDuckDuckGo(await res.text());
      if (results.length) return results;
    }
  } catch {
    // fall through to the browser
  }
  return withPage(async (page) => {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
    return parseDuckDuckGo(await page.content());
  });
}

export async function webSearch(query: string, opts: { limit?: number; fresh?: boolean } = {}): Promise<SearchResponse> {
  const settings = getSettings().search;
  const limit = opts.limit ?? settings.resultsPerQuery;
  const q = query.replace(/\s+/g, " ").trim().slice(0, 300);
  if (!q) return { query: q, engine: settings.engine, results: [], cached: false };

  if (!opts.fresh) {
    const row = db().prepare("SELECT engine, results, ts FROM search_cache WHERE query=?").get(q.toLowerCase()) as
      | { engine: "google" | "duckduckgo"; results: string; ts: number }
      | undefined;
    if (row && Date.now() - row.ts < CACHE_TTL_MS) {
      const results = parseJSON<SearchResult[]>(row.results, []);
      if (results.length) return { query: q, engine: row.engine, results: results.slice(0, limit), cached: true };
    }
  }

  return enqueue(async () => {
    const order: ("google" | "duckduckgo")[] =
      settings.engine === "google"
        ? settings.fallback
          ? ["google", "duckduckgo"]
          : ["google"]
        : settings.fallback
          ? ["duckduckgo", "google"]
          : ["duckduckgo"];
    let note: string | undefined;
    let lastError: unknown;
    for (const engine of order) {
      try {
        const raw = engine === "google" ? await googleSearch(q, limit) : await duckDuckGoSearch(q);
        const results = cleanResults(raw, limit);
        if (results.length === 0) {
          lastError = new Error(`${engine} returned no results`);
          note = `${engine === "google" ? "Google" : "DuckDuckGo"} returned nothing for this query.`;
          continue;
        }
        db()
          .prepare(
            "INSERT INTO search_cache(query, engine, results, ts) VALUES(?,?,?,?) ON CONFLICT(query) DO UPDATE SET engine=excluded.engine, results=excluded.results, ts=excluded.ts",
          )
          .run(q.toLowerCase(), engine, JSON.stringify(results), Date.now());
        return { query: q, engine, results, cached: false, note };
      } catch (err) {
        lastError = err;
        note =
          err instanceof BlockedError
            ? "Google asked for a CAPTCHA, so this query used the fallback engine."
            : `${engine === "google" ? "Google" : "DuckDuckGo"} failed: ${err instanceof Error ? err.message.split("\n")[0] : err}`;
      }
    }
    if (lastError instanceof Error && lastError.name === "BrowserUnavailableError") throw lastError;
    return { query: q, engine: order[order.length - 1], results: [], cached: false, note };
  });
}
