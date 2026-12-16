/**
 * Weekly company report — entrypoint (`npm run weekly`, `.github/workflows/weekly-report.yml`).
 *
 * Replaces the daily apply queue as the scheduled output: one Monday message
 * listing the greater-NYC employers that are hiring new-grad SWE / data eng this
 * week AND can sponsor (cap-exempt, or USCIS initial H-1B approvals). Like the
 * digest it fetches nothing — it reads the candidate snapshots the monitor
 * already wrote.
 *
 * Company-level only. The networking overlay that joins this list with the
 * people Ray knows is a separate, local-only command (src/run-network.ts) and
 * never runs here.
 *
 * `--dry-run` prints the message and records nothing.
 */
import { checkEnv, missingEnvMessage } from "./env";
import { sendTelegram } from "./notify/telegram";
import { MissingTableError } from "./state";
import { weekKeyNY, weeklyMessage } from "./weekly";
import { buildWeeklyReport, recordWeeklyReport, weeklyReportSent, weeklySettings } from "./weekly-state";

const DRY_RUN = process.argv.includes("--dry-run");

async function main(): Promise<void> {
  const { missing, degraded } = checkEnv(process.env, "weekly");
  if (missing.length > 0) throw new Error(missingEnvMessage(missing, "weekly"));
  for (const d of degraded) console.warn(`[env] ${d}`);

  const now = Date.now();
  const week = weekKeyNY(now);
  const settings = weeklySettings();

  // Two cron lines fire every Monday (GitHub cron has no DST) and either may
  // land hours late, so the guard is the data, not the clock: the first run of
  // the New York week sends, every later one finds the row and stops.
  if (!DRY_RUN && (await weeklyReportSent(week))) {
    console.log(`[weekly] report for the week of ${week} already sent — nothing to do.`);
    return;
  }

  const report = await buildWeeklyReport(now);
  const message = weeklyMessage(report, week, settings);
  console.log(
    `[weekly] week of ${week}: ${report.counts.pool} candidates in ${settings.windowDays}d, ` +
      `${report.counts.roles} NYC SWE/DE roles, ${report.companies.length} viable employers, ` +
      `${report.counts.unviable} skipped (no H-1B record).`,
  );

  if (DRY_RUN) {
    console.log("\n----- would send -----\n");
    console.log(message);
    console.log(`\n----- ${message.length} chars, nothing sent or recorded -----`);
    return;
  }

  // Recorded only when Telegram accepted every part: a failed send must leave
  // the week open for the backup cron line (or a manual re-run) to deliver.
  const sent = await sendTelegram(message);
  if (!sent) {
    throw new Error("Telegram did not accept the weekly report — week left unrecorded so a re-run can send it.");
  }
  await recordWeeklyReport(week, report);
  console.log(`[weekly] sent and recorded the week of ${week}.`);
}

main().catch((e) => {
  // A missing migration has an obvious fix, so say the fix instead of a stack.
  if (e instanceof MissingTableError) console.error(`[weekly] ${e.message}`);
  else console.error(e);
  process.exitCode = 1;
});
