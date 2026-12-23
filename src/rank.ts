// Shared ranking/geography helpers used by both index.ts (display) and select.ts
// (ordering). Kept in their own module so select doesn't have to import index
// (which imports select — that would be a cycle). Pure + tested.
import { US_STATE_NAMES } from "./match";
import { isNyMetroTown } from "./ny-metro-towns";

/**
 * Delaware / Philadelphia commutable ring — the BACKUP region (greater NYC is
 * first since 2026-10-28); roles here get the wider LOCAL_FILTERS and the
 * second location tier in `selectAlertable`. State-aware: Newark is also NJ and
 * Wilmington is also NC/MA/OH, so a bare ring city only counts when no *other*
 * US state is named alongside it (DE and PA are fine — PA = Philadelphia ring).
 */
const DE_PA_SIGNAL = /\b(?:delaware|philadelphia|pennsylvania)\b|,\s*(?:de|pa)\b/i;
const RING_CITY = /\b(?:wilmington|newark)\b/i;
// A US state other than DE/PA disqualifies a bare ring city. Abbrevs must be
// comma-preceded ("Newark, NJ") so 2-letter state codes don't match English
// words like "in"/"or"/"me"; spelled-out state names match directly.
const OTHER_STATE =
  /,\s*(?:al|ak|az|ar|ca|co|ct|fl|ga|hi|id|il|in|ia|ks|ky|la|me|md|ma|mi|mn|ms|mo|mt|ne|nv|nh|nj|nm|ny|nc|nd|oh|ok|or|ri|sc|sd|tn|tx|ut|vt|va|wa|wv|wi|wy|dc)\b|\b(?:new jersey|north carolina|massachusetts|ohio|new york|maryland|virginia)\b/i;

export function isDelaware(loc: string | null | undefined): boolean {
  const s = loc ?? "";
  if (DE_PA_SIGNAL.test(s)) return true;
  return RING_CITY.test(s) && !OTHER_STATE.test(s);
}

/**
 * NYC commutable metro — the first-choice region. "New York" is a state as well
 * as a city, so a place that names a New York town counts only when that town is
 * in the metro (see ny-metro-towns.ts): Uniondale yes, Malta no. A place that
 * names only the state ("New York, United States") counts: it may be the city.
 *
 * The NJ/CT ring cities are listed only where the name is unambiguous (Hoboken)
 * or the state is spelled out (Newark, NJ) — plain "Newark" is Delaware's ring
 * city and is already claimed by isDelaware. Greenwich and Stamford are upstate
 * villages too.
 */
const NYC_NAME =
  /\b(?:new york city|nyc|bronx|queens|staten island|long island city|white plains|yonkers)\b|\bnew york[\s,-]+(?:new york|ny)\b|\bny[\s,-]+new york\b/i;
const NYC_RING = /\b(?:jersey city|hoboken|west new york)\b|\bnewark\s*,\s*(?:nj|new jersey)\b/i;
// Names other states use too, so these count only when no other state is named.
const SHARED_NAME =
  /\b(?:manhattan(?!\s+beach)|brooklyn)\b|\b(?:stamford|greenwich)\b(?!,?\s*(?:ny|new york)\b)/i;
const NY_STATE = /,\s*ny\b|\bnew york\b/i;
const UPSTATE = /\b(?:buffalo|rochester|syracuse|albany|ithaca|binghamton|utica)\b/i;

// "Brooklyn, OH" and "Manhattan, Kansas" are not New York. "Washington" is left
// out because Washington Heights is in Manhattan.
const TRI_STATE = /\b(?:ny|nj|ct|new york|new jersey|connecticut)\b/i;
const STATE_NAME = new RegExp(`\\b(?:${US_STATE_NAMES.filter((s) => s !== "washington").join("|")})\\b`, "i");

// "USA - New York - Malta": state first, then the town.
const COUNTRY_STATE_TOWN =
  /^\s*(?:usa?|united states(?: of america)?)[\s,-]+(?:new york|ny)\s*[-,]\s*([a-z][^,]*)/i;
// "Malta, NY", "Getzville New York": the town is whatever comes before the state.
const BEFORE_STATE = /^(.*?)[\s,(-]+(?:new york|ny)\b/i;
// What can stand in the town's position without being one: a street address or
// floor (anything with a digit), an office, a country, region or another state's
// code, or a work mode.
const NOT_A_TOWN =
  /\d|\b(?:headquarters|hq|offices?|in-office|corporate|campus)\b|^(?:[a-z]{2}|usa|united states(?: of america)?|(?:north )?americas?|(?:north)?east(?: coast)?|greater|metro(?:politan)?|our|(?:remote|hybrid|on-?site|flexible|virtual)\b.*)?$/i;
// "Hybrid work in Malta", "Position based in": only what follows "in" is a place.
const UP_TO_IN = /^.*\bin(?:\s+|$)/i;

/** The town a New York place names besides the city, or null: "Malta" in "Malta, NY, US". */
function newYorkTown(place: string): string | null {
  const beforeState = BEFORE_STATE.exec(place)?.[1] ?? "";
  const lastPart = beforeState.split(/[,(]|\s-\s/).at(-1) ?? "";
  const town = (COUNTRY_STATE_TOWN.exec(place)?.[1] ?? lastPart).trim().replace(UP_TO_IN, "");
  return NOT_A_TOWN.test(town) ? null : town;
}

function placeIsNycMetro(place: string): boolean {
  if (NYC_NAME.test(place) || NYC_RING.test(place)) return true;
  const inOtherState = !TRI_STATE.test(place) && (OTHER_STATE.test(place) || STATE_NAME.test(place));
  if (SHARED_NAME.test(place) && !inOtherState) return true;
  if (!NY_STATE.test(place)) return false;
  const town = newYorkTown(place);
  return town ? isNyMetroTown(town) : !UPSTATE.test(place);
}

// One location can list several places: "McLean, VA · New York, NY".
const PLACE_SEPARATOR = /[·•;|/]|\s(?:or|and)\s/i;

/** Is any place this location lists in greater NYC? */
export function isNycMetro(loc: string | null | undefined): boolean {
  // Dots go first so "N.Y." and "U.S." read like "NY" and "US".
  return (loc ?? "").replace(/\./g, "").split(PLACE_SEPARATOR).some(placeIsNycMetro);
}

/**
 * Numeric value of the first dollar amount in a string, expanding a `K` suffix
 * (e.g. "$95,000" -> 95000, "$95K" -> 95000, "$95k–$120k" -> 95000).
 */
export function dollarValue(s: string | null | undefined): number | null {
  if (!s) return null;
  const m = /\$\s?(\d[\d,]*(?:\.\d+)?)\s?([kK])?/.exec(s);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1);
  return Number.isFinite(n) ? n : null;
}

/** Lower bound of a parsed salary string (e.g. "$95,000 - $120,000" -> 95000). */
export const salaryFloor = dollarValue;

// Under the FY2027+ wage-weighted H-1B lottery, higher pay = more lottery entries.
// Rough heuristic from the salary floor (real OEWS wage levels vary by role/metro).
export function h1bWageHint(salary: string | null | undefined): string | null {
  const floor = salaryFloor(salary);
  if (floor == null) return null;
  if (floor >= 130000) return "📈 high wage → strong H-1B lottery odds";
  if (floor >= 105000) return "📈 mid wage → decent H-1B odds";
  return null;
}
