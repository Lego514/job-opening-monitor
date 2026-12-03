import { type CompanySource, type Posting } from "../types";
import { type JobDetail } from "./workday";
import { getText, parseSitemap, plainText } from "./html";

/**
 * iCIMS classic career portals (e.g. NYU, Hackensack Meridian, Princeton).
 *
 * The old note here said iCIMS can't be read without a browser. That was true
 * of the one portal it looked at — Incyte's, which is a Jibe single-page app on
 * top of iCIMS (now covered by adapters/jibe.ts). A *classic* iCIMS portal
 * (`{name}.icims.com`) is server-rendered and, more usefully, publishes every
 * open req in a public `/sitemap.xml` that its robots.txt advertises:
 *
 *   <url><loc>https://{host}/jobs/{id}/{title-slug}/job</loc>
 *        <lastmod>2026-12-02T13:59:49-05:00</lastmod></url>
 *
 * One request returns the whole board. The listing pages would give nicer
 * titles but hold 10 reqs each (Hackensack: ~140 pages), so the sitemap wins;
 * the title is rebuilt from the slug, and the job page's JSON-LD JobPosting
 * supplies the JD and the real city during enrichment.
 *
 * `lastmod` is the req's last update, not its first posting — a refreshed req
 * reads as fresh. Same trade-off as Workday's "Posted Today" on a repost.
 */

const JOB_PATH = /\/jobs\/(\d+)\/([^/]+)\/job\/?$/;
// Grade suffixes ("Administrative Aide II") that the lower-cased slug flattens.
const ROMAN = /^(?:i{1,3}|iv|vi{0,3}|ix|x)[,)]?$/;

/** Rebuild a display title from an iCIMS URL slug ("np---adult-care%2c-rn"). */
export function titleFromSlug(slug: string): string {
  let s = slug;
  try {
    s = decodeURIComponent(slug);
  } catch {
    /* keep the raw slug — a malformed escape is still readable */
  }
  return s
    .split("---") // "---" is how iCIMS slugs a spaced dash: "NP - Adult Care"
    .map((part) => part.replace(/-/g, " "))
    .join(" - ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((w) => (ROMAN.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

/** Pure: turn an iCIMS portal sitemap into normalized Postings (unit-tested). */
export function normalizeIcims(c: CompanySource, xml: string): Posting[] {
  const out: Posting[] = [];
  for (const { loc, lastmod } of parseSitemap(xml)) {
    const m = JOB_PATH.exec(new URL(loc).pathname);
    if (!m) continue; // /jobs/intro and other non-req pages
    out.push({
      id: m[1],
      company: c.name,
      title: titleFromSlug(m[2]),
      location: "", // filled by locationHint now, by the JSON-LD on enrichment
      url: loc,
      postedOn: lastmod.slice(0, 10),
      icimsDetail: `${loc}?in_iframe=1`,
    });
  }
  return out;
}

/** Fetch an iCIMS portal's whole open board (one unauthenticated GET). */
export async function fetchIcims(c: CompanySource): Promise<Posting[]> {
  const xml = await getText(`https://${c.icimsHost}/sitemap.xml`, `iCIMS ${c.name}`, "application/xml");
  return normalizeIcims(c, xml);
}

interface JsonLdPlace {
  address?: { addressLocality?: string; addressRegion?: string };
}
interface JsonLdJobPosting {
  "@type"?: string;
  description?: string;
  jobLocation?: JsonLdPlace | JsonLdPlace[];
}

/** Pure: pull the JD + cities out of a job page's JSON-LD JobPosting block. */
export function parseJobPostingJsonLd(html: string): JobDetail | null {
  const re = /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    let data: JsonLdJobPosting;
    try {
      data = JSON.parse(m[1]) as JsonLdJobPosting;
    } catch {
      continue;
    }
    if (data["@type"] !== "JobPosting") continue;
    const places = Array.isArray(data.jobLocation) ? data.jobLocation : data.jobLocation ? [data.jobLocation] : [];
    const locations = places
      .map((p) => [p.address?.addressLocality, p.address?.addressRegion].filter(Boolean).join(", "))
      .filter((l) => l && !/unavailable/i.test(l));
    return { description: plainText(data.description ?? ""), locations };
  }
  return null;
}

/** Fetch one iCIMS job page and read its JSON-LD (the JD and the real city). */
export async function fetchIcimsDetail(pageUrl: string): Promise<JobDetail> {
  const detail = parseJobPostingJsonLd(await getText(pageUrl, "iCIMS detail"));
  if (!detail) throw new Error("iCIMS detail: no JobPosting JSON-LD on the page");
  return detail;
}
