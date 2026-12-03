/**
 * Small text helpers shared by the HTML/XML-reading adapters (iCIMS, Clinch,
 * Avature, Jibe). Kept dependency-free on purpose: these pages are parsed with
 * a handful of anchored regexes, not a DOM, so every adapter stays a pure
 * string -> Posting[] function that a fixture can unit-test.
 */

export const USER_AGENT = "Mozilla/5.0 (compatible; job-opening-monitor)";

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "'",
  lsquo: "'",
  ldquo: '"',
  rdquo: '"',
  ndash: "-",
  mdash: "-",
  hellip: "...",
};

/** Decode the HTML entities these boards actually emit (named + numeric). */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 ? String.fromCodePoint(n) : m;
    }
    return NAMED[code.toLowerCase()] ?? m;
  });
}

/** Strip markup down to single-spaced plain text. */
export function plainText(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

/** Await a pause between page requests (crawl-delay / politeness). */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** GET a URL as text with the monitor's User-Agent and a hard timeout. */
export async function getText(url: string, label: string, accept = "text/html"): Promise<string> {
  const res = await fetch(url, {
    headers: { Accept: accept, "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(25_000),
  });
  // 200 only: an AWS WAF challenge answers 202 with a JS interstitial, and
  // parsing that as "a page with no jobs" would hide the block.
  if (res.status !== 200) throw new Error(`${label} HTTP ${res.status}${res.status === 202 ? " (bot challenge)" : ""}`);
  return res.text();
}

/**
 * Parse `<url><loc>…</loc><lastmod>…</lastmod></url>` pairs out of a sitemap.
 * A missing lastmod comes back as "" — callers decide what that means.
 */
export function parseSitemap(xml: string): { loc: string; lastmod: string }[] {
  const out: { loc: string; lastmod: string }[] = [];
  const re = /<url>([\s\S]*?)<\/url>/g;
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    const loc = /<loc>([^<]+)<\/loc>/.exec(m[1])?.[1]?.trim();
    if (!loc) continue;
    const lastmod = /<lastmod>([^<]+)<\/lastmod>/.exec(m[1])?.[1]?.trim() ?? "";
    out.push({ loc: decodeEntities(loc), lastmod });
  }
  return out;
}
