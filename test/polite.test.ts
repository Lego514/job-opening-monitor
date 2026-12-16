import { describe, expect, it } from "vitest";
import {
  BlockedError,
  RateLimitedError,
  createPoliteFetch,
  hostGroup,
  isBotChallenge,
  retryDelayMs,
  type GroupLimits,
} from "../src/polite";

const GH = "https://boards-api.greenhouse.io/v1/boards/acme/jobs/1";
const GH2 = "https://boards-api.greenhouse.io/v1/boards/acme/jobs/2";
const WD = "https://acme.wd5.myworkdayjobs.com/wday/cxs/acme/Careers/jobs";

/** A clock that only moves when the code under test sleeps. Sleepers that
 *  overlap wake at their own deadline, so concurrent waits don't add up. */
function fakeClock() {
  let t = 0;
  const sleeps: number[] = [];
  return {
    now: () => t,
    sleep: (ms: number) => {
      sleeps.push(ms);
      const wakeAt = t + ms;
      return Promise.resolve().then(() => {
        t = Math.max(t, wakeAt);
      });
    },
    sleeps,
  };
}

function res(status: number, headers: Record<string, string> = {}): Response {
  return new Response("{}", { status, headers });
}

/** A fetch that answers from a script, one response per call, and logs each call's time. */
function scriptedFetch(clock: { now: () => number }, script: Response[]) {
  const calls: { url: string; at: number; init?: RequestInit }[] = [];
  const fetchFn = async (url: string, init?: RequestInit) => {
    calls.push({ url, at: clock.now(), init });
    const next = script.shift();
    if (!next) throw new Error("script ran out");
    return next;
  };
  return { fetchFn, calls };
}

const NO_SPACING: Record<string, GroupLimits> = {
  greenhouse: { concurrency: 2, minIntervalMs: 0 },
  workday: { concurrency: 1, minIntervalMs: 0 },
};

describe("hostGroup", () => {
  it("puts the Greenhouse board API in one group", () => {
    expect(hostGroup(GH)).toBe("greenhouse");
  });

  it("puts both Workday host shapes in one group", () => {
    expect(hostGroup(WD)).toBe("workday");
    expect(hostGroup("https://wd1.myworkdaysite.com/wday/cxs/upenn/careers/jobs")).toBe("workday");
  });

  it("leaves every other host unthrottled", () => {
    expect(hostGroup("https://api.lever.co/v0/postings/acme")).toBeNull();
    expect(hostGroup("not a url")).toBeNull();
  });
});

describe("isBotChallenge", () => {
  it("recognises Cloudflare's challenge header", () => {
    expect(isBotChallenge(res(429, { "cf-mitigated": "challenge" }))).toBe(true);
    expect(isBotChallenge(res(403, { "cf-mitigated": "challenge" }))).toBe(true);
  });

  it("does not call a plain rate limit a challenge", () => {
    expect(isBotChallenge(res(429))).toBe(false);
    expect(isBotChallenge(res(429, { "retry-after": "5" }))).toBe(false);
  });
});

describe("retryDelayMs", () => {
  it("reads Retry-After as seconds", () => {
    expect(retryDelayMs("3", 0, 0)).toBe(3000);
  });

  it("reads Retry-After as an HTTP date", () => {
    expect(retryDelayMs(new Date(10_000).toUTCString(), 0, 0)).toBe(10_000);
  });

  it("never returns a negative wait for a date in the past", () => {
    expect(retryDelayMs(new Date(0).toUTCString(), 0, 5_000)).toBe(0);
  });

  it("backs off exponentially with jitter when there is no usable header", () => {
    expect(retryDelayMs(null, 0, 0, () => 0)).toBe(1000);
    expect(retryDelayMs(null, 0, 0, () => 1)).toBe(2000);
    expect(retryDelayMs("soon", 1, 0, () => 0.5)).toBe(3000);
  });
});

describe("politeFetch", () => {
  it("passes an unthrottled URL straight through", async () => {
    const clock = fakeClock();
    const { fetchFn, calls } = scriptedFetch(clock, [res(429)]);
    const politeFetch = createPoliteFetch({ fetch: fetchFn, ...clock, limits: NO_SPACING });
    const r = await politeFetch("https://api.lever.co/v0/postings/acme");
    expect(r.status).toBe(429);
    expect(calls).toHaveLength(1);
  });

  it("gives every attempt its own timeout signal", async () => {
    const clock = fakeClock();
    const { fetchFn, calls } = scriptedFetch(clock, [res(429, { "retry-after": "0" }), res(200)]);
    const politeFetch = createPoliteFetch({ fetch: fetchFn, ...clock, limits: NO_SPACING });
    await politeFetch(GH);
    expect(calls).toHaveLength(2);
    expect(calls[0].init?.signal).toBeInstanceOf(AbortSignal);
    expect(calls[1].init?.signal).toBeInstanceOf(AbortSignal);
    expect(calls[1].init?.signal).not.toBe(calls[0].init?.signal);
  });

  it("waits out a 429's Retry-After and returns the retry's answer", async () => {
    const clock = fakeClock();
    const { fetchFn, calls } = scriptedFetch(clock, [res(429, { "retry-after": "3" }), res(200)]);
    const politeFetch = createPoliteFetch({ fetch: fetchFn, ...clock, limits: NO_SPACING });
    const r = await politeFetch(GH);
    expect(r.status).toBe(200);
    expect(calls).toHaveLength(2);
    expect(calls[1].at - calls[0].at).toBeGreaterThanOrEqual(3000);
  });

  it("retries a 503 the same way", async () => {
    const clock = fakeClock();
    const { fetchFn, calls } = scriptedFetch(clock, [res(503, { "retry-after": "1" }), res(200)]);
    const politeFetch = createPoliteFetch({ fetch: fetchFn, ...clock, limits: NO_SPACING });
    expect((await politeFetch(GH)).status).toBe(200);
    expect(calls).toHaveLength(2);
  });

  it("does not retry a bot challenge: waiting cannot clear it", async () => {
    const clock = fakeClock();
    const { fetchFn, calls } = scriptedFetch(clock, [res(429, { "cf-mitigated": "challenge" })]);
    const politeFetch = createPoliteFetch({ fetch: fetchFn, ...clock, limits: NO_SPACING });
    const r = await politeFetch(WD);
    expect(r.status).toBe(429);
    expect(calls).toHaveLength(1);
    expect(clock.sleeps).toEqual([]);
  });

  it("returns the last 429 once the retries are used up", async () => {
    const clock = fakeClock();
    const limited = () => res(429, { "retry-after": "1" });
    const { fetchFn, calls } = scriptedFetch(clock, [limited(), limited(), limited()]);
    const politeFetch = createPoliteFetch({ fetch: fetchFn, ...clock, limits: NO_SPACING, maxRetries: 2 });
    expect((await politeFetch(GH)).status).toBe(429);
    expect(calls).toHaveLength(3);
  });

  it("gives up at once when the server asks for a longer wait than we allow", async () => {
    const clock = fakeClock();
    const { fetchFn, calls } = scriptedFetch(clock, [res(429, { "retry-after": "600" })]);
    const politeFetch = createPoliteFetch({ fetch: fetchFn, ...clock, limits: NO_SPACING, maxDelayMs: 30_000 });
    expect((await politeFetch(GH)).status).toBe(429);
    expect(calls).toHaveLength(1);
    expect(clock.sleeps).toEqual([]);
  });

  it("pauses the group for the rest of the run once the wait budget is spent", async () => {
    const clock = fakeClock();
    const { fetchFn, calls } = scriptedFetch(clock, [
      res(429, { "retry-after": "4" }),
      res(200),
      res(429, { "retry-after": "4" }),
    ]);
    const politeFetch = createPoliteFetch({ fetch: fetchFn, ...clock, limits: NO_SPACING, waitBudgetMs: 5_000 });
    expect((await politeFetch(GH)).status).toBe(200); // spends 4 s of the 5 s budget
    expect((await politeFetch(GH2)).status).toBe(429); // 4 s more would overspend: no retry
    // From here on the group sends nothing: it fails fast instead of hammering.
    await expect(politeFetch(`${GH}3`)).rejects.toBeInstanceOf(RateLimitedError);
    await expect(politeFetch(`${GH}4`)).rejects.toThrow("greenhouse paused for the rest of this run after HTTP 429");
    expect(calls).toHaveLength(3);
  });

  it("charges the budget once when two requests are limited at the same moment", async () => {
    const clock = fakeClock();
    const { fetchFn, calls } = scriptedFetch(clock, [
      res(429, { "retry-after": "4" }),
      res(429, { "retry-after": "4" }),
      res(200),
      res(200),
    ]);
    const politeFetch = createPoliteFetch({ fetch: fetchFn, ...clock, limits: NO_SPACING, waitBudgetMs: 5_000 });
    const results = await Promise.all([politeFetch(GH), politeFetch(GH2)]);
    expect(results.map((r) => r.status)).toEqual([200, 200]); // 4 s + 4 s would have overspent 5 s
    expect(calls).toHaveLength(4);
  });

  it("cools the group down even when the limited request is not retried", async () => {
    const clock = fakeClock();
    const { fetchFn, calls } = scriptedFetch(clock, [res(429, { "retry-after": "3" }), res(200)]);
    const politeFetch = createPoliteFetch({ fetch: fetchFn, ...clock, limits: NO_SPACING, maxRetries: 0 });
    expect((await politeFetch(GH)).status).toBe(429);
    expect((await politeFetch(GH2)).status).toBe(200);
    expect(calls[1].at).toBeGreaterThanOrEqual(3000);
  });

  it("follows a Retry-After given as an HTTP date", async () => {
    const clock = fakeClock();
    const { fetchFn, calls } = scriptedFetch(clock, [
      res(429, { "retry-after": new Date(2_000).toUTCString() }),
      res(200),
    ]);
    const politeFetch = createPoliteFetch({ fetch: fetchFn, ...clock, limits: NO_SPACING });
    expect((await politeFetch(GH)).status).toBe(200);
    expect(calls[1].at).toBeGreaterThanOrEqual(2000);
  });

  it("frees the slot when a request throws", async () => {
    const clock = fakeClock();
    let n = 0;
    const fetchFn = async () => {
      if (n++ === 0) throw new TypeError("fetch failed");
      return res(200);
    };
    const politeFetch = createPoliteFetch({
      fetch: fetchFn,
      ...clock,
      limits: { workday: { concurrency: 1, minIntervalMs: 0 } },
    });
    await expect(politeFetch(WD)).rejects.toThrow("fetch failed");
    expect((await politeFetch(WD)).status).toBe(200); // would hang forever on a leaked slot
  });

  it("keeps the caller's abort signal alongside its own timeout", async () => {
    const clock = fakeClock();
    const { fetchFn, calls } = scriptedFetch(clock, [res(200)]);
    const politeFetch = createPoliteFetch({ fetch: fetchFn, ...clock, limits: NO_SPACING });
    const caller = new AbortController();
    caller.abort();
    await politeFetch(GH, { signal: caller.signal });
    expect(calls[0].init?.signal?.aborted).toBe(true);
  });

  it("keeps a separate wait budget per group", async () => {
    const clock = fakeClock();
    const { fetchFn } = scriptedFetch(clock, [
      res(429, { "retry-after": "4" }),
      res(200),
      res(429, { "retry-after": "4" }),
      res(200),
    ]);
    const politeFetch = createPoliteFetch({ fetch: fetchFn, ...clock, limits: NO_SPACING, waitBudgetMs: 5_000 });
    expect((await politeFetch(GH)).status).toBe(200);
    expect((await politeFetch(WD)).status).toBe(200);
  });

  it("holds at most `concurrency` requests in flight per group", async () => {
    const clock = fakeClock();
    let active = 0;
    let peak = 0;
    const fetchFn = async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      return res(200);
    };
    const politeFetch = createPoliteFetch({ fetch: fetchFn, ...clock, limits: NO_SPACING });
    await Promise.all(Array.from({ length: 6 }, (_, i) => politeFetch(`${GH}${i}`)));
    expect(peak).toBe(2);
  });

  it("spaces request starts in a group by minIntervalMs", async () => {
    const clock = fakeClock();
    const { fetchFn, calls } = scriptedFetch(clock, [res(200), res(200), res(200)]);
    const politeFetch = createPoliteFetch({
      fetch: fetchFn,
      ...clock,
      limits: { greenhouse: { concurrency: 2, minIntervalMs: 150 } },
    });
    await Promise.all([politeFetch(GH), politeFetch(GH2), politeFetch(`${GH}3`)]);
    const starts = calls.map((c) => c.at).sort((a, b) => a - b);
    expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(150);
    expect(starts[2] - starts[1]).toBeGreaterThanOrEqual(150);
  });

  it("cools the whole group down after a 429, not just the request that got it", async () => {
    // Sleeps stay pending until released, so the second request is issued while
    // the first is still waiting out its Retry-After.
    let t = 0;
    const sleepers: (() => void)[] = [];
    const clock = {
      now: () => t,
      sleep: (ms: number) => {
        const wakeAt = t + ms;
        return new Promise<void>((resolve) =>
          sleepers.push(() => {
            t = Math.max(t, wakeAt);
            resolve();
          }),
        );
      },
    };
    const flush = () => new Promise((r) => setTimeout(r, 0));
    const { fetchFn, calls } = scriptedFetch(clock, [res(429, { "retry-after": "5" }), res(200), res(200)]);
    const politeFetch = createPoliteFetch({ fetch: fetchFn, ...clock, limits: NO_SPACING });

    const first = politeFetch(GH);
    await flush(); // first got its 429 and is now waiting
    expect(calls).toHaveLength(1);
    const second = politeFetch(GH2);
    await flush();
    expect(calls).toHaveLength(1); // the second waits too, though it never saw a 429
    while (sleepers.length) {
      sleepers.splice(0).forEach((wake) => wake());
      await flush();
    }
    await Promise.all([first, second]);
    expect(calls).toHaveLength(3);
    expect(calls[1].at).toBeGreaterThanOrEqual(5000);
    expect(calls[2].at).toBeGreaterThanOrEqual(5000);
  });
});

describe("BlockedError", () => {
  it("is an Error with its own name, so health can tell it apart", () => {
    const e = new BlockedError("Workday Acme blocked by a bot challenge (HTTP 429)");
    expect(e).toBeInstanceOf(Error);
    expect(e.name).toBe("BlockedError");
  });
});
