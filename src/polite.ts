// Request pacing per host group, and retry on a real rate limit.
//
// Until 2026-12 every adapter fired requests as fast as it could. Two hosts
// started answering 429 for most of a run:
//
// - Greenhouse's board API rate-limits. The JD-detail stage sent a detail
//   request for every recent match, eight at a time, and 598 Greenhouse ones
//   came back 429 (run of 2026-12-14). That is a real limit: going slower, and
//   waiting when told to, works.
// - Workday tenants moved behind Cloudflare, which answers many of our requests
//   with a 429 carrying `cf-mitigated: challenge`. That is a bot challenge, not
//   a rate limit. Most tenants got it on every request, from a home IP too and
//   again after waiting; a few (Comcast) let some requests through and not
//   others. Getting past it would mean impersonating a browser, which this
//   monitor does not do, so a challenge is reported as "blocked" and never
//   retried.
//
// Groups are by host family, not exact host: every Workday tenant sits behind
// the same front door, and Greenhouse serves every board from one API host.

export interface GroupLimits {
  concurrency: number; // requests in flight at once, across the whole group
  minIntervalMs: number; // minimum gap between two request starts in the group
}

export const GROUP_LIMITS: Record<string, GroupLimits> = {
  greenhouse: { concurrency: 2, minIntervalMs: 150 },
  workday: { concurrency: 1, minIntervalMs: 250 },
};

const RETRY_STATUSES = new Set([429, 503]);
const BASE_BACKOFF_MS = 2_000;
const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_MAX_RETRIES = 2;
// A server asking for more than this is not going to be ready within the run;
// the group still backs off this long, but that request is not retried.
const DEFAULT_MAX_DELAY_MS = 30_000;
// Total cooldown a group may add in one run. A run has a 40-minute ceiling and
// a healthy one takes ~11, so a host that keeps limiting costs a few minutes at
// most; then the group is paused for the rest of the run instead of being sent
// requests it has asked us to stop sending.
const DEFAULT_WAIT_BUDGET_MS = 180_000;

/** The pacing group a URL belongs to, or null for an unthrottled host. */
export function hostGroup(url: string): string | null {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return null;
  }
  if (host === "boards-api.greenhouse.io") return "greenhouse";
  if (host.endsWith(".myworkdayjobs.com") || host.endsWith(".myworkdaysite.com")) return "workday";
  return null;
}

/** Cloudflare's bot challenge: a 403/429 with `cf-mitigated: challenge`. */
export function isBotChallenge(res: Response): boolean {
  return res.headers.get("cf-mitigated") === "challenge";
}

/** Thrown by adapters when a bot challenge answered instead of the API. */
export class BlockedError extends Error {
  override name = "BlockedError";
}

/** Thrown, without sending, once a group's wait budget for the run is spent. */
export class RateLimitedError extends Error {
  override name = "RateLimitedError";
}

/** Drop a body nobody will read, so its connection goes back to the pool. Never throws. */
export async function discard(res: Response): Promise<void> {
  try {
    await res.body?.cancel();
  } catch {
    // Already read or already errored: there is nothing left to free.
  }
}

/**
 * How long to wait before retrying a 429/503: the server's Retry-After (seconds,
 * or an HTTP date) when it sent a usable one, else exponential backoff with
 * jitter (half to full of BASE_BACKOFF_MS · 2^attempt).
 */
export function retryDelayMs(
  retryAfter: string | null,
  attempt: number,
  now: number,
  random: () => number = Math.random,
): number {
  if (retryAfter !== null) {
    const trimmed = retryAfter.trim();
    if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
    const at = Date.parse(trimmed);
    if (!Number.isNaN(at)) return Math.max(0, at - now);
  }
  return Math.round(BASE_BACKOFF_MS * 2 ** attempt * (0.5 + 0.5 * random()));
}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export interface PoliteOptions {
  fetch?: FetchFn;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  limits?: Record<string, GroupLimits>;
  timeoutMs?: number;
  maxRetries?: number;
  maxDelayMs?: number;
  waitBudgetMs?: number;
}

/** One group's shared state: a counting semaphore, start spacing, cooldown and wait budget. */
class GroupGate {
  private active = 0;
  private readonly waiting: (() => void)[] = [];
  private nextStartAt = 0;
  private cooldownUntil = 0;
  private budgetMs: number;
  /** Set once the budget can't cover a cooldown: the group sends nothing more this run. */
  pausedAfterStatus: number | null = null;

  constructor(
    private readonly limits: GroupLimits,
    private readonly now: () => number,
    private readonly sleep: (ms: number) => Promise<void>,
    budgetMs: number,
  ) {
    this.budgetMs = budgetMs;
  }

  async run<T>(fn: () => Promise<T>): Promise<T> {
    await this.acquire();
    try {
      // Re-check after every sleep: another request may have pushed the start
      // time or a cooldown further out while this one slept.
      for (;;) {
        const startAt = Math.max(this.nextStartAt, this.cooldownUntil);
        const wait = startAt - this.now();
        if (wait <= 0) break;
        await this.sleep(wait);
      }
      this.nextStartAt = this.now() + this.limits.minIntervalMs;
      return await fn();
    } finally {
      this.release();
    }
  }

  /**
   * Hold every request in the group until `ms` from now. The budget pays only
   * for what this adds to a cooldown already running, so two requests limited
   * at the same moment cost one wait, not two. When the budget can't pay, the
   * group is paused for the rest of the run and this returns false.
   */
  coolDown(ms: number, status: number): boolean {
    const now = this.now();
    const until = Math.max(this.cooldownUntil, now + ms);
    const extension = until - Math.max(now, this.cooldownUntil);
    if (extension > this.budgetMs) {
      this.pausedAfterStatus = status;
      return false;
    }
    this.budgetMs -= extension;
    this.cooldownUntil = until;
    return true;
  }

  private acquire(): Promise<void> {
    if (this.active < this.limits.concurrency) {
      this.active++;
      return Promise.resolve();
    }
    return new Promise((resolve) => this.waiting.push(resolve));
  }

  private release(): void {
    const next = this.waiting.shift();
    if (next) next(); // hand the slot straight over; `active` stays the same
    else this.active--;
  }
}

/**
 * A fetch that paces requests per host group and retries a real rate limit.
 * Every attempt gets its own timeout (combined with the caller's signal, if
 * any), so a retry is not cut short by the first attempt's deadline. Returns
 * the final Response, which may still be a 429/503 or a bot challenge: the
 * caller decides what that means, as it did before. Throws RateLimitedError,
 * without sending, once the group is paused for the run.
 */
export function createPoliteFetch(opts: PoliteOptions = {}) {
  // Look the global fetch up per call, not once: the health instrumentation
  // (src/health.ts) wraps it after this module has loaded.
  const doFetch: FetchFn = opts.fetch ?? ((url, init) => globalThis.fetch(url, init));
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const limits = opts.limits ?? GROUP_LIMITS;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetries = opts.maxRetries ?? DEFAULT_MAX_RETRIES;
  const maxDelayMs = opts.maxDelayMs ?? DEFAULT_MAX_DELAY_MS;
  const waitBudgetMs = opts.waitBudgetMs ?? DEFAULT_WAIT_BUDGET_MS;
  const gates = new Map<string, GroupGate>();

  const gateFor = (group: string): GroupGate | null => {
    const groupLimits = limits[group];
    if (!groupLimits) return null;
    let gate = gates.get(group);
    if (!gate) {
      gate = new GroupGate(groupLimits, now, sleep, waitBudgetMs);
      gates.set(group, gate);
    }
    return gate;
  };

  const attempt = (url: string, init: RequestInit) => {
    const deadline = AbortSignal.timeout(timeoutMs);
    const signal = init.signal ? AbortSignal.any([init.signal, deadline]) : deadline;
    return doFetch(url, { ...init, signal });
  };

  return async function politeFetch(url: string, init: RequestInit = {}): Promise<Response> {
    const group = hostGroup(url);
    const gate = group ? gateFor(group) : null;
    if (!gate) return attempt(url, init);

    const send = () => {
      // Checked after the wait for a slot: the group may have been paused meanwhile.
      if (gate.pausedAfterStatus !== null) {
        const status = gate.pausedAfterStatus;
        throw new RateLimitedError(`${group} paused for the rest of this run after HTTP ${status}`);
      }
      return attempt(url, init);
    };

    for (let n = 0; ; n++) {
      const res = await gate.run(send);
      if (!RETRY_STATUSES.has(res.status) || isBotChallenge(res)) return res;
      const asked = retryDelayMs(res.headers.get("retry-after"), n, now());
      // The whole group backs off, even when this request is not retried.
      const cooled = gate.coolDown(Math.min(asked, maxDelayMs), res.status);
      if (!cooled || n >= maxRetries || asked > maxDelayMs) return res;
      await discard(res);
    }
  };
}

/** The shared instance the adapters use: one set of gates for the whole run. */
export const politeFetch = createPoliteFetch();
