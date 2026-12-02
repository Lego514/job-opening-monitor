/**
 * Up-front environment checks.
 *
 * Without these, a missing secret isn't caught until `state.ts` first touches
 * Supabase — which happens *after* the ~3-minute fetch/enrich of every source.
 * The run burns its whole budget and then dies on the last step. Checking here
 * turns that into a one-second, actionable failure.
 */

export type RunMode = "dry-run" | "seed" | "live" | "digest" | "weekly" | "network";

/**
 * Hard requirements per mode. A monitor dry run neither reads nor writes state.
 *
 * `digest` is the daily apply queue (src/run-digest.ts). Unlike a monitor dry
 * run, even `digest --dry-run` reads the real candidate pool out of Supabase —
 * it only skips *sending* and *recording* — so the credentials are required
 * either way. The same holds for `weekly` (the weekly company report,
 * src/run-weekly.ts) and `network` (its local-only networking overlay,
 * src/run-network.ts): both read this week's candidates from Supabase.
 */
const REQUIRED: Record<RunMode, string[]> = {
  "dry-run": [],
  seed: ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"],
  live: ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"],
  digest: ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"],
  weekly: ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"],
  network: ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"],
};

export interface EnvCheck {
  /** Absent vars the mode cannot run without. */
  missing: string[];
  /** Present-but-incomplete channels: the run still works, minus that output. */
  degraded: string[];
}

/**
 * Classify the environment for a run mode.
 *
 * Optional channels stay optional — email in particular is documented as
 * opt-in, so a missing Resend key must not fail the run. But a silently
 * unconfigured channel is how you end up "succeeding" every 15 minutes while
 * never receiving an alert, so each one is reported before the work starts.
 */
export function checkEnv(env: NodeJS.ProcessEnv, mode: RunMode): EnvCheck {
  const missing = REQUIRED[mode].filter((k) => !env[k]);
  const degraded: string[] = [];

  // The LLM stage is an enhancement, never a requirement: with no key the run
  // still fetches, matches and alerts on the regex path exactly as it did
  // before. It is normally unset locally and set as a repo secret in CI, so
  // saying so out loud is what separates "working as designed" from a silent
  // downgrade. A seed run alerts on nothing, so it never classifies.
  if ((mode === "live" || mode === "dry-run") && !env.ANTHROPIC_API_KEY) {
    degraded.push("ANTHROPIC_API_KEY — LLM classification off, regex fallback");
  }

  if (mode === "live") {
    // A monitor run only writes tracker rows through the TRACKER_BULK escape
    // hatch now — the daily apply queue is what fills the tracker. Still worth
    // reporting, since an unset id makes that hatch silently do nothing.
    if (!env.TRACKER_USER_ID) degraded.push("TRACKER_USER_ID — no tracker rows (the daily queue writes them now)");
    if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) degraded.push("TELEGRAM_BOT_TOKEN/CHAT_ID — no Telegram alerts");
    if (!env.RESEND_API_KEY || !env.ALERT_EMAIL_TO || !env.ALERT_EMAIL_FROM) degraded.push("RESEND_API_KEY/ALERT_EMAIL_TO/FROM — no email alerts");
  }

  // The digest neither fetches nor classifies; it reads what the monitor already
  // stored. Its two soft dependencies are the channel it speaks on and the
  // tracker it reads back — without the latter it can't tell which roles Ray has
  // already applied to, so it would re-queue them.
  if (mode === "digest") {
    if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) degraded.push("TELEGRAM_BOT_TOKEN/CHAT_ID — no Telegram digest");
    if (!env.TRACKER_USER_ID) degraded.push("TRACKER_USER_ID — no tracker rows for the queue, and can't skip roles already applied to");
  }

  // The weekly report's only output is the message, so a missing channel means
  // the run does nothing at all — worth saying before it "succeeds". (The
  // overlay writes a local file and only needs Telegram for --send, checked there.)
  if (mode === "weekly" && (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID)) {
    degraded.push("TELEGRAM_BOT_TOKEN/CHAT_ID — no Telegram report (the week will NOT be recorded as sent)");
  }

  return { missing, degraded };
}

/** Human-readable failure text naming both places the value has to be set. */
export function missingEnvMessage(missing: string[], mode: RunMode): string {
  return (
    `Missing required env for a ${mode} run: ${missing.join(", ")}. ` +
    `Set it in .env for local runs, or as a GitHub Actions repo secret for the cron ` +
    `(Settings → Secrets and variables → Actions).`
  );
}
