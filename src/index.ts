import { COMPANIES, searchTermsForRun, FILTERS, LOCAL_FILTERS } from "./config";
import { fetchWorkday, fetchJobDetail } from "./adapters/workday";
import { fetchGreenhouse, fetchGreenhouseDetail } from "./adapters/greenhouse";
import { fetchLever } from "./adapters/lever";
import { fetchIcims, fetchIcimsDetail } from "./adapters/icims";
import { fetchJibe } from "./adapters/jibe";
import { fetchClinch } from "./adapters/clinch";
import { fetchAvature } from "./adapters/avature";
import { fetchJaneStreet } from "./adapters/janestreet";
import { fetchAmazon } from "./adapters/amazon";
import { withLocationHint } from "./adapters/location-hint";
import { fetchOracle, fetchOracleDetail } from "./adapters/oracle";
import { fetchPageUp, fetchPageUpDetail, closePageUpBrowser } from "./adapters/pageup";
import { fetchAshby } from "./adapters/ashby";
import { fetchPeopleAdmin } from "./adapters/peopleadmin";
import { fetchGithubList } from "./adapters/githublist";
import { fetchJobSpy } from "./adapters/jobspy";
import { fetchEmailAlerts } from "./adapters/emailalerts";
import {
  fetchSmartRecruiters,
  fetchSmartRecruitersDetail,
} from "./adapters/smartrecruiters";
import { matches, locationAllowed, locationBlocked } from "./match";
import { classifySponsorship, findSalary } from "./sponsorship";
import { detectRemote } from "./remote";
import {
  loadSeenKeys,
  markSeen,
  loadLlmVerdicts,
  saveLlmVerdicts,
  saveCandidates,
  loadSourceHealth,
  saveSourceHealth,
} from "./state";
import {
  classifyFailure,
  healthLine,
  healthMarkdown,
  instrumentFetch,
  lastStatusFor,
  nextState,
  recordedRequests,
  summarize,
  transitionMessage,
  withSource,
  type SourceHealth,
  type SourceOutcome,
} from "./health";
import { appendFileSync } from "node:fs";
import {
  classifyAll,
  creditAlarm,
  creditEscalationMessage,
  CREDIT_RECOVERED_MESSAGE,
  type CreditAction,
  LLM_HEALTH_SOURCE,
  llmEnabled,
  llmFailureWarning,
  LLM_MODEL,
  releaseOnOutage,
} from "./llm";
import { gateSummary, worthClassifying } from "./screen";
import { addToTracker } from "./tracker";
import { sendTelegram } from "./notify/telegram";
import { sendEmail } from "./notify/email";
import { selectAlertable } from "./select";
import { postedDays } from "./recency";
import { normalizedUrlKey } from "./urlkey";
import { isDelaware, isNycMetro } from "./rank";
import { loadSponsorIndex, matchSponsor, type SponsorHistory } from "./sponsors";
// Alert rendering is shared with the daily digest (src/digest.ts) so the two
// never drift apart — see src/format.ts.
import { escapeHtml, metaLine } from "./format";
import { checkEnv, missingEnvMessage, type RunMode } from "./env";
import { type CompanySource, type Posting, postingKey } from "./types";

const DRY_RUN = process.argv.includes("--dry-run");
const SEED = process.argv.includes("--seed"); // mark current matches seen, don't alert
const SKIP_NO_SPONSORSHIP = /^(1|true|yes)$/i.test(process.env.SKIP_NO_SPONSORSHIP ?? "");
// Escape hatch for the old behaviour: write a tracker row for every alertable
// posting. Off by default — see the tracker section in the README. The per-run
// bulk insert turned the tracker into a 4,389-row dumping ground with zero rows
// past Wishlist, i.e. a companion app Ray could not work in. The daily apply
// queue writes the rows now.
const TRACKER_BULK = /^(1|true|yes)$/i.test(process.env.TRACKER_BULK ?? "");

/** Parse a positive-integer env var, falling back if unset/invalid (avoids a
 *  typo'd MAX_AGE_DAYS becoming NaN and silently filtering out every role). */
function intEnv(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}
// Default 14d: with the all-US net, only enrich/alert recent postings (perf + signal).
const MAX_AGE_DAYS = intEnv("MAX_AGE_DAYS", 14);
// Cap how many roles a single run pushes to Telegram/email (the tracker still
// gets them all) so a backlog can't blast a wall of messages.
const MAX_ALERTS_PER_RUN = intEnv("MAX_ALERTS_PER_RUN", 30);
// Hard ceilings on LLM spend. A live run only classifies postings that are NEW
// and not already cached, so this bites only on an abnormal day; a dry run has
// no Supabase cache to lean on, so it stays deliberately tiny.
const LLM_MAX_PER_RUN = intEnv("LLM_MAX_PER_RUN", 80);
const LLM_DRY_RUN_MAX = intEnv("LLM_DRY_RUN_MAX", 15);

/** Dedup on two axes: the company-namespaced key, and the normalized application
 *  URL. The second one exists for the aggregator lists (`githublist`), which
 *  republish roles a direct ATS adapter already returned — same req, different id
 *  and often a different company spelling, so `company:id` alone lets it through
 *  twice. Direct-ATS sources are configured first and win, because only they have
 *  a JD-detail path for enrichment. */
function dedupe(list: Posting[]): Posting[] {
  const byKey = new Map<string, Posting>();
  const seenUrls = new Set<string>();
  for (const p of list) {
    const u = normalizedUrlKey(p.url);
    if (u && seenUrls.has(u)) continue;
    if (u) seenUrls.add(u);
    byKey.set(postingKey(p), p);
  }
  return [...byKey.values()];
}

const runNumber = Number(process.env.GITHUB_RUN_NUMBER) || Math.floor(Date.now() / 900_000);

/** Run a per-search-term fetcher (Workday/Oracle) over this run's terms, deduping
 *  by id. One failing term is logged and skipped; only an all-terms-failed run
 *  hard-throws (so a truly broken tenant surfaces). */
async function fetchByTerms(
  c: CompanySource,
  fetcher: (c: CompanySource, term: string) => Promise<Posting[]>,
): Promise<Posting[]> {
  const byId = new Map<string, Posting>();
  let anyOk = false;
  let lastErr: Error | null = null;
  for (const term of searchTermsForRun(runNumber, c.name)) {
    try {
      for (const p of await fetcher(c, term)) byId.set(p.id, p);
      anyOk = true;
    } catch (e) {
      lastErr = e as Error;
      console.error(`[fetch] ${c.name} (term "${term}"): ${(e as Error).message}`);
    }
  }
  if (!anyOk && lastErr) throw lastErr;
  return [...byId.values()];
}

async function fetchCompany(c: CompanySource): Promise<Posting[]> {
  if (c.ats === "workday") return fetchByTerms(c, fetchWorkday);
  if (c.ats === "oracle") return fetchByTerms(c, fetchOracle);
  if (c.ats === "greenhouse") return fetchGreenhouse(c);
  if (c.ats === "lever") return fetchLever(c);
  if (c.ats === "icims") return fetchIcims(c);
  if (c.ats === "pageup") return fetchPageUp(c);
  if (c.ats === "ashby") return fetchAshby(c);
  if (c.ats === "smartrecruiters") return fetchSmartRecruiters(c);
  if (c.ats === "peopleadmin") return fetchPeopleAdmin(c);
  if (c.ats === "jibe") return fetchJibe(c);
  if (c.ats === "clinch") return fetchClinch(c);
  if (c.ats === "avature") return fetchAvature(c);
  if (c.ats === "janestreet") return fetchJaneStreet(c);
  if (c.ats === "amazon") return fetchAmazon(c);
  if (c.ats === "githublist") return fetchGithubList(c);
  if (c.ats === "jobspy") return fetchJobSpy(c);
  if (c.ats === "emailalerts") return fetchEmailAlerts(c);
  return [];
}

interface CollectResult {
  all: Posting[];
  failed: string[]; // company names whose fetch hard-failed this run
  health: SourceHealth[]; // one row per source: outcome, failed layer, latency
}

async function collectAll(): Promise<CollectResult> {
  instrumentFetch();
  const all: Posting[] = [];
  const failed: string[] = [];
  const outcomes: SourceOutcome[] = [];
  for (const c of COMPANIES) {
    try {
      const postings = await withSource(c.name, () => fetchCompany(c));
      for (const p of postings) {
        p.capExempt = c.capExempt ?? false;
        // Building/campus-only locations get the employer's city (see location-hint.ts).
        if (c.locationHint) {
          p.locationHint = c.locationHint;
          p.location = withLocationHint(p.location, c.locationHint);
        }
      }
      console.log(`[fetch] ${c.name}: ${postings.length}`);
      all.push(...postings);
      outcomes.push({ source: c.name, ok: true });
    } catch (e) {
      // One bad source must not abort the whole run.
      const layer = classifyFailure(e, lastStatusFor(c.name));
      console.error(`[fetch] ${c.name}: FAILED (${layer}) — ${(e as Error).message}`);
      failed.push(c.name);
      outcomes.push({ source: c.name, ok: false, layer, message: (e as Error).message });
    }
  }
  return { all, failed, health: summarize(outcomes, recordedRequests()) };
}

/**
 * Print the run's source health, publish it as the GitHub Actions job summary,
 * and (live runs only) fold it into the per-source state so a source that stays
 * down alerts once. Never fatal: health reporting must not cost the job alerts.
 */
async function reportHealth(health: SourceHealth[], persist: boolean): Promise<void> {
  console.log(healthLine(health));
  const summaryFile = process.env.GITHUB_STEP_SUMMARY;
  if (summaryFile) {
    try {
      appendFileSync(summaryFile, healthMarkdown(health));
    } catch (e) {
      console.warn(`[health] could not write the job summary: ${(e as Error).message}`);
    }
  }
  if (!persist) return;
  try {
    const prev = await loadSourceHealth();
    const now = new Date().toISOString();
    const changes = health.map((h) => nextState(prev.get(h.source), h, now));
    await saveSourceHealth(changes.map((c) => c.state));
    const msg = transitionMessage(changes);
    if (msg) await sendTelegram(msg);
  } catch (e) {
    const err = e as Error;
    console.warn(
      err.name === "MissingTableError"
        ? "[health] table monitor_source_health is missing — run supabase/0005_source_health.sql once in the Supabase SQL editor."
        : `[health] could not update per-source state: ${err.message}`,
    );
  }
}

/** Fetch the JD and attach sponsorship + salary signals (Workday postings only). */
async function enrich(p: Posting): Promise<void> {
  p.sponsorship = "unknown";
  try {
    let detail: { description: string; locations: string[] } | null = null;
    if (p.description) detail = { description: p.description, locations: [] }; // adapter gave it (Lever)
    // Both Workday host shapes: dedicated myworkdayjobs, and the shared
    // myworkdaysite the university tenants (UPenn) sit on.
    else if (p.url.includes("myworkdayjobs.com") || p.url.includes("myworkdaysite.com"))
      detail = await fetchJobDetail(p.url);
    else if (p.oracleDetail) detail = await fetchOracleDetail(p.oracleDetail);
    else if (p.detailApi) detail = await fetchGreenhouseDetail(p.detailApi);
    else if (p.pageupDetail) detail = await fetchPageUpDetail(p.pageupDetail);
    else if (p.srDetail) detail = await fetchSmartRecruitersDetail(p.srDetail);
    else if (p.icimsDetail) detail = await fetchIcimsDetail(p.icimsDetail);
    if (!detail) return;

    const { description, locations } = detail;
    const cls = classifySponsorship(description);
    p.sponsorship = cls.status;
    p.sponsorshipReason = cls.reason;
    // Keep an adapter-provided salary when the JD prose states no number — the
    // aggregator boards (JobSpy) publish a structured pay range that the JD text
    // itself often doesn't repeat, and the wage tier in select.ts reads this.
    p.salary = findSalary(description) ?? p.salary ?? null;
    // Same rule for remote: a board's structured is_remote flag is stronger
    // evidence than JD prose, so the scan can only ever add the flag.
    p.remote = detectRemote(description) || p.remote === true;
    // Keep a bounded slice of the JD for the LLM stage, so classification never
    // has to re-fetch the detail page it already paid for. Seniority and
    // sponsorship language lives near the top; the tail is benefits boilerplate.
    p.jdText = description.slice(0, 6000);
    // Resolve the listing's opaque "N Locations" to the real cities.
    if (locations.length) p.location = withLocationHint(locations.join(" · "), p.locationHint);
  } catch (e) {
    console.error(`[detail] ${p.company} — ${p.title}: ${(e as Error).message}`);
  }
}

/** Enrich many postings with bounded concurrency (the JD detail fetch is the bottleneck). */
async function enrichAll(posts: Posting[], concurrency = 8): Promise<void> {
  let i = 0;
  const worker = async () => {
    while (i < posts.length) await enrich(posts[i++]);
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, posts.length) }, worker));
}

/**
 * Attach each posting's employer H-1B filing history from `data/sponsors.json`.
 *
 * Runs BEFORE `selectAlertable`, because the ordering uses it. Results are
 * memoized per company name — a run routinely carries dozens of roles from the
 * same employer, and the fuzzy pass is the only non-trivial work here. A missing
 * index is a no-op: every posting keeps `sponsorHistory` undefined and the alert
 * looks exactly as it did before this feature existed.
 */
function attachSponsorHistory(posts: Posting[]): void {
  const index = loadSponsorIndex();
  if (!index) return;
  const byCompany = new Map<string, SponsorHistory>();
  for (const p of posts) {
    let h = byCompany.get(p.company);
    if (!h) {
      h = matchSponsor(index, p.company);
      byCompany.set(p.company, h);
    }
    p.sponsorHistory = h;
  }
}

/** `[sponsor]` log line: how much of this run's alert set the index could speak to. */
function sponsorSummary(posts: Posting[]): string {
  const seen = new Map<string, SponsorHistory | undefined>();
  for (const p of posts) if (!seen.has(p.company)) seen.set(p.company, p.sponsorHistory);
  const vals = [...seen.values()];
  const matched = vals.filter((h) => h && h.confidence !== "none");
  const fuzzy = matched.filter((h) => h?.confidence === "fuzzy").length;
  const approvals = matched.reduce((n, h) => n + (h?.initialApprovals ?? 0), 0);
  return (
    `[sponsor] matched ${matched.length}/${vals.length} alertable employers ` +
    `(${fuzzy} fuzzy, ${approvals.toLocaleString("en-US")} initial H-1B approvals in view).`
  );
}

function breakdown(list: Posting[]): string {
  const actionable = list.filter((p) => p.sponsorship !== "no").length;
  return `${actionable} sponsorable, ${list.length - actionable} flagged`;
}

function telegramMessage(list: Posting[], extra = 0): string {
  const lines = list.map((p) => {
    const meta = metaLine(p);
    const tag = p.sponsorship === "no" ? "⛔ " : "";
    return (
      `${tag}<b>${escapeHtml(p.company)}</b>: ${escapeHtml(p.title)}\n  ${escapeHtml(p.location)}` +
      (meta ? `\n  ${escapeHtml(meta)}` : "") +
      `\n  ${p.url}`
    );
  });
  const more = extra > 0 ? `\n\n…and ${extra} more — see the tracker.` : "";
  return `🔔 ${list.length + extra} new role(s) — ${breakdown(list)}:\n\n${lines.join("\n\n")}${more}`;
}

function emailHtml(list: Posting[], extra = 0): string {
  const items = list
    .map((p) => {
      const meta = metaLine(p);
      const tag = p.sponsorship === "no" ? "⛔ " : "";
      return (
        `<li>${tag}<strong>${escapeHtml(p.company)}</strong> — <a href="${p.url}">${escapeHtml(p.title)}</a>` +
        `<br><small>${escapeHtml(p.location)}${meta ? ` · ${escapeHtml(meta)}` : ""}</small></li>`
      );
    })
    .join("");
  const more = extra > 0 ? `<p>…and ${extra} more — see the tracker.</p>` : "";
  return `<p>${list.length + extra} new role(s) matched — ${breakdown(list)}:</p><ul>${items}</ul>${more}`;
}

/** What the classification stage tells the rest of the run. */
interface ClassifyOutcome {
  /** Posting keys to keep out of BOTH the alerts and `seen` (fail closed). */
  held: Set<string>;
  /** A non-fatal Telegram warning, when screening degraded this run. */
  warning: string | null;
  /** What this run says about the Anthropic credit; null when no call told us. */
  credit: "ok" | "exhausted" | null;
}

const NO_CLASSIFICATION: ClassifyOutcome = { held: new Set(), warning: null, credit: null };

/**
 * Run the LLM classification stage over `posts`, attaching verdicts in place.
 *
 * No-ops entirely without an API key — that is the regex-only fallback path, and
 * it is the normal local configuration (nothing is held back in that case: the
 * run is *designed* to be regex-only, rather than degraded into it). `useCache`
 * is off for a dry run, which has no Supabase credentials at all.
 *
 * `posts` is the whole ranked queue, not the gated subset: a cached verdict is
 * free and worth applying to anything, so the gate is passed *into* classifyAll
 * and only decides which postings are actually sent.
 */
async function classifyStage(
  posts: Posting[],
  max: number,
  useCache: boolean,
): Promise<ClassifyOutcome> {
  if (!llmEnabled() || posts.length === 0) return NO_CLASSIFICATION;
  const cache = useCache ? await loadLlmVerdicts(posts.map(postingKey)) : undefined;
  const r = await classifyAll(posts, { cache, max, gate: worthClassifying });
  if (useCache) await saveLlmVerdicts(r.fresh, LLM_MODEL);
  console.log(
    `[llm] classified ${r.classified} postings, ~$${r.costUsd.toFixed(4)} ` +
      `(${r.cached} from cache, ${r.failed} failed, ${r.deferred} deferred, ` +
      `${r.skipped} gated out) — ${LLM_MODEL}`,
  );
  return {
    held: r.held,
    warning: llmFailureWarning(r),
    credit: r.creditExhausted ? "exhausted" : r.classified > 0 ? "ok" : null,
  };
}

/**
 * Fold this run's credit outcome into the cross-run streak (see creditAlarm) and
 * send the escalation or recovery message it calls for. Never fatal: if the
 * state can't be read or written, the run falls back to the plain warning.
 */
async function trackCredit(
  credit: ClassifyOutcome["credit"],
  released: number,
): Promise<CreditAction> {
  if (!credit) return null; // no call this run: neither reset nor extend the streak
  try {
    const prev = (await loadSourceHealth()).get(LLM_HEALTH_SOURCE);
    const { state, action } = creditAlarm(prev, credit, new Date().toISOString());
    await saveSourceHealth([state]);
    if (action === "escalate") await sendTelegram(creditEscalationMessage(state, released));
    if (action === "recovered") await sendTelegram(CREDIT_RECOVERED_MESSAGE);
    return action;
  } catch (e) {
    console.warn(`[llm] could not update the credit streak: ${(e as Error).message}`);
    return null;
  }
}

async function main(): Promise<void> {
  // Check secrets BEFORE the expensive fetch — a missing one used to surface
  // only at the first Supabase call, ~3 minutes and every source later.
  const mode: RunMode = DRY_RUN ? "dry-run" : SEED ? "seed" : "live";
  const { missing, degraded } = checkEnv(process.env, mode);
  if (missing.length > 0) throw new Error(missingEnvMessage(missing, mode));
  for (const d of degraded) console.warn(`[env] ${d}`);

  const { all: fetched, failed, health } = await collectAll();
  await reportHealth(health, !DRY_RUN && !SEED);
  // Roles in the two target regions (greater NYC first, DE/Philly backup) get
  // the wider filter; everywhere else stays strict.
  const filtersFor = (p: Posting) =>
    isNycMetro(p.location) || isDelaware(p.location) ? LOCAL_FILTERS : FILTERS;
  const prefiltered = dedupe(fetched.filter((p) => matches(p, filtersFor(p))));
  // Recency filter BEFORE enrichment — caps the (now all-US) volume so we only
  // fetch JD details for postings recent enough to be worth alerting on.
  const recent = prefiltered.filter((p) => {
    const d = postedDays(p.postedOn);
    return d == null || d <= MAX_AGE_DAYS;
  });
  // A live or seed run drops everything already in `seen` right after this, so
  // their JDs were fetched for nothing: on 2026-12-14 only 956 of 2,508 matches
  // were new, yet every one got a detail request, and Greenhouse answered 598 of
  // them with 429. A dry run has no `seen` (empty set), so it enriches everything.
  const seen = DRY_RUN ? new Set<string>() : await loadSeenKeys();
  await enrichAll(recent.filter((p) => !seen.has(postingKey(p))));
  // Re-check location against the real cities resolved from each JD; keep roles
  // the JD marks as remote-eligible regardless of their tagged city.
  const matchedList = recent.filter((p) => {
    const f = filtersFor(p);
    return (
      !locationBlocked(p.location, f.blockLocations) &&
      (p.remote || locationAllowed(p.location, f.allowLocations))
    );
  });

  const flagged = matchedList.filter((p) => p.sponsorship === "no").length;
  console.log(
    `[match] ${matchedList.length} matched (US, ≤${MAX_AGE_DAYS}d) of ${fetched.length} fetched (${flagged} flagged no-sponsorship).`,
  );

  const opts = { skipNoSponsorship: SKIP_NO_SPONSORSHIP };
  // Cross-reference every matched employer against USCIS H-1B filings. Cheap
  // (one in-memory map lookup per distinct company) and needed before ranking.
  attachSponsorHistory(matchedList);

  if (DRY_RUN) {
    // A dry run has no Supabase cache to amortize against, so classification is
    // capped hard: rank first, spend on the top of the list only, then re-rank
    // with the verdicts applied (unclassified roles pass through untouched).
    // The gate is reported over the WHOLE ranked set, not the slice, because
    // that ratio is the thing a dry run exists to measure — a live run diffs
    // against `seen` first, so its queue is a fraction of this size.
    const candidates = selectAlertable(matchedList, { ...opts, skipLlmReject: false });
    console.log(gateSummary(candidates));
    await classifyStage(
      candidates.filter(worthClassifying).slice(0, LLM_DRY_RUN_MAX),
      LLM_DRY_RUN_MAX,
      false,
    );
    const ranked = selectAlertable(matchedList, opts);
    for (const p of ranked) {
      const meta = metaLine(p);
      console.log(`  • [${p.company}] ${p.title} — ${p.location}${meta ? ` · ${meta}` : ""}\n    ${p.url}`);
    }
    console.log(sponsorSummary(ranked));
    console.log(
      `[dry-run] ${ranked.length} would alert (skipNoSponsorship=${SKIP_NO_SPONSORSHIP}, maxAgeDays=${MAX_AGE_DAYS}).`,
    );
    return;
  }

  const fresh = matchedList.filter((p) => !seen.has(postingKey(p)));

  if (SEED) {
    await markSeen(fresh);
    console.log(`[seed] recorded ${fresh.length} current postings as seen; no alerts sent.`);
    return;
  }

  // Classify only what's genuinely new — never the ~2900 that match every run —
  // and, within that, only what the gate says could plausibly reach the daily
  // queue. Cached verdicts make a re-run or a reappearing role free. Rank order
  // first, so if the ceiling bites it bites the least promising roles.
  const queue = selectAlertable(fresh, { ...opts, skipLlmReject: false });
  console.log(gateSummary(queue));
  const classified = await classifyStage(queue, LLM_MAX_PER_RUN, true);
  const { warning, credit } = classified;
  // A held-back posting was either never looked at (ceiling, or a run that gave
  // up on a dead API) or looked at and failed. Alerting on it unscreened AND
  // marking it seen would burn its verdict, so for a BLIP — a 429, a timeout,
  // the ceiling — hold it back: the next run has budget to spare.
  //
  // A billing outage is not a blip. Until a human tops up the credit every run
  // fails the same way, so holding back hides the role for as long as the outage
  // lasts — and the held roles are exactly the gated-in ones Ray wants most.
  // From 2026-10 to 2026-12 that meant ~700 NYC / DE / cap-exempt / remote roles
  // a run were held, run after run, while only the gated-out ones elsewhere ever
  // alerted. So on credit exhaustion, release them unscreened (the title-based
  // seniority guard in selectAlertable still applies) rather than hide them.
  const held = releaseOnOutage(classified.held, credit);
  if (held.size === 0 && classified.held.size > 0) {
    console.log(
      `[llm] credit exhausted — releasing ${classified.held.size} role(s) unscreened ` +
        `instead of holding them back indefinitely.`,
    );
  }
  const considered = held.size ? fresh.filter((p) => !held.has(postingKey(p))) : fresh;

  const alertable = selectAlertable(considered, opts);
  console.log(sponsorSummary(alertable));
  console.log(
    `[diff] ${fresh.length} new; ${alertable.length} to alert` +
      (held.size ? `; ${held.size} held back for the next run` : "") + ".",
  );

  // Record everything we considered (including aged-out / skipped) BEFORE
  // alerting: if a downstream alert fails we'd rather miss one than re-blast
  // the whole batch next run (which is exactly what happened when markSeen ran
  // last). Deferred postings are deliberately NOT recorded.
  await markSeen(considered);

  if (alertable.length > 0) {
    const shown = alertable.slice(0, MAX_ALERTS_PER_RUN);
    const extra = alertable.length - shown.length;
    // The tracker is NOT a copy of the firehose any more: the daily apply queue
    // is what creates `applications` rows, because those are the roles Ray is
    // actually working. TRACKER_BULK=1 restores the old per-run bulk insert.
    if (TRACKER_BULK) await addToTracker(alertable);
    // Snapshot them for the daily apply queue (see src/digest.ts). Everything
    // the digest needs to rank and explain a role — LLM verdict, sponsor
    // history, salary — exists only here, in memory, right now. This is also
    // why dropping the bulk tracker insert loses nothing: the pool keeps it all.
    await saveCandidates(alertable);
    await sendTelegram(telegramMessage(shown, extra));
    await sendEmail(`${alertable.length} new job match(es)`, emailHtml(shown, extra));
  }

  // Say it out loud when the alerts above are regex-only. One degraded run is
  // non-fatal on purpose: it still did its job for everything that isn't held
  // back. A credit outage that outlasts UNHEALTHY_AFTER runs swaps this per-run
  // warning for the once-a-day escalation (trackCredit).
  const creditAction = await trackCredit(credit, classified.held.size - held.size);
  if (warning && creditAction !== "escalate" && creditAction !== "quiet") {
    await sendTelegram(warning);
  }

  // Warn only when several sources fail at once (a systemic issue like a network
  // blip). One persistently-broken source is reported once, by reportHealth,
  // after UNHEALTHY_AFTER consecutive failed runs.
  if (failed.length >= 3) {
    await sendTelegram(`⚠️ ${failed.length} sources failed to fetch this run: ${failed.join(", ")}`);
  }
  console.log(
    `[done] alerted ${Math.min(alertable.length, MAX_ALERTS_PER_RUN)}/${alertable.length}, recorded ${considered.length} new` +
      (held.size ? `, ${held.size} held back unscreened` : "") +
      (failed.length ? `, ${failed.length} sources failed` : "") + ".",
  );

  // Last, so every alert above has already gone out: the red run is the alarm.
  if (creditAction === "escalate") {
    console.error("[llm] credit exhausted for several runs — failing this run on purpose (once a day).");
    process.exitCode = 1;
  }
}

// The PageUp adapter's headless Chromium keeps the event loop alive, so it has
// to be torn down on every exit path — including the error one, or a failing run
// would hang until the workflow's timeout instead of failing fast.
main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(closePageUpBrowser);
