/**
 * Telling copies of a posting from separate postings.
 *
 * One req reaches the candidate pool from several places: the employer's own
 * ATS, Indeed, and the community lists, two of which link through a redirect
 * (go.vansh.nyc, zapply.jobs). `normalizedUrlKey` only collapses copies that
 * share an address. A shared title is not proof either: Jane Street lists three
 * separate "Software Engineer" reqs. So the rules here lean on where a row came
 * from, and on the requisition id when the address carries one. Pure.
 */
import { type Candidate } from "./candidates";
import { normalizedUrlKey } from "./urlkey";

type Copy = Pick<Candidate, "title" | "url" | "via">;

/** Label for rows read straight from the employer's ATS, which carry no `via`. */
const OWN_SITE = "";

/** Title reduced to its words: case, punctuation and spacing vary between copies. */
export function titleKey(title: string): string {
  return title.toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, " ").trim();
}

/**
 * The requisition id in a posting's address, or null. That is the last run of
 * six or more digits in the path: last because some boards put a company id
 * first, six so a ZIP code or a year is never taken for one.
 */
export function requisitionId(url: string): string | null {
  try {
    return new URL(url).pathname.match(/\d{6,}/g)?.at(-1) ?? null;
  } catch {
    return null;
  }
}

/** The site an address is on. Only call it on a url `requisitionId` could read. */
function hostOf(url: string): string {
  return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
}

const LOCALE = /^[a-z]{2}(?:-[a-z]{2})?$/i;

/**
 * What two addresses of one posting on one site share, or null when the address
 * has no id. Strict on purpose: it is used to decide that two company names are
 * one employer. The path leading up to the id counts too, because employers
 * share hosts (`wd1.myworkdaysite.com/recruiting/{tenant}/…`) and number their
 * reqs independently; a locale segment and the slug after the id do not.
 */
export function postingId(c: Copy): string | null {
  const id = requisitionId(c.url);
  if (!id) return null;
  const segments = new URL(c.url).pathname.toLowerCase().split("/").filter(Boolean);
  const at = segments.map((s) => s.includes(id)).lastIndexOf(true);
  const lead = segments.slice(0, at).filter((s) => !LOCALE.test(s));
  return [hostOf(c.url), ...lead, id, titleKey(c.title)].join("|");
}

function groupBy<T>(rows: T[], keyOf: (row: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const row of rows) groups.set(keyOf(row), [...(groups.get(keyOf(row)) ?? []), row]);
  return [...groups.values()];
}

/** One source's rows for a title, each req once (Zapply lists a redirect and the direct link). */
function oncePerReq<T extends Copy>(rows: T[]): T[] {
  return groupBy(rows, (r) => requisitionId(r.url) ?? (normalizedUrlKey(r.url) || r.url)).map((g) => g[0]);
}

/** Does this row's id prove it is none of `kept`? Ids only compare within one site. */
function isAnotherReq(row: Copy, kept: Copy[]): boolean {
  const id = requisitionId(row.url);
  if (!id) return false;
  return kept.every((k) => {
    const keptId = requisitionId(k.url);
    return keptId !== null && keptId !== id && hostOf(k.url) === hostOf(row.url);
  });
}

/**
 * One employer's rows without the copies.
 *
 * A source lists each req once, so for any title the source with the most rows
 * is taken as the full set, and other sources' rows as copies of it unless their
 * id proves otherwise. On a tie the employer's own site wins, for the direct
 * link. This is a guess where ids are missing (a redirect link) or on different
 * sites: two sources that each carry a different req under one title can still
 * be counted as one.
 */
export function distinctRoles<T extends Copy>(rows: T[]): T[] {
  const kept = groupBy(rows, (r) => titleKey(r.title)).flatMap((sameTitle) => {
    const sources = groupBy(sameTitle, (r) => r.via ?? OWN_SITE).map(oncePerReq);
    const fullest = sources.reduce((best, s) => {
      const tieToOwnSite = s.length === best.length && !s[0].via && !!best[0].via;
      return s.length > best.length || tieToOwnSite ? s : best;
    });
    return sources.flat().reduce((all, r) => (isAnotherReq(r, all) ? [...all, r] : all), fullest);
  });
  const keep = new Set(kept);
  return rows.filter((r) => keep.has(r));
}
