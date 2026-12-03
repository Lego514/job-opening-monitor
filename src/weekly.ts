/**
 * The weekly company report — week keys and the Telegram rendering.
 *
 * Pure and unit-tested. Selection lives in src/companies.ts; sending and the
 * once-per-week guard live in src/run-weekly.ts.
 */
import { type CompanyEntry, type CompanyRole, type WeeklyReport } from "./companies";
import { escapeHtml } from "./format";
import { sponsorLine } from "./sponsors";

const DAY_MS = 86_400_000;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Calendar parts of an instant in America/New_York. */
function nyParts(now: number): { y: number; m: number; d: number; weekday: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).formatToParts(new Date(now));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return {
    y: Number(get("year")),
    m: Number(get("month")),
    d: Number(get("day")),
    weekday: WEEKDAYS.indexOf(get("weekday")), // Monday = 0
  };
}

/**
 * `YYYY-MM-DD` of the Monday that starts this instant's America/New_York week.
 *
 * This is the report's identity: GitHub cron is UTC, has no DST and fires hours
 * late, so "is it Monday 08:30 in New York?" is the wrong question (the daily
 * digest learned that the hard way). "Has this week's report gone out?" is the
 * right one, and a Monday key answers it however late — or early — a run lands.
 */
export function weekKeyNY(now: number = Date.now()): string {
  const { y, m, d, weekday } = nyParts(now);
  // Calendar arithmetic on a UTC-noon anchor, so no DST edge can shift the day.
  const monday = Date.UTC(y, m - 1, d, 12) - Math.max(0, weekday) * DAY_MS;
  return new Date(monday).toISOString().slice(0, 10);
}

/** "Nov 30" for a `YYYY-MM-DD` week key. */
export function weekLabel(weekKey: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(
    new Date(`${weekKey}T12:00:00Z`),
  );
}

/** Escape a URL for an HTML attribute (escapeHtml leaves quotes alone). */
export function escapeAttr(s: string): string {
  return escapeHtml(s).replace(/"/g, "&quot;");
}

/** The status tags under an employer: cap-exempt, H-1B record, role count. */
export function companyTags(c: CompanyEntry): string[] {
  const roles = `${c.roleCount} matching role${c.roleCount === 1 ? "" : "s"}`;
  return [
    c.capExempt ? "✅ cap-exempt — no lottery" : null,
    c.history ? sponsorLine(c.history, c.name, c.capExempt) : null,
    roles,
  ].filter((x): x is string => !!x);
}

function ageText(r: CompanyRole): string {
  if (r.ageDays == null) return "";
  return r.ageDays === 0 ? " · today" : ` · ${r.ageDays}d`;
}

function roleLine(r: CompanyRole): string {
  const c = r.candidate;
  const title = escapeHtml(c.title);
  const link = c.url ? `<a href="${escapeAttr(c.url)}">${title}</a>` : title;
  return `   • ${link} — ${escapeHtml(c.location)}${ageText(r)}`;
}

/** One employer block: a paragraph of its own, so the splitter never cuts it. */
export function companyBlock(c: CompanyEntry, i: number): string {
  return [
    `<b>${i + 1}. ${escapeHtml(c.name)}</b>`,
    `   ${escapeHtml(companyTags(c).join(" · "))}`,
    ...c.topRoles.map(roleLine),
  ].join("\n");
}

/**
 * The whole report as one Telegram HTML message (the sender splits it on
 * paragraph boundaries if it overruns 4096).
 *
 * Employer-level on purpose: the decision it feeds is "where do I look for a
 * referral and apply this week", and the plan's "no record, don't apply" rule
 * means the unviable employers get one line, not a list.
 */
export function weeklyMessage(
  r: WeeklyReport,
  weekKey: string,
  opts: { windowDays: number; maxCompanies: number },
): string {
  const header =
    `🗽 <b>NYC employers hiring new-grad SWE / data eng — week of ${escapeHtml(weekLabel(weekKey))}</b>\n` +
    `Roles first seen in the last ${opts.windowDays} days, greater NYC only, at employers that are ` +
    `cap-exempt or have USCIS initial H-1B approvals on file.`;

  const skipped =
    r.counts.unviable > 0
      ? `<i>${r.counts.unviable} more NYC employer${r.counts.unviable === 1 ? " is" : "s are"} hiring ` +
        `but ${r.counts.unviable === 1 ? "has" : "have"} no H-1B record — skipped.</i>`
      : null;
  const footer = `${r.counts.pool} in window · ${r.counts.roles} NYC SWE/DE roles · ${r.companies.length} viable employers`;

  if (r.companies.length === 0) {
    return [header, "No sponsor-viable NYC employer is hiring a matching role this week.", skipped, footer]
      .filter(Boolean)
      .join("\n\n");
  }

  const shown = r.companies.slice(0, opts.maxCompanies);
  const more = r.companies.length - shown.length;
  return [
    header,
    ...shown.map(companyBlock),
    more > 0 ? `<i>…and ${more} more viable employer${more === 1 ? "" : "s"} (raise WEEKLY_MAX_COMPANIES).</i>` : null,
    skipped,
    footer,
  ]
    .filter(Boolean)
    .join("\n\n");
}
