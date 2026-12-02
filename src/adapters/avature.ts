import { type CompanySource, type Posting } from "../types";
import { decodeEntities, getText, plainText, sleep } from "./html";

/**
 * Avature career portals (Bloomberg).
 *
 * The portal's search page is server-rendered: `{portal}/SearchJobs/` returns
 * `<article class="article article--result">` cards carrying the title, a
 * `JobDetail/{slug}/{id}` link and a location, and the page's own pager walks
 * `?jobRecordsPerPage=12&jobOffset=N`. The portal ignores a larger page size,
 * and its RSS feed is capped at the newest 20 without paging, so the listing is
 * the only complete public read. robots.txt allows `/careers` (it only blocks
 * `qtvc=` session links). Pages are fetched one at a time with a pause.
 *
 * No posting date and no JD on the card. Recency is unknown (the role is
 * treated as current, like PageUp), and the LLM screen works from the title.
 */

const PAGE = 12; // the portal's own page size; larger values are ignored
const MAX_PAGES = 40; // ~480 roles — Bloomberg's board is ~300
const PAGE_DELAY_MS = 1_000;

/** Pure: read the result cards (and the total) off one SearchJobs page. */
export function parseAvaturePage(html: string): { total: number | null; rows: { url: string; title: string; location: string }[] } {
  const total = /\bof\s+([\d,]+)\s+results/.exec(html)?.[1]; // "1-12 of 301 results"
  const rows: { url: string; title: string; location: string }[] = [];
  const cards = html.split(/<article class="article article--result"/).slice(1);
  for (const card of cards) {
    const a = /<a class="link" href="([^"]*\/JobDetail\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(card);
    if (!a) continue;
    const loc = /class="list-item-location"[^>]*>([\s\S]*?)<\/span>/.exec(card)?.[1] ?? "";
    rows.push({ url: decodeEntities(a[1]), title: plainText(a[2]), location: plainText(loc) });
  }
  return { total: total ? Number(total.replace(/,/g, "")) : null, rows };
}

/** Pure: map parsed cards into normalized Postings (unit-tested). */
export function normalizeAvature(c: CompanySource, rows: { url: string; title: string; location: string }[]): Posting[] {
  return rows.map((r) => ({
    id: /\/JobDetail\/[^/]+\/(\d+)/.exec(r.url)?.[1] ?? r.url,
    company: c.name,
    title: r.title,
    location: r.location,
    url: r.url,
    postedOn: "", // the card has no date
  }));
}

/** Fetch every page of an Avature portal's job search. */
export async function fetchAvature(c: CompanySource): Promise<Posting[]> {
  const byId = new Map<string, Posting>();
  for (let page = 0; page < MAX_PAGES; page++) {
    if (page > 0) await sleep(PAGE_DELAY_MS);
    const url = `${c.avatureUrl}/SearchJobs/?jobRecordsPerPage=${PAGE}&jobOffset=${page * PAGE}`;
    const { total, rows } = parseAvaturePage(await getText(url, `Avature ${c.name}`));
    const before = byId.size;
    for (const p of normalizeAvature(c, rows)) byId.set(p.id, p);
    if (rows.length === 0 || byId.size === before) break;
    if (total != null && (page + 1) * PAGE >= total) break;
  }
  return [...byId.values()];
}
