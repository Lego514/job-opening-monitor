import { US_STATE_NAMES } from "../match";

/**
 * Append a source's `locationHint` to a posting location that names no US
 * state, so ranking can see where the role is.
 *
 * Some boards label a role by building or campus instead of a city: NJIT's
 * Workday says "Tiernan Hall", NewYork-Presbyterian's says "NYP/Weill Cornell
 * Medical Center", Columbia's Clinch site says "Manhattanville", and the iCIMS
 * sitemap carries no location at all. None of those strings trips
 * `isNycMetro`/`isDelaware`, so a cap-exempt NYC role would rank as
 * "elsewhere". The hint is the employer's campus city, and it is only added —
 * a location that already names a state (", NY", "New Jersey") is left alone,
 * so a remote or out-of-state req is never relabelled.
 */
const STATE_ABBR = /,\s*[A-Z]{2}\b/;

export function withLocationHint(location: string, hint: string | undefined): string {
  const loc = (location ?? "").trim();
  if (!hint) return loc;
  if (!loc) return hint;
  const lower = loc.toLowerCase();
  if (lower.includes(hint.toLowerCase())) return loc;
  if (STATE_ABBR.test(loc) || US_STATE_NAMES.some((s) => lower.includes(s))) return loc;
  return `${loc} (${hint})`;
}
