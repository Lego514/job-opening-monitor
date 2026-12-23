import { type CompanySource, type Posting } from "../types";
import { sleep } from "./html";
import { type JobDetail } from "./workday";

/**
 * PageUp career sites (e.g. University of Delaware at careers.udel.edu).
 *
 * Unlike every other adapter here, this one needs a real browser. PageUp itself
 * serves the job table as plain server-rendered HTML — but UD fronts it with an
 * AWS WAF challenge that answers a plain `fetch` with HTTP 202 and a 2KB
 * JavaScript proof-of-work page. No header combination gets past it; the
 * challenge has to actually run. So we drive headless Chromium, let it solve the
 * challenge, and then parse the HTML it ends up with.
 *
 * Playwright is imported dynamically so a missing or broken browser install
 * fails only this source (collectAll catches it) instead of the whole run.
 */

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

// The listing takes a page size; UD's full board is ~170 roles, so one generous
// page avoids pagination entirely (and one page load is one WAF challenge).
const PAGE_ITEMS = Number(process.env.PAGEUP_PAGE_ITEMS) || 500;
const NAV_TIMEOUT = 60_000;
const JOB_LINK = "a.job-link";
// How long a page the listing redirected to gets to show job links before the
// board counts as moved: a WAF challenge on a new path needs a few seconds.
const MOVED_GRACE_MS = 10_000;

/* ------------------------------------------------------------------ parsing */

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;|&rsquo;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function text(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

/**
 * Pure: turn a PageUp listing page's HTML into normalized Postings (unit-tested).
 *
 * Each row is `<a class="job-link" href="/en-us/job/{id}/{slug}">Title</a>`
 * followed by `<span class="location">`. We scan link-first and then look ahead
 * a bounded window for the location, so a row that omits a cell (some do) can't
 * swallow the next row's data.
 *
 * NOTE `postedOn` is deliberately left empty. The only date PageUp puts in the
 * listing is the *closing* date ("Closes: Sep 30 2026", often "Open until
 * filled"), and feeding that to postedDays() would read as a future posting and
 * corrupt the recency filter. Unknown age passes the filter, so UD roles reach
 * the alert path on their first sighting and the `seen` state stops repeats.
 */
export function normalizePageUp(c: CompanySource, html: string): Posting[] {
  const base = new URL(c.pageupUrl ?? "https://example.invalid").origin;
  const out: Posting[] = [];
  const linkRe = /<a[^>]*class="[^"]*job-link[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;

  for (let m = linkRe.exec(html); m; m = linkRe.exec(html)) {
    const href = m[1];
    const title = text(m[2]);
    if (!title) continue;

    // Look ahead only as far as the next job link, so a location-less row
    // doesn't inherit the following row's city.
    const rest = html.slice(m.index + m[0].length);
    const nextLink = rest.search(/<a[^>]*class="[^"]*job-link/);
    const window = nextLink === -1 ? rest : rest.slice(0, nextLink);
    const loc = /<span[^>]*class="[^"]*location[^"]*"[^>]*>([\s\S]*?)<\/span>/.exec(window);

    out.push({
      id: /\/job\/(\d+)/.exec(href)?.[1] ?? href,
      company: c.name,
      title,
      location: loc ? text(loc[1]) : "",
      url: href.startsWith("http") ? href : base + href,
      postedOn: "", // closing date only — see the note above
      pageupDetail: href.startsWith("http") ? href : base + href,
    });
  }
  return out;
}

/* ------------------------------------------------------------------ browser */

type Chromium = Awaited<typeof import("playwright")>["chromium"];
type LaunchedBrowser = Awaited<ReturnType<Chromium["launch"]>>;
type BrowserContext = Awaited<ReturnType<LaunchedBrowser["newContext"]>>;
type Page = Awaited<ReturnType<BrowserContext["newPage"]>>;
/** The part of a browser page `waitForListing` uses, so a test can stand in for it. */
export type ListingPage = Pick<Page, "url" | "waitForSelector" | "waitForURL">;

let session: { browser: LaunchedBrowser; context: BrowserContext } | null = null;

/** Launch once and reuse: the launch costs ~1s and each WAF challenge a few more. */
async function getContext(): Promise<BrowserContext> {
  if (!session) {
    const { chromium } = await import("playwright");
    const browser = await chromium.launch({ headless: true });
    session = { browser, context: await browser.newContext({ userAgent: USER_AGENT }) };
  }
  return session.context;
}

/**
 * Close the shared browser, if one was started. Safe to call unconditionally —
 * and necessary: a live Chromium keeps the Node process alive after main().
 */
export async function closePageUpBrowser(): Promise<void> {
  const s = session;
  session = null;
  if (s) await s.browser.close();
}

/** Thrown when a listing URL redirects to a page that is not a PageUp listing. */
export class MovedError extends Error {
  override name = "MovedError";
}

/** Pure: is `current` a page other than the listing at `requested`? The query is ignored. */
export function leftListing(requested: string, current: URL): boolean {
  if (!/^https?:$/.test(current.protocol)) return false; // the browser's own error page
  const page = (u: URL) => u.host + u.pathname.replace(/\/+$/, "").toLowerCase();
  return page(new URL(requested)) !== page(current);
}

/**
 * Wait for the listing's job links, but give up early if the site redirected
 * somewhere that has none. Between 2026-09 and 2026-12 four schools left PageUp;
 * each old URL redirected to the new board, and each run waited out the full
 * timeout and reported "timeout", which hid the move for up to 12 weeks.
 *
 * The redirect can come after `goto` returns (a WAF challenge page reloads
 * itself first), so this watches the URL for as long as it waits for the links.
 * Only a confirmed move ends the wait early: `waitForURL` also rejects when a
 * navigation is aborted, and the wait for the links rides through that.
 *
 * Links are matched with state "attached", not "visible": UD's rows live inside
 * a collapsed filter panel, so they exist in the DOM long before (or without
 * ever) being visible.
 */
export async function waitForListing(
  page: ListingPage,
  url: string,
  what: string,
  graceMs = MOVED_GRACE_MS,
): Promise<void> {
  const links = page.waitForSelector(JOB_LINK, { state: "attached", timeout: NAV_TIMEOUT });
  const failIfMoved = async () => {
    await page.waitForURL((u) => leftListing(url, u), { waitUntil: "commit", timeout: NAV_TIMEOUT });
    await sleep(graceMs);
    const now = new URL(page.url());
    if (leftListing(url, now)) throw new MovedError(`${what} listing moved to ${now.origin}${now.pathname}`);
  };
  const unlessMoved = failIfMoved().catch((e: unknown) => {
    if (e instanceof MovedError) throw e;
  });
  await Promise.race([links, unlessMoved.then(() => links)]);
}

/**
 * Load a PageUp page through the browser and return its HTML once `ready`
 * says the WAF challenge has resolved and the content is there.
 */
async function loadHtml(url: string, ready: (page: Page) => Promise<unknown>): Promise<string> {
  const page = await (await getContext()).newPage();
  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: NAV_TIMEOUT });
    await ready(page);
    return await page.content();
  } finally {
    await page.close();
  }
}

/** Fetch every current posting from a PageUp career site. */
export async function fetchPageUp(c: CompanySource): Promise<Posting[]> {
  const url = new URL(c.pageupUrl ?? "");
  url.searchParams.set("page-items", String(PAGE_ITEMS));
  const listing = url.toString();
  return normalizePageUp(c, await loadHtml(listing, (page) => waitForListing(page, listing, `PageUp ${c.name}`)));
}

/**
 * Pure: pull the JD text + location out of a PageUp job detail page
 * (unit-tested). The description body is everything after the header block;
 * `Location: <city>` sits in the same block, so both come from one parse.
 */
export function normalizePageUpDetail(html: string): JobDetail {
  // The JD lives in `<div id="job-details">` and runs until the "Applications
  // close:" footer line. Nested divs make a balanced-tag regex unreliable, so
  // cut on that trailing marker instead (falling back to the page footer).
  const start = html.indexOf('<div id="job-details"');
  const rest = start === -1 ? html : html.slice(start);
  const stop = rest.search(/Applications close:|class="back-link|<footer/);
  const description = text(stop === -1 ? rest : rest.slice(0, stop));

  // Same `.location` span the listing rows use: `<b>Location:</b> <span
  // class="location">Newark, DE</span>`.
  const loc = /<span[^>]*class="[^"]*location[^"]*"[^>]*>([\s\S]*?)<\/span>/.exec(html);
  const city = loc ? text(loc[1]) : "";
  return { description, locations: city ? [city] : [] };
}

/** Fetch one PageUp posting's JD (for sponsorship / salary / remote signals). */
export async function fetchPageUpDetail(jobUrl: string): Promise<JobDetail> {
  const ready = (page: Page) => page.waitForSelector("body", { state: "attached", timeout: NAV_TIMEOUT });
  return normalizePageUpDetail(await loadHtml(jobUrl, ready));
}
