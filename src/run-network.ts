/**
 * Networking overlay — LOCAL-ONLY entrypoint (`npm run network`).
 *
 * Joins this week's company report with the people in Ray's LinkedIn
 * connections log and writes `Network_Targets_<YYYY-MM-DD>.md` NEXT TO the repo
 * (in 0518job/), never inside it.
 *
 * PRIVACY RULE — the log names third parties and links their profiles, and this
 * repo is public:
 *  - the log is read from disk here and nowhere else; no workflow runs this;
 *  - nothing derived from it is written to Supabase, GitHub or any service —
 *    the only network calls are the Supabase READ of company-level candidates
 *    and, with `--send`, one message to Ray's own Telegram chat;
 *  - stdout carries aggregate counts only, so a pasted terminal log leaks nothing.
 *
 * Env: NETWORK_LOG_PATH (default ../LinkedIn_Connections_Log.md relative to the
 * repo root), NETWORK_OUT_DIR (default: the repo's parent directory).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { todayKeyNY } from "./digest";
import { checkEnv, missingEnvMessage } from "./env";
import { parsePeople } from "./network-log";
import { buildOverlay, overlayMarkdown, overlayTelegram } from "./network-overlay";
import { sendTelegram } from "./notify/telegram";
import { loadSponsorIndex } from "./sponsors";
import { MissingTableError } from "./state";
import { weekKeyNY } from "./weekly";
import { buildWeeklyReport } from "./weekly-state";

const SEND = process.argv.includes("--send");
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function fromRepo(p: string): string {
  return isAbsolute(p) ? p : resolve(REPO_ROOT, p);
}

/** True when `p` sits inside the repo — the one place the output must never land. */
function insideRepo(p: string): boolean {
  const rel = relative(REPO_ROOT, p);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

async function main(): Promise<void> {
  const logPath = fromRepo(process.env.NETWORK_LOG_PATH || "../LinkedIn_Connections_Log.md");
  if (!existsSync(logPath)) {
    // Not an error: the overlay is optional, and a machine without the log
    // (a fresh clone, CI by accident) should say so and stop cleanly.
    console.log(`[network] no connections log at ${logPath} — set NETWORK_LOG_PATH. Nothing to do.`);
    return;
  }
  const outDir = fromRepo(process.env.NETWORK_OUT_DIR || "..");
  if (insideRepo(outDir)) {
    throw new Error(`NETWORK_OUT_DIR resolves inside the repo (${outDir}) — the report names third parties and must live outside it.`);
  }

  const { missing } = checkEnv(process.env, "network");
  if (missing.length > 0) throw new Error(missingEnvMessage(missing, "network"));

  const people = parsePeople(readFileSync(logPath, "utf8"));
  const now = Date.now();
  const report = await buildWeeklyReport(now);
  const overlay = buildOverlay(report, people, loadSponsorIndex());

  const day = todayKeyNY(now);
  const week = weekKeyNY(now);
  const outPath = resolve(outDir, `Network_Targets_${day}.md`);
  writeFileSync(outPath, overlayMarkdown(overlay, week, day), "utf8");

  const c = overlay.counts;
  console.log(
    `[network] ${c.people} people parsed (${c.connected} connected, ${c.pending} pending), ` +
      `${c.withEmployer} with an employer; ${report.companies.length} viable companies this week, ` +
      `${overlay.known.length} where you know someone (${c.matchedPeople} people matched).`,
  );
  console.log(`[network] wrote ${outPath}`);

  if (SEND) {
    if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_CHAT_ID) {
      console.warn("[network] --send needs TELEGRAM_BOT_TOKEN/CHAT_ID in .env — not sent.");
      return;
    }
    const ok = await sendTelegram(overlayTelegram(overlay, week));
    console.log(ok ? "[network] sent to your Telegram chat." : "[network] Telegram send failed (see above).");
  }
}

main().catch((e) => {
  if (e instanceof MissingTableError) console.error(`[network] ${e.message}`);
  else console.error(`[network] ${(e as Error).message}`);
  process.exitCode = 1;
});
