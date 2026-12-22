/**
 * The weekly company report — pure half.
 *
 * Sixty-one days of "apply to these 5" queues produced zero applications traced
 * back to them: Ray's real applications come through LinkedIn and referrals.
 * What the monitor can still answer better than anything else is the question
 * his weekly plan actually starts from: "which greater-NYC employers are hiring
 * new-grad SWE / data-engineering roles THIS week, AND can sponsor me?" — so the
 * unit here is the employer, not the posting. The plan is "NYC cap-exempt
 * first, then NYC companies with a real new-grad H-1B record; no record, don't
 * apply", and the ordering below is that sentence.
 *
 * Deterministic and unit-tested; all I/O lives in src/weekly-state.ts and the
 * two entrypoints.
 */
import { type Candidate, candidateToPosting, effectiveAgeDays } from "./candidates";
import { isNycMetro } from "./rank";
import { distinctRoles, postingId } from "./role-copies";
import { familyFromTitle, outOfReach } from "./select";
import { type SponsorHistory, normalizeEmployer } from "./sponsors";
import { normalizedUrlKey } from "./urlkey";

/** The two families the strategy targets, best first. */
const TARGET_FAMILIES = ["swe", "data-engineer"] as const;
export type TargetFamily = (typeof TARGET_FAMILIES)[number];

/** How many roles each employer shows — enough to pick from, short enough to scan. */
export const ROLES_PER_COMPANY = 3;

export interface WeeklyOpts {
  /** Only candidates first seen within this many days (env WEEKLY_WINDOW_DAYS, default 7). */
  windowDays: number;
  /**
   * Fresh USCIS lookup for an employer name. Preferred over the history stored
   * on the snapshot because the index is refreshed on its own schedule, and a
   * snapshot taken before a refresh (or while the index was unreadable) carries
   * stale or no history. Omitted → the stored history is used as-is.
   */
  lookup?: (company: string) => SponsorHistory | undefined;
  now?: number;
}

export interface CompanyRole {
  candidate: Candidate;
  family: TargetFamily;
  ageDays: number | null;
}

export interface CompanyEntry {
  /** Grouping key: the normalized USCIS name when the employer matched, else its own. */
  key: string;
  /** Display name — the employer's own ATS spelling when there is one, which reads better than USCIS caps. */
  name: string;
  /** Every spelling seen this week, so the networking overlay can match on any of them. */
  aliases: string[];
  capExempt: boolean;
  history: SponsorHistory | null;
  initialApprovals: number;
  /** All matching roles at this employer this week. */
  roleCount: number;
  /** The best `ROLES_PER_COMPANY` roles: SWE before data-eng, then freshest. */
  topRoles: CompanyRole[];
}

export interface WeeklyReport {
  companies: CompanyEntry[];
  counts: {
    /** Candidates in the window before any filtering. */
    pool: number;
    /** Distinct roles that passed every role-level filter. */
    roles: number;
    /** NYC employers hiring matching roles with neither cap-exempt status nor an H-1B record. */
    unviable: number;
  };
}

/** The candidate's role family if it is one of the two targets, else null. */
export function targetFamily(c: Candidate): TargetFamily | null {
  const family = c.llm?.roleFamily ?? familyFromTitle(c.title);
  return (TARGET_FAMILIES as readonly string[]).includes(family) ? (family as TargetFamily) : null;
}

/**
 * Is this role worth counting toward an employer this week? Greater NYC, the
 * right family, within a new grad's reach, and sponsorship not ruled out.
 * Silence about sponsorship is the normal case and passes; so does a role the
 * LLM never classified (it can demote a role, never swallow one it never read).
 */
export function roleQualifies(c: Candidate, now: number = Date.now()): boolean {
  if (!isNycMetro(c.location)) return false;
  if (!targetFamily(c)) return false;
  if (c.sponsorship === "no" || c.llm?.sponsorship === "no-sponsorship") return false;
  // outOfReach covers both a "no"/mid/senior verdict and, with no verdict,
  // a senior-looking title.
  return !outOfReach(candidateToPosting(c, now));
}

/** Cap-exempt, or at least one USCIS *initial* approval — the new-grad kind. */
export function isViable(capExempt: boolean, h: SponsorHistory | null | undefined): boolean {
  return capExempt || (!!h && h.confidence !== "none" && h.initialApprovals > 0);
}

/** The key two spellings of one employer share (see `CompanyEntry.key`). */
export function companyKey(company: string, h: SponsorHistory | null | undefined): string {
  if (h && h.confidence !== "none" && h.matched) return normalizeEmployer(h.matched);
  return normalizeEmployer(company) || company.trim().toLowerCase();
}

/** SWE before data-eng, then freshest; unknown age sorts last, newer capture first. */
function compareRoles(a: CompanyRole, b: CompanyRole): number {
  const fam = TARGET_FAMILIES.indexOf(a.family) - TARGET_FAMILIES.indexOf(b.family);
  if (fam !== 0) return fam;
  const age = (a.ageDays ?? Infinity) - (b.ageDays ?? Infinity);
  if (age !== 0 && !Number.isNaN(age)) return age;
  return b.candidate.firstSeen.localeCompare(a.candidate.firstSeen);
}

/** Cap-exempt first, then more initial approvals, then more open roles, then name. */
function compareCompanies(a: CompanyEntry, b: CompanyEntry): number {
  return (
    Number(b.capExempt) - Number(a.capExempt) ||
    b.initialApprovals - a.initialApprovals ||
    b.roleCount - a.roleCount ||
    a.name.localeCompare(b.name)
  );
}

/** A qualifying role with the employer it was listed under. */
interface EmployerRow {
  candidate: Candidate;
  history: SponsorHistory | null;
  key: string; // companyKey()
}

/**
 * Group rows by employer. Beyond `companyKey`, two names are one employer when
 * they differ only in spacing ("JPMorganChase") or when the same posting is
 * listed under both. The second is how amazon.jobs' own "Amazon", which matches
 * no single USCIS filer, gets the record of the "Amazon.com" its copies name.
 */
function groupByEmployer(rows: EmployerRow[]): EmployerRow[][] {
  const joined = new Map<string, string>();
  const rootOf = (key: string): string => {
    const next = joined.get(key);
    return next === undefined ? key : rootOf(next);
  };
  const spaceless = (r: EmployerRow) => r.key.replace(/ /g, "");

  const listedUnder = new Map<string, string>();
  for (const r of rows) {
    const id = postingId(r.candidate);
    if (!id) continue;
    const root = rootOf(spaceless(r));
    const other = rootOf(listedUnder.get(id) ?? root);
    if (other !== root) joined.set(root, other);
    listedUnder.set(id, other);
  }

  const groups = new Map<string, EmployerRow[]>();
  for (const r of rows) {
    const root = rootOf(spaceless(r));
    groups.set(root, [...(groups.get(root) ?? []), r]);
  }
  return [...groups.values()];
}

/** The strongest evidence any of the employer's names produced; a USCIS match beats none. */
function strongestHistory(rows: EmployerRow[]): SponsorHistory | null {
  const strength = (h: SponsorHistory | null) => (!h ? -2 : h.confidence === "none" ? -1 : h.initialApprovals);
  return rows.reduce<SponsorHistory | null>(
    (best, { history: h }) => (strength(h) > strength(best) ? h : best),
    null,
  );
}

function toCompanyEntry(rows: EmployerRow[], roles: CompanyRole[]): CompanyEntry {
  // The employer's own site names it best; Indeed may say "Amazon Web Services".
  const listings = rows.map((r) => r.candidate);
  const ownFirst = [...listings.filter((c) => !c.via), ...listings.filter((c) => c.via)];
  const names = [...new Set(ownFirst.map((c) => c.company))];
  const history = strongestHistory(rows);
  const matched = history && history.confidence !== "none" ? history.matched : null;
  return {
    key: companyKey(names[0], history),
    name: names[0],
    aliases: matched && !names.includes(matched) ? [...names, matched] : names,
    capExempt: rows.some((r) => r.candidate.capExempt),
    history,
    initialApprovals: history && history.confidence !== "none" ? history.initialApprovals : 0,
    roleCount: roles.length,
    topRoles: [...roles].sort(compareRoles).slice(0, ROLES_PER_COMPANY),
  };
}

/**
 * Build the week's report: filter roles, group them by employer, drop copies of
 * one posting, keep the viable employers, order them, and count the rest.
 */
export function selectWeeklyCompanies(candidates: Candidate[], opts: WeeklyOpts): WeeklyReport {
  const now = opts.now ?? Date.now();
  const since = now - opts.windowDays * 86_400_000;
  const inWindow = candidates.filter((c) => {
    const t = Date.parse(c.firstSeen);
    return Number.isNaN(t) || t >= since; // the DB query already windows; unknown stays
  });

  const rows = inWindow
    .filter((c) => roleQualifies(c, now))
    .map((candidate): EmployerRow => {
      const history = opts.lookup?.(candidate.company) ?? candidate.sponsorHistory ?? null;
      return { candidate, history, key: companyKey(candidate.company, history) };
    });

  // Copies are told apart per source first (role-copies.ts), so the address
  // check has to come after: run first, it would thin out a source's list.
  const seenUrls = new Set<string>();
  const isNewUrl = (c: Candidate): boolean => {
    const u = normalizedUrlKey(c.url) || c.key;
    if (seenUrls.has(u)) return false;
    seenUrls.add(u);
    return true;
  };
  const entries = groupByEmployer(rows)
    .map((employer) => {
      const roles = distinctRoles(employer.map((r) => r.candidate))
        .filter(isNewUrl)
        .map((c) => ({ candidate: c, family: targetFamily(c) as TargetFamily, ageDays: effectiveAgeDays(c, now) }));
      return toCompanyEntry(employer, roles);
    })
    .filter((e) => e.roleCount > 0);

  const companies = entries.filter((e) => isViable(e.capExempt, e.history)).sort(compareCompanies);
  return {
    companies,
    counts: {
      pool: inWindow.length,
      roles: entries.reduce((n, e) => n + e.roleCount, 0),
      unviable: entries.length - companies.length,
    },
  };
}
