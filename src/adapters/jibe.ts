import { type CompanySource, type Posting } from "../types";
import { USER_AGENT, plainText, sleep } from "./html";

/**
 * Jibe career sites — the iCIMS-owned front end that Rockefeller University,
 * Albert Einstein College of Medicine and Incyte put in front of iCIMS.
 *
 * The site is a single-page app, but the SPA reads its board from the site's
 * own public JSON endpoint, which answers a plain GET:
 *
 *   GET https://{host}/api/jobs?page=1&limit=100
 *   -> { totalCount, jobs: [{ data: { req_id, title, full_location,
 *        posted_date, description, qualifications, … } }] }
 *
 * The JD comes back inline, so these postings need no detail fetch (same
 * shortcut as Ashby/Lever). These sites' robots.txt asks for `crawl-delay: 5`,
 * so pages are 5s apart — in practice every board here fits on one page.
 */

const PAGE = 100;
const MAX_PAGES = 10; // 1,000 roles: far above any board configured here
const CRAWL_DELAY_MS = 5_000;

interface JibeJob {
  slug?: string;
  req_id?: string;
  language?: string;
  title?: string;
  description?: string;
  qualifications?: string;
  responsibilities?: string;
  full_location?: string;
  city?: string;
  state?: string;
  country?: string;
  posted_date?: string;
}

export interface JibeResponse {
  totalCount?: number;
  jobs?: { data?: JibeJob }[];
}

/** Pure: turn one Jibe /api/jobs page into normalized Postings (unit-tested). */
export function normalizeJibe(c: CompanySource, raw: JibeResponse): Posting[] {
  const out: Posting[] = [];
  for (const { data: j } of raw.jobs ?? []) {
    if (!j?.title) continue;
    const id = j.req_id || j.slug;
    if (!id) continue;
    // `full_location` is "New York, New York"; fall back to the parts. The
    // country is appended only when it is not the US, so the blocklist can
    // still catch a foreign req without "United States" noise on every row.
    const city = j.full_location || [j.city, j.state].filter(Boolean).join(", ");
    const foreign = j.country && !/^united states/i.test(j.country) ? j.country : "";
    const description = [j.description, j.responsibilities, j.qualifications]
      .filter(Boolean)
      .map((s) => plainText(s ?? ""))
      .join("\n\n");
    out.push({
      id,
      company: c.name,
      title: j.title.trim(),
      location: [city, foreign].filter(Boolean).join(", "),
      url: `https://${c.jibeHost}/jobs/${j.slug ?? id}?lang=${j.language ?? "en-us"}`,
      postedOn: (j.posted_date ?? "").slice(0, 10), // ISO — postedDays parses it
      description: description || undefined,
    });
  }
  return out;
}

/** Fetch a Jibe site's whole board, one 100-row page at a time. */
export async function fetchJibe(c: CompanySource): Promise<Posting[]> {
  const out: Posting[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    if (page > 1) await sleep(CRAWL_DELAY_MS);
    const res = await fetch(`https://${c.jibeHost}/api/jobs?page=${page}&limit=${PAGE}`, {
      headers: { Accept: "application/json", "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) throw new Error(`Jibe ${c.name} HTTP ${res.status}`);
    const data = (await res.json()) as JibeResponse;
    const rows = normalizeJibe(c, data);
    out.push(...rows);
    if ((data.jobs ?? []).length < PAGE || out.length >= (data.totalCount ?? 0)) break;
  }
  return out;
}
