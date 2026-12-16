import { type CompanySource, type Posting } from "../types";
import { US_STATE_NAMES } from "../match";
import { getText, parseSitemap } from "./html";

/**
 * Clinch Talent career sites (Columbia University, Teachers College, Etsy).
 *
 * Columbia's `opportunities.columbia.edu` was recorded in the backlog as a
 * client-rendered SPA with zero job links. It has since been rebuilt on Clinch.
 * Its search pages are server-rendered now, but they sit behind an AWS WAF
 * rate rule: on 2026-12-02 the third listing page (5s apart, per the site's
 * crawl-delay) came back HTTP 202 with a JS challenge, and the challenge then
 * stuck to every listing page on Columbia and Teachers College. That is a bot
 * check, so this adapter does not page the listing at all.
 *
 * What it reads instead is the site's public `/sitemap.xml` — advertised in
 * robots.txt, unchallenged, and one request for the whole board:
 *
 *   <url><loc>https://{host}/jobs/{title}-{city}-{state}-united-states[-{uuid}]</loc>
 *        <lastmod>2026-12-02</lastmod></url>
 *
 * The cost is title quality: Clinch's slug runs the title and the city
 * together ("research-staff-assistant-manhattanville-new-york-united-states"),
 * so the title keeps the campus/city words while the state and country are
 * peeled off into the location. That is plenty for the keyword pre-filter and
 * the LLM screen, and the link goes to the real page.
 */

const UUID_TAIL = /-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
// Country tails Clinch appends to a slug, longest first so "united-states" wins.
const COUNTRIES = ["united-states", "united-kingdom", "ireland", "canada", "germany", "france", "mexico", "india"];
// US state names as slug tails, longest first ("west-virginia" before "virginia").
const STATES = [...US_STATE_NAMES].sort((a, b) => b.length - a.length).map((s) => s.replace(/ /g, "-"));

const titleCase = (s: string) =>
  s
    .split(" ")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

/** Pure: split a Clinch job slug into id, title and location (unit-tested). */
export function parseClinchSlug(slug: string): { id: string; title: string; location: string } {
  const uuid = UUID_TAIL.exec(slug)?.[1];
  let rest = uuid ? slug.slice(0, -(uuid.length + 1)) : slug;
  let country = "";
  for (const c of COUNTRIES) {
    if (rest.endsWith(`-${c}`)) {
      country = c;
      rest = rest.slice(0, -(c.length + 1));
      break;
    }
  }
  let state = "";
  if (country === "united-states") {
    for (const s of STATES) {
      if (rest.endsWith(`-${s}`)) {
        state = s;
        rest = rest.slice(0, -(s.length + 1));
        break;
      }
    }
  }
  const location = [state, country].filter(Boolean).map((p) => titleCase(p.replace(/-/g, " "))).join(", ");
  return { id: uuid ?? slug, title: titleCase(rest.replace(/-/g, " ")), location };
}

/** Pure: turn a Clinch sitemap into normalized Postings (unit-tested). */
export function normalizeClinch(c: CompanySource, xml: string): Posting[] {
  const out: Posting[] = [];
  for (const { loc, lastmod } of parseSitemap(xml)) {
    const path = new URL(loc).pathname.split("/").filter(Boolean);
    if (path.length !== 2 || path[0] !== "jobs" || path[1] === "search") continue; // landing pages
    let slug = path[1];
    try {
      slug = decodeURIComponent(slug);
    } catch {
      /* keep the raw slug */
    }
    const { id, title, location } = parseClinchSlug(slug);
    if (!title) continue;
    out.push({ id, company: c.name, title, location, url: loc, postedOn: lastmod.slice(0, 10) });
  }
  return out;
}

/** Fetch a Clinch site's whole board from its sitemap (one GET). */
export async function fetchClinch(c: CompanySource): Promise<Posting[]> {
  const xml = await getText(`https://${c.clinchHost}/sitemap.xml`, `Clinch ${c.name}`, "application/xml");
  return normalizeClinch(c, xml);
}
