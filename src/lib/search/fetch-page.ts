import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import { withPage } from "./browser";

export type FetchedPage = { url: string; title: string; text: string; via: "http" | "browser" };

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const MAX_CHARS = 24000;

function tidy(text: string): string {
  return text
    .replace(/\r/g, "")
    .replace(/[ \t ]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim()
    .slice(0, MAX_CHARS);
}

// Bot checks and block pages are not content. Treat them as a failed read.
const CHALLENGE = /^(just a moment|attention required|access denied|are you a robot|verify(ing)? you are human|security check|pardon our interruption|403 forbidden|error 1\d{3})/i;
const isChallenge = (page: { title: string; text: string }) =>
  CHALLENGE.test(page.title.trim()) || (page.text.length < 1500 && /enable javascript and cookies|verify you are human|unusual traffic|captcha/i.test(page.text));

export function htmlToText(html: string): { title: string; text: string } {
  const { document } = parseHTML(html);
  const pageTitle = (document.querySelector("title")?.textContent || "").trim();
  let text = "";
  let title = pageTitle;
  try {
    // Readability mutates the DOM, so give it its own copy.
    const article = new Readability(parseHTML(html).document as unknown as Document).parse();
    if (article?.textContent) {
      text = article.textContent;
      title = article.title || pageTitle;
    }
  } catch {
    // fall back to the body text below
  }
  if (text.trim().length < 300) {
    document.querySelectorAll("script, style, noscript, svg, nav, footer, header, iframe").forEach((el: Element) => el.remove());
    const body = (document.querySelector("main") || document.body) as unknown as { textContent?: string } | null;
    const fallback = body?.textContent || "";
    if (fallback.trim().length > text.trim().length) text = fallback;
  }
  return { title, text: tidy(text) };
}

async function fetchHttp(url: string): Promise<FetchedPage | null> {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8", "Accept-Language": "en-US,en;q=0.9" },
    redirect: "follow",
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) return null;
  const type = res.headers.get("content-type") || "";
  if (type.includes("application/pdf")) {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(await res.arrayBuffer()));
    const { text } = await extractText(pdf, { mergePages: true });
    return { url: res.url || url, title: url.split("/").pop() || "PDF", text: tidy(text), via: "http" };
  }
  if (!type.includes("html") && !type.includes("text")) return null;
  const html = (await res.text()).slice(0, 3_000_000);
  const { title, text } = htmlToText(html);
  return { url: res.url || url, title, text, via: "http" };
}

async function fetchBrowser(url: string): Promise<FetchedPage | null> {
  return withPage(async (page) => {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 25000 });
    await page.waitForTimeout(1800);
    const html = await page.content();
    const parsed = htmlToText(html);
    let text = parsed.text;
    if (text.length < 300) {
      text = tidy(await page.evaluate(() => document.body?.innerText || ""));
    }
    return { url: page.url(), title: parsed.title || (await page.title()), text, via: "browser" as const };
  });
}

/** Fetch a page as readable text. Plain HTTP first, then a real browser for pages that need JavaScript. */
export async function fetchPage(url: string, opts: { allowBrowser?: boolean } = {}): Promise<FetchedPage> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("That does not look like a valid URL.");
  }
  if (!/^https?:$/.test(parsed.protocol)) throw new Error("Only http and https links are supported.");

  let page: FetchedPage | null = null;
  try {
    page = await fetchHttp(url);
  } catch {
    page = null;
  }
  if (page && isChallenge(page)) page = null;
  if ((!page || page.text.length < 400) && opts.allowBrowser !== false) {
    try {
      const rendered = await fetchBrowser(url);
      if (rendered && !isChallenge(rendered) && rendered.text.length > (page?.text.length ?? 0)) page = rendered;
    } catch {
      // keep whatever the plain request gave us
    }
  }
  if (!page || page.text.length < 80) {
    throw new Error("Could not read that page. It may block automated access or require a login.");
  }
  return page;
}
