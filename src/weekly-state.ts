/**
 * Weekly company report — the Supabase half, shared by `npm run weekly` (CI)
 * and `npm run network` (local only).
 *
 * The record of which weeks already went out lives in `monitor_weekly_report`
 * (see supabase/0006_weekly_report.sql). It stores counts only — never a role,
 * never a person — because its one job is to stop a second send in the same
 * New York week.
 */
import { type WeeklyReport, selectWeeklyCompanies } from "./companies";
import { loadCandidates, sbGetAll, sbInsert } from "./state";
import { loadSponsorIndex, matchSponsor } from "./sponsors";

function intEnv(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

/** Tuning shared by both entrypoints, so the overlay always matches the report. */
export function weeklySettings(): { windowDays: number; maxCompanies: number } {
  return {
    windowDays: intEnv("WEEKLY_WINDOW_DAYS", 7),
    maxCompanies: intEnv("WEEKLY_MAX_COMPANIES", 25),
  };
}

/**
 * Read this week's candidates and build the report. Re-matches every employer
 * against the current USCIS index (when it loads) rather than trusting the
 * history frozen into each snapshot — see `WeeklyOpts.lookup`.
 */
export async function buildWeeklyReport(now: number = Date.now()): Promise<WeeklyReport> {
  const { windowDays } = weeklySettings();
  const candidates = await loadCandidates(windowDays);
  const index = loadSponsorIndex();
  return selectWeeklyCompanies(candidates, {
    windowDays,
    now,
    lookup: index ? (company) => matchSponsor(index, company) : undefined,
  });
}

/** Has a report already been recorded for the week starting on this Monday? */
export async function weeklyReportSent(weekStart: string): Promise<boolean> {
  const path = `monitor_weekly_report?select=week_start&week_start=eq.${encodeURIComponent(weekStart)}`;
  return (await sbGetAll(path, "monitor_weekly_report")).length > 0;
}

/** Record that this week's report went out. Idempotent on the week key. */
export async function recordWeeklyReport(weekStart: string, r: WeeklyReport): Promise<void> {
  await sbInsert(
    "monitor_weekly_report",
    [
      {
        week_start: weekStart,
        companies: r.companies.length,
        roles: r.counts.roles,
        unviable: r.counts.unviable,
      },
    ],
    "resolution=ignore-duplicates",
    "recordWeeklyReport",
  );
}
