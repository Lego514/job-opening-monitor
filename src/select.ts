import { type Posting } from "./types";
import { postedDays } from "./recency";
import { isDelaware, isNycMetro, salaryFloor } from "./rank";
import { hasSponsorHistory } from "./sponsors";

export interface SelectOpts {
  /** Drop roles whose JD rules out sponsorship (don't alert on them at all). */
  skipNoSponsorship: boolean;
  /** Only keep roles posted within this many days (undefined = no age limit). */
  maxAgeDays?: number;
  /** Drop roles the LLM read as out of reach for a new grad (default: true). */
  skipLlmReject?: boolean;
}

/**
 * Did the LLM read this role as out of reach for a new MS grad?
 *
 * Only ever true for a posting that actually got a verdict. With no API key, a
 * failed call, or a run that hit the classification ceiling, `llm` is undefined
 * and the role stays in on the regex path — the LLM can demote a role, never
 * silently swallow one it never looked at.
 */
export function llmRejects(p: Posting): boolean {
  const v = p.llm;
  if (!v) return false;
  return (
    v.newGradFit === "no" ||
    v.seniority === "mid" ||
    v.seniority === "senior" ||
    v.seniority === "exec"
  );
}

// Titles that are out of reach for a new grad. Only consulted when a posting
// has NO verdict: the pre-filter was widened in 2026-09 on the assumption that
// the LLM would do the seniority rejecting, so when it can't (gated out, no
// API key, or the credit ran out — which it did from 2026-10 to 2026-12) the
// old title rule has to come back, or "Staff+ Software Engineer" and
// "Engineering Manager" lead the queue.
const SENIOR_TITLE = new RegExp(
  String.raw`\b(?:senior|sr|staff|principal|lead|manager|director|head|vp|vice president|architect|distinguished)\b`,
  "i",
);
const SENIOR_ASSOCIATE = new RegExp(String.raw`\bsenior associate\b`, "i");
// "Fellow" is two different things, so a bare "fellow" can't be in SENIOR_TITLE.
// Of the 16 "fellow" titles in monitor_seen_jobs on 2026-12-16, the ones that
// START with it are a rank above principal (AMD's "Fellow, Software Development
// Engineering"), while the ones where it follows the role are early-career
// programs ("Software Engineer Fellow", "Graduate Fellow") that must reach Ray.
// "Starts with" allows a prefix cut off by a separator ("AMD - Fellow, …",
// "[Remote] Fellow …"); a plain space does not count, or "Rainmaker Fellow,
// Machine Learning" would read as a rank. Known miss: ranks named with a
// leading word, like Raytheon's "Engineering Fellow" — that spelling is also a
// program title elsewhere ("Software Engineering Fellow").
const FELLOW_RANK = new RegExp(
  String.raw`(?:^|[-–—:|\]]\s*)fellow\b|\b(?:technical|corporate) fellow\b`,
  "i",
);
// A postdoc needs a PhD, so it is beyond a new MS grad whatever it is called.
// The match stage drops these too (POSTDOC_EXCLUDES in config.ts); this catches
// candidates saved before that, for the digest and the weekly report.
// Any hyphen or dash, since some ATSs send U+2011 / U+2013 in titles.
const POSTDOC = new RegExp(String.raw`\bpost[-\u2010-\u2015\s]?doc(?:s|toral|torate)?\b`, "i");

/** Does the title alone say this role is beyond a new grad? */
export function titleLooksSenior(title: string): boolean {
  if (POSTDOC.test(title)) return true;
  // Capital One's "Senior Associate" is an early-career tier, not a senior role.
  if (SENIOR_ASSOCIATE.test(title)) return false;
  return SENIOR_TITLE.test(title) || FELLOW_RANK.test(title);
}

/**
 * Out of reach for a new grad: the LLM said so, or — when there is no verdict
 * at all — the title does. A verdict always wins over the title.
 */
export function outOfReach(p: Posting): boolean {
  return p.llm ? llmRejects(p) : titleLooksSenior(p.title);
}

/**
 * Filter + order the postings to alert on: applies the optional age limit, the
 * sponsorship skip and the LLM's new-grad-fit verdict, then sorts sponsorable
 * roles first and freshest first. Pure + tested.
 */
export function selectAlertable(postings: Posting[], opts: SelectOpts): Posting[] {
  let out = postings;

  if (opts.maxAgeDays != null) {
    const limit = opts.maxAgeDays;
    out = out.filter((p) => {
      const d = postedDays(p.postedOn);
      return d == null || d <= limit; // unknown age passes
    });
  }

  if (opts.skipNoSponsorship) {
    out = out.filter((p) => p.sponsorship !== "no");
  }

  // The point of the wide pre-filter is that the LLM does the rejecting; if we
  // kept everything it rejects, the alerts would be noisier than before.
  if (opts.skipLlmReject !== false) {
    out = out.filter((p) => !outOfReach(p));
  }

  // Order mirrors the job-hunt strategy as Ray set it on 2026-10-28 / 11-23:
  // SWE first, data engineering second; greater NYC first, Delaware/Philly as
  // the backup. (Until 2026-12 this was DE-local > cap-exempt > NYC, from the
  // July "80% data analyst, Delaware" plan — superseded.)
  //
  //   1. never lead with a dead end (no-sponsorship flag or LLM reject)
  //   2. VIABLE employers first — cap-exempt, or real H-1B approvals on file.
  //      This sits above location on purpose: the weekly plan is "NYC cap-exempt,
  //      then NYC companies with a new-grad sponsorship record — and if there is
  //      no record, don't apply". An unproven NYC employer is therefore worth
  //      less than a cap-exempt one in Delaware, and must sort below it.
  //   3. location: NYC metro > DE/Philly > remote-US > elsewhere
  //   4. cap-exempt before cap-subject (no lottery at all beats good odds)
  //   5. role family: SWE > data engineering > ML > data analyst > other
  //   6. higher wage (wage-weighted lottery), then fresher
  const deadEnd = (p: Posting) => (p.sponsorship === "no" || outOfReach(p) ? 1 : 0);
  // A cap-exempt employer counts as viable with no filing history: its
  // petitions skip the lottery, and universities often file under a legal name
  // the index can't reach anyway.
  const unviable = (p: Posting) => (p.capExempt || hasSponsorHistory(p.sponsorHistory) ? 0 : 1);
  const notCapExempt = (p: Posting) => (p.capExempt ? 0 : 1);
  const age = (p: Posting) => postedDays(p.postedOn) ?? 999;

  return [...out].sort(
    (a, b) =>
      deadEnd(a) - deadEnd(b) ||
      unviable(a) - unviable(b) ||
      locationTier(a) - locationTier(b) ||
      notCapExempt(a) - notCapExempt(b) ||
      roleTier(a) - roleTier(b) ||
      (salaryFloor(b.salary) ?? 0) - (salaryFloor(a.salary) ?? 0) ||
      age(a) - age(b),
  );
}

/** NYC metro 0, Delaware/Philadelphia 1, remote-US 2, anywhere else 3. */
export function locationTier(p: Posting): number {
  if (isNycMetro(p.location)) return 0;
  if (isDelaware(p.location)) return 1;
  if (p.remote === true) return 2;
  return 3;
}

const ROLE_TIERS: Record<string, number> = {
  swe: 0,
  "data-engineer": 1,
  ml: 2,
  "data-analyst": 3,
  "analyst-other": 4,
  other: 5,
};

/**
 * SWE 0, data engineering 1, ML 2, data analyst 3, other analyst 4, anything
 * else 5. Uses the LLM's roleFamily when there is one; otherwise falls back to
 * the title, because most postings never get a verdict (the gate skips them
 * for cost, or the run had no API key) and that says nothing about the role.
 */
export function roleTier(p: Posting): number {
  const family = p.llm?.roleFamily ?? familyFromTitle(p.title);
  return ROLE_TIERS[family] ?? 5;
}

/** Best-effort roleFamily from a title alone. Order matters: most specific first. */
export function familyFromTitle(title: string): string {
  const t = title.toLowerCase();
  if (/\b(fde|fdse|sdet|forward[ -]deployed|qa automation|test automation|internal tool(?:s|ing))\b/.test(t)) return "swe";
  if (/\b(data|analytics|etl|platform data) engineer/.test(t)) return "data-engineer";
  if (/machine learning|\bml\b|\bai engineer/.test(t)) return "ml";
  if (/software|developer|full[ -]?stack|back[ -]?end|front[ -]?end|\bswe\b|sde\b|engineer/.test(t)) return "swe";
  if (/data analyst|business intelligence|\bbi\b|analytics/.test(t)) return "data-analyst";
  if (/analyst/.test(t)) return "analyst-other";
  return "other";
}
