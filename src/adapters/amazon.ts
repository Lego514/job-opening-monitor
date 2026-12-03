import { type CompanySource, type Posting } from "../types";
import { USER_AGENT, plainText } from "./html";

/**
 * amazon.jobs — Amazon's own careers site. Its search page is backed by a
 * public JSON endpoint (allowed by robots.txt, which only blocks `/internal`):
 *
 *   GET /en/search.json?normalized_city_name[]=New York&sort=recent
 *       &result_limit=100&offset=N
 *
 * One source per city. The response carries the JD (description + basic and
 * preferred qualifications), every location of a multi-site req, and a
 * human-readable posted date, so no detail fetch is needed. `sort=recent` puts
 * the newest first, so paging stops at MAX_PAGES or once a whole page is older
 * than STOP_AFTER_DAYS (the order is only roughly by date, so the check is per
 * page, not per row).
 */

const API = "https://www.amazon.jobs/en/search.json";
const PAGE = 100;
const MAX_PAGES = Number(process.env.AMAZON_MAX_PAGES) || 5;
const STOP_AFTER_DAYS = 30;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

interface AmazonJob {
  id_icims?: string;
  id?: string;
  title?: string;
  normalized_location?: string;
  locations?: string[]; // JSON strings: {"normalizedLocation":"New York, New York, USA",…}
  posted_date?: string; // "December  2, 2026"
  job_path?: string;
  description?: string;
  basic_qualifications?: string;
  preferred_qualifications?: string;
}

export interface AmazonResponse {
  hits?: number;
  jobs?: AmazonJob[];
}

/** "December  2, 2026" -> "2026-12-02" (empty when unparseable). */
export function amazonDate(s: string | undefined): string {
  const m = /^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/.exec((s ?? "").trim());
  if (!m) return "";
  const month = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
  if (month < 0) return "";
  return `${m[3]}-${String(month + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}

function locationsOf(j: AmazonJob): string {
  const names = (j.locations ?? [])
    .map((raw) => {
      try {
        return (JSON.parse(raw) as { normalizedLocation?: string }).normalizedLocation ?? "";
      } catch {
        return "";
      }
    })
    .filter(Boolean);
  return [...new Set(names.length ? names : [j.normalized_location ?? ""])].filter(Boolean).join(" · ");
}

/** Pure: turn one amazon.jobs search page into normalized Postings (unit-tested). */
export function normalizeAmazon(c: CompanySource, raw: AmazonResponse): Posting[] {
  return (raw.jobs ?? [])
    .filter((j) => j.title && (j.id_icims || j.id))
    .map((j) => ({
      id: String(j.id_icims || j.id),
      company: c.name,
      title: (j.title ?? "").trim(),
      location: locationsOf(j),
      url: `https://www.amazon.jobs${j.job_path ?? `/en/jobs/${j.id_icims}`}`,
      postedOn: amazonDate(j.posted_date),
      description:
        [j.description, j.basic_qualifications, j.preferred_qualifications]
          .filter(Boolean)
          .map((s) => plainText(s ?? ""))
          .join("\n\n") || undefined,
    }));
}

/** Fetch the newest amazon.jobs roles in one city. */
export async function fetchAmazon(c: CompanySource): Promise<Posting[]> {
  const byId = new Map<string, Posting>();
  const now = Date.now();
  for (let page = 0; page < MAX_PAGES; page++) {
    const q = new URLSearchParams({ sort: "recent", result_limit: String(PAGE), offset: String(page * PAGE) });
    q.append("normalized_city_name[]", c.amazonCity ?? "");
    const res = await fetch(`${API}?${q}`, {
      headers: { Accept: "application/json", "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) throw new Error(`Amazon ${c.name} HTTP ${res.status}`);
    const data = (await res.json()) as AmazonResponse;
    const rows = normalizeAmazon(c, data);
    for (const p of rows) byId.set(p.id, p);
    if (rows.length < PAGE || (page + 1) * PAGE >= (data.hits ?? 0)) break;
    const stale = rows.every((p) => {
      const t = Date.parse(p.postedOn);
      return Number.isFinite(t) && now - t > STOP_AFTER_DAYS * 86_400_000;
    });
    if (stale) break;
  }
  return [...byId.values()];
}
