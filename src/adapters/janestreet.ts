import { type CompanySource, type Posting } from "../types";
import { USER_AGENT, plainText } from "./html";

/**
 * Jane Street — its own careers site, no third-party ATS. The open-roles page
 * is rendered client-side from a static JSON file the page's script fetches,
 * `https://www.janestreet.com/jobs/main.json` (allowed by robots.txt): every
 * open role with its city code, the full JD (`overview`) and the pay range.
 *
 * No posting date is published, so recency is unknown (treated as current).
 */

const FEED = "https://www.janestreet.com/jobs/main.json";

// The feed uses office codes, not city names.
const CITY: Record<string, string> = {
  NYC: "New York, NY",
  CHI: "Chicago, IL",
  ATX: "Austin, TX",
  LDN: "London, United Kingdom",
  HKG: "Hong Kong",
  SGP: "Singapore",
  AMS: "Amsterdam, Netherlands",
};

export interface JaneStreetRole {
  id?: string | number;
  position?: string;
  city?: string;
  overview?: string;
  availability?: string;
  min_salary?: string;
  max_salary?: string;
}

/** Pure: turn the Jane Street roles feed into normalized Postings (unit-tested). */
export function normalizeJaneStreet(c: CompanySource, raw: JaneStreetRole[]): Posting[] {
  return (Array.isArray(raw) ? raw : [])
    .filter((r) => r.id != null && r.position)
    .map((r) => {
      const pay = r.min_salary && r.max_salary ? `Compensation: $${r.min_salary} - $${r.max_salary}` : "";
      const description = [plainText(r.overview ?? ""), pay].filter(Boolean).join("\n\n");
      return {
        id: String(r.id),
        company: c.name,
        title: (r.position ?? "").trim(),
        location: CITY[r.city ?? ""] ?? r.city ?? "",
        url: `https://www.janestreet.com/join-jane-street/position/${r.id}/`,
        postedOn: "",
        description: description || undefined,
      };
    });
}

/** Fetch every open Jane Street role (one GET). */
export async function fetchJaneStreet(c: CompanySource): Promise<Posting[]> {
  const res = await fetch(FEED, {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw new Error(`Jane Street ${c.name} HTTP ${res.status}`);
  return normalizeJaneStreet(c, (await res.json()) as JaneStreetRole[]);
}
