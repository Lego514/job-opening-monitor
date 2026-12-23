# Optimization Backlog — job-opening-monitor

Reviewed 2026-07-14. Ordered by priority. Status: `[ ]` todo · `[~]` in progress · `[x]` done.

## Priority order (agreed)

1. **A1** — ISO-date recency parsing (Greenhouse/Lever roles currently bypass the 14-day filter) `[x]`
2. **B1** — Add missing strategy-critical sources (banks + cap-exempt employers) `[x]` (banks added 2026-07-14; cap-exempt expanded 3 → 21 on 2026-09-11 — see "Cap-exempt expansion" below)
3. **A2** — Paginate the `seen` load (PostgREST caps at 1000 rows → duplicate alerts once the table grows) `[x]`
4. **B2 + B3** — cap-exempt flag + Delaware-first alert ordering `[x]`
5. **A3** — Raise Workday per-term result cap (newest bank roles fall past the first 100) `[x]`

### B1 source-verification notes (2026-07-14, probed with the real Node fetch client)

- **Added (verified 200):** Barclays (`barclays/wd3/external_career_site_barclays`, ~431), Citi (`citi/wd5/2`, ~2000). ChristianaCare flagged `capExempt: true`.
- **Blocked — session handshake required (CXS returns 422 to a plain POST, even for a known job's detail):** Sallie Mae (`sallie-mae/wd5/Careers`), Nemours (`nemours/wd1/careers_at_nemours`), University of Delaware, Truist. These SPAs GET the site first to set a cookie, then send it on the CXS call — needs an adapter that does the cookie handshake.
- **Other ATS / auth:** Discover (401, needs auth), Best Egg (not on Lever/Greenhouse — find real ATS), JPMC (Oracle Cloud — needs a new adapter; highest value via referral).

---

## A. Correctness bugs

- **A1** `recency.ts` `postedDays()` only parses Workday relative text; ISO dates (`2026-06-18` from Greenhouse/Lever) → `null` → treated as "unknown age, pass". ~31 companies skip the recency filter. Proof: 90-day-old Figma roles in the 2026-07-13 dry-run.
- **A2** `state.ts` `loadSeenKeys()` GETs the whole table but PostgREST returns ≤1000 rows by default. Once `monitor_seen_jobs` exceeds 1000, older keys vanish → old roles re-alerted + re-inserted into tracker. Fix: paginate via `Range` header (or query only candidate keys).
- **A3** `workday.ts` `MAX_RESULTS = 100` per search term; Workday sorts by relevance, not date, so the newest roles at high-volume employers (banks) can sit past #100 and never surface.
- **A4** Alerts fire before `markSeen` ([index.ts]); if `markSeen` fails the whole batch re-alerts next run. Fix: markSeen-then-alert, or retry markSeen.

## B. Strategy alignment

- **B1** Source list is asymmetric to the 80% DA + Delaware strategy. Missing: JPMC (Oracle — needs adapter), Barclays/Citi/Discover/BofA, cap-exempt Nemours/UD, Sallie Mae, Best Egg. Most are one config line.
- **B2** No cap-exempt concept. Add `capExempt?: boolean` to `CompanySource`; surface "✅ cap-exempt — no lottery" and rank it top. Matters more than the wage hint for this candidate.
- **B3** `select.ts` ordering is sponsorable→fresh only. Real priority: DE-local > cap-exempt > high-wage > rest.
- **B4** `[x]` Strict `includeKeywords` gained `business intelligence`, `quantitative analyst`, `risk analyst`, `credit analyst` — so DA titles like the M&T Quant Analyst are caught anywhere, not only in the DE wider-filter zone.

## C. Noise / precision

- **C1** `[x]` `isDelaware` (rank.ts) is state-aware: a bare ring city (Newark/Wilmington) is rejected when another US state is named (comma-preceded abbrevs, so "in"/"or"/"me" don't false-match). Tested: Newark NJ / Wilmington NC → false.
- **C2** `[x]` `findSalary` now handles `$95K`/K-ranges and prefers a range / the largest figure over the first `$` (bonus/hourly). `dollarValue`/`salaryFloor` in rank.ts expand `K`. Known remaining edge: European-formatted comp like Citi's `$107 120,00 - $160 680,00` (space thousands-sep + comma decimal) still parses to `$160` — not worth the i18n-number complexity for a rare listing.
- **C3** `[x]` `LOCAL_FILTERS` excludes clinical titles (`rn`, `nurse`, `nursing`, `physician`, `pharmacist`, `therapist`); "clinical" left in on purpose ("Clinical Data Analyst" is legit). Verified: the "… Analyst (RN Required)" role no longer matches.
- **C4** `[x]` `MAX_ALERTS_PER_RUN` (default 30) caps Telegram/email volume with a "…and N more — see the tracker" note; the tracker still gets all matches.

## D. Robustness

- **D1** `[x]` `collectAll` reports hard-failed sources; a Telegram warning fires only when ≥3 fail in one run (systemic), not for a single persistently-broken tenant. (Per-source consecutive-round tracking would need a state table — future.) The W.L. Gore / Navient "returns 0 without error" case is still not distinguishable from "no matching jobs" without a baseline.
- **D2** `[x]` `intEnv()` guards `MAX_AGE_DAYS` / `MAX_ALERTS_PER_RUN` against NaN / non-positive.
- **D3** `[x]` A failing Workday search term is caught per-term; the company only hard-fails if every term throws.

## E. Minor

- **E1** `[x]` Bumped `actions/checkout@v4→v5`, `actions/setup-node@v4→v5`, `node-version 20→22`; exposed `MAX_ALERTS_PER_RUN` / `WORKDAY_MAX_RESULTS` as repo Variables.
- **E2** Email (Resend) channel unconfigured — Telegram deemed sufficient.
- **E4** Consider night-time cron downshift (15 min daytime, hourly overnight).

## F. LLM classification (2026-09-11)

- **F1** `[x]` **Title keyword filter missed new-grad roles.** `includeKeywords` required substrings like
  "software engineer"/"data analyst", so "Technology Development Program", "Early Career Rotational
  Program", "Graduate Engineer", "Quantitative Researcher", "Applied Scientist", "Solutions Engineer",
  "Analytics Associate", "2027 Analyst Program" never matched. `FILTERS` is now a WIDE pre-filter
  (`engineer`, `analyst`, `scientist`, `researcher`, `associate`, `graduate`, `program`, `rotational`,
  `early career`, `new grad`, `university`, `technologist`); `LOCAL_FILTERS` got the same vocabulary so
  the top-choice location is never the narrower net.
- **F2** `[x]` **Exclude keywords killed entry-level roles.** `senior`/`sr`/`lead`/`staff`/`manager`/
  `architect` are gone — they dropped Capital One "Senior Associate" and bank "Associate" tiers, and the
  `senior associate` special case in `match.isExcluded` went with them. What remains is executive titles
  (director/vp/head/chief/principal/president/svp/evp) plus wrong-discipline words (non-software
  engineering, clinical) — those are noise the LLM would otherwise be billed to reject.
- **F3** `[x]` **Sponsorship was "unknown" for ~80% of matches.** `src/llm.ts` sends title + location +
  truncated JD to Claude Haiku 4.5 and gets structured JSON back via a strict tool call: `newGradFit`,
  `seniority`, `roleFamily`, `sponsorship` (`will-sponsor`/`no-sponsorship`/`silent` + a JD quote),
  `remoteUS`, `summary`. `silent` is now distinguishable from "we didn't look", which is the whole point.
- **F4** `[x]` **Cost ceiling.** The stage sits AFTER the `seen` diff, so only genuinely new roles are
  classified; verdicts are cached in `monitor_llm_verdicts` (migration `0003`) keyed by posting key; the
  JD is truncated to ~4k chars; `LLM_MAX_PER_RUN` (80) and `LLM_DRY_RUN_MAX` (15) bound the worst case.
  Measured in CI: 80 roles for $0.2276 = **$0.0028/role** (my $0.0018 estimate was ~1.6x optimistic —
  JDs tokenize denser than 4 chars/token). 72 of those 80 were rejected by the LLM, i.e. the stage cut
  90% of what the widened pre-filter let through.
- **F5** `[x]` **Graceful degradation.** No `ANTHROPIC_API_KEY` (the normal local case) → `checkEnv`
  reports it as degraded and the run takes the regex path unchanged. An API failure is caught per
  posting; a role with no verdict is never dropped, only never promoted.
- **F4b** `[x]` Postings past `LLM_MAX_PER_RUN` are DEFERRED, not consumed: they are held out of
  `markSeen` so the next run (15 min later) classifies them. Without this the first run after widening
  would have marked ~2400 backlog roles seen while screening only 80 — alerting the rest unscreened and
  then never looking at them again.
- **F10** — *action needed:* `supabase/0003_llm_verdicts.sql` has NOT been run yet. The first CI run
  logged `[llm] verdict cache read/write failed: HTTP 404 ... Could not find the table
  'public.monitor_llm_verdicts'` and carried on (by design), but until it is applied every verdict is
  paid for twice if a role reappears.
- **F6** — *follow-up:* the verdict cache has no TTL or model-version invalidation. The `model` column is
  recorded, but changing `LLM_MODEL` won't re-classify cached roles. Add a cache sweep if the prompt or
  model changes materially.
- **F7** — *follow-up:* no prompt caching. Haiku 4.5's minimum cacheable prefix (2048 tokens) is larger
  than the system prompt, so a `cache_control` breakpoint would be a no-op today. Revisit if the system
  prompt grows.
- **F8** — *follow-up:* the widened pre-filter raises the number of enriched postings —
  measured 563 → 2517 matches per run, so ~4.5x the JD detail fetches. A full dry run now takes ~6m40s
  (was ~2m) — wall-clock, not dollars, and still inside the 15-min cron, but the margin is no longer
  large. If runs get slow, tighten the discipline
  excludes rather than re-adding seniority ones.
- **F9** — *follow-up:* `LLM_MAX_PER_RUN` is per-run, not per-day. At 96 runs/day the theoretical worst
  case is far over budget; in practice it can't be reached (it needs 80 genuinely new postings every 15
  minutes) and steady-state is ~140 new/day ≈ $0.40 at the measured rate. A real daily cap would need a spend-tracking table.


## Remaining / follow-ups

- **JPMorgan Chase** `[x]` — new Oracle Cloud CE adapter (`adapters/oracle.ts`); polls sites CX_1001 + CX_1002 with pagination, enriches via the CE detail endpoint (sponsorship/salary/remote). Verified live: ~644 fetched, Wilmington/Newark DE roles (incl. Payment Lifecycle / Risk Reporting Analyst) surface with salary + sponsorship flags.
- **Nemours** `[x]` (2026-09-10) — NOT Workday. It runs Oracle Cloud CE (`epyz.fa.us2.oraclecloud.com`,
  site `CX_1`), so it reused the JPMC adapter: config-only, marked `capExempt`. Verified live.
- **University of Delaware** `[x]` (2026-09-10) — NOT Workday either. It runs **PageUp**
  (`careers.udel.edu`, dc4 instance 858) behind an **AWS WAF** challenge: a plain fetch gets HTTP 202 +
  a JS proof-of-work page, and no header combination passes. New `adapters/pageup.ts` drives headless
  Chromium (Playwright) — verified live, 170 roles fetched, 6 Newark DE matches, all cap-exempt and
  ranked top. CI installs chromium in the workflow.
- **The "session handshake" diagnosis above was wrong.** Those 422s were not a cookie problem — the
  tenant/site ids were guesses at careers sites that aren't Workday at all. Before adding a source,
  confirm the real ATS by grepping the employer's careers page for an ATS hostname; don't guess a
  Workday tenant from the company name. Sallie Mae / Truist are still unverified on that basis.
- **Ashby + SmartRecruiters adapters** `[x]` (2026-09-10) — both public, both unauthenticated.
  Ashby returns the JD and pay range in the list call (no detail fetch); SmartRecruiters filters by
  `country=us` server-side. 15 new sources.
- **ATS sweep** `[x]` (2026-09-10) — grepping careers pages for ATS hostnames found S&P Global
  (`spgi/wd5/spgi_careers`), Nasdaq (`nasdaq/wd1/global_external_site`) and Guardian Life
  (`guardianlife/wd5/guardian-life-careers`) — all health-check green.
- **B1 leftovers — still unresolved, with dead ends now recorded:**
  - *Sallie Mae*: careers page points at `sallie-mae.wd5.myworkdayjobs.com/careers` and that page
    returns 200, but every CXS combination tried returns 422 (`sallie-mae`/`salliemae` x
    `careers`/`Careers`/`SallieMae_Careers`/`External`). The CXS tenant id evidently differs from the
    subdomain; needs the id from the site's own network calls.
  - *Best Egg*: careers page links to `jobs.lever.co/bestegg`, but both that board and the Lever API
    return 404 — a stale link. They have moved ATS; re-identify before adding.
  - *Truist* / *Discover* (401) — unchanged.
- **Comcast** `[x]` (2026-09-10) — wd5 started returning HTTP 410; the tenant moved to wd115. Source had
  been silently dead. `npm run check` catches this class of failure — worth running periodically.
- **findSalary grant figures** `[x]` (2026-09-10) — university/research JDs cite funding ("a 5-year,
  $21.5 million initiative"), which won as the largest dollar amount and showed up as a salary.
  Figures followed by million/billion are now dropped.
- **GitHub community lists** `[x]` (2026-09-11) — new `adapters/githublist.ts`. Three aggregator
  sources read from `raw.githubusercontent.com` (the GitHub API's 60/h anonymous cap rules it out for a
  15-minute cron):
  - *SimplifyJobs/New-Grad-Positions* — `.github/scripts/listings.json` on `dev`, ~20k rows (~3k open,
    ~200 matching and ≤14d). JSON beats the README table: real timestamps, structured locations,
    `active`/`is_visible` flags.
  - *vanshb03/New-Grad-2027* — identical schema, same parser. Near-dormant (newest row 2026-08-05), so
    the recency filter drops all 370 of its matches today; kept because it's one cheap fetch and
    auto-activates if the repo resumes.
  - *zapplyjobs/New-Grad-Jobs-2027* — no JSON, so `parseZapplyTable` parses the README tables (~600
    rows, ~120 matching). Note its "Posted" column is *time since the list last scraped the role*, not
    the true posting date, so every row reads as fresh — harmless here (the repo only carries roles
    under two weeks old) but don't trust it as a posting date.
  - **Rejected:** *jobright-ai/Daily-H1B-Jobs-In-Tech* — parseable, and it flags explicit H-1B
    sponsorship, but the repo has been dead since 2026-05-06 (~1,300 stale rows, no new signal).
    Worth re-checking; it's the only list that publishes a sponsorship verdict per row.
  - Cross-source dedup: `dedupe()` now also keys on `normalizedUrlKey` (`src/urlkey.ts`), because the
    same req arrives from a list and from its direct ATS adapter with different ids *and* different
    company spellings. Direct sources are ordered first in `COMPANIES` and win, since only they can
    fetch the JD.
  - Verified by dry run (2026-09-11): 96 sources, **0 FAILED**; lists fetched 2964 / 631 / 598;
    536 matched of 19,174 fetched. Of those, 182 came via SimplifyJobs and 114 via Zapply (vanshb03
    contributed 0, as expected). Noise found and fixed: one "Remote in UK" row — `isUSLocation()`
    counts any "remote" as a US signal and the comma-prefixed `", uk"` block entry can't see that
    phrasing, so `"in uk" / "in the uk" / "uk remote" / "remote - uk"` were added to `blockLocations`.
  - Known residual: Zapply's apply links are `zapply.jobs/l/d/…` redirects, not ATS URLs, so
    `normalizedUrlKey` can't collapse its rows against a direct adapter — 3 of 536 (0.6%). Its slug
    does embed the source req id (`workday-comcast-comcast-careers-R443973`), so a third dedup axis on
    that token vs `Posting.id` would close the gap; not worth the fragility at this duplicate rate.
  - Follow-ups: (a) the Simplify file is ~14 MB (~2 MB gzipped) on every run — a conditional request
    (`If-None-Match` against the raw ETag) would make most runs a 304; (b) the first live run will
    surface ~200 backlogged matches at once — run `npm start -- --seed` first, or accept the
    `MAX_ALERTS_PER_RUN` trickle.
- **D1+** `[x]` (2026-10-07) — per-source consecutive-failure state table: `monitor_source_health` (supabase/0005), `src/health.ts`. Alerts once after 4 failed runs in a row, and on recovery. See README "Source health".

---

## Cap-exempt expansion (2026-09-11)

Cap-exempt employers are the highest-value source type for this candidate — their H-1B petitions skip
the lottery, which is the real deadline. This pass took the count from **3 → 21**. Method, per the rule
above: fetch the employer's own careers page, grep it for an ATS hostname, then probe the real API for
HTTP 200 **with job data** before writing a config line. Nothing was guessed.

### Added — 18 sources, all `capExempt: true` (fetch counts from the 2026-09-11 dry run)

| Employer | ATS | fetched |
|---|---|---|
| Jefferson Health | Workday `jeffersonhealth/wd5/ThomasJeffersonExternal` | 299 |
| Children's Hospital of Philadelphia | Workday `chop/wd108/CHOPExternalCareers` | 51 |
| Memorial Sloan Kettering | Workday `msk/wd108/MSKCC_Careers_Primary` | 31 |
| Montefiore | Workday `montefiore/wd12/MMC` | 49 |
| Cornell University | Workday `cornell/wd1/CornellCareerPage` | 36 |
| Simons Foundation (Flatiron Institute) | Workday `simonsfoundation/wd1/simonsfoundationcareers` | 7 |
| University of Pennsylvania | Workday on `wd1.myworkdaysite.com` (`upenn/careers-at-penn`) | 54 |
| Northwell Health | Oracle CE `eppr.fa.us2.oraclecloud.com` / `CX_2` | 26 |
| Mount Sinai | Oracle CE `ejis.fa.us6.oraclecloud.com` / `CX` | 110 |
| Drexel University | PageUp `careers.drexel.edu` | 90 |
| Rowan University | PageUp `jobs.rowan.edu` | 260 |
| Seton Hall University | PageUp `jobs.shu.edu` | 384 |
| Swarthmore College | PageUp `careers.swarthmore.edu` | 18 |
| Rutgers University | PeopleAdmin `jobs.rutgers.edu` | 886 |
| Villanova University | PeopleAdmin `jobs.villanova.edu` | 345 |
| Delaware Technical Community College | PeopleAdmin `dtcc.peopleadmin.com` | 160 |
| Fordham University | PeopleAdmin `careers.fordham.edu` | 64 |
| Hofstra University | PeopleAdmin `hofstra.peopleadmin.com` | 78 |

Code changes (both small, both unit-tested):

- **`wdHost` on `CompanySource`** — UPenn *is* Workday, but on the **shared** `wd1.myworkdaysite.com`
  host, where the public URL is `/recruiting/{tenant}/{site}/job/…` instead of `/{site}/job/…`. The CXS
  API path (`/wday/cxs/{tenant}/{site}`) is byte-identical on both, so no new adapter was needed: the
  adapter derives host + public prefix via `workdayHost()` / `workdayPublicPrefix()`, and the detail-URL
  derivation is now a pure `workdayDetailUrl()` that handles both path shapes (and a leading `/en-US`
  locale segment). `check-sources.ts` uses the same helper.
- **`adapters/peopleadmin.ts`** — new, ~70 lines. PeopleAdmin's public `/postings/search.atom` returns
  the whole board with an ISO `<published>` date and the full JD in `<content>`, so no detail fetch and
  no pagination. `paLocation` supplies a campus city for the instances that omit `pa:city`/`pa:state`
  (only Rutgers publishes them).

Verified before committing: `npm test` (100 tests / 17 files), `npm run typecheck`, `npm run check`
(all Workday sources 200, including the 7 new ones), and a full `npm run dry-run` — every new source
logged `[fetch] <name>: N` with N>0, zero `FAILED`, `[match] 300 matched of 17928 fetched`, and 36 roles
tagged "✅ cap-exempt" (Jefferson 23, UD 6, Rutgers 2, ChristianaCare 2, Villanova / Nemours / Mount
Sinai 1 each). No clinical noise leaked through: `LOCAL_FILTERS`' rn/nurse/physician excludes plus the
strict title-keyword `FILTERS` handled the hospital boards as-is, so no filter tuning was needed.

### Investigated and NOT added — the exact dead end for each (don't repeat these)

- **Columbia University** — is PageUp underneath (`secure.dc4.pageuppeople.com/apply/884`), but
  `opportunities.columbia.edu` is a **custom SPA skin**, not the standard PageUp listing:
  `/en-us/listing/` 404s, and `/jobs/search` returns 339 KB of HTML with **zero** job links, zero
  `<script src=>`, and no occurrence of any job title — content is injected client-side from an
  unidentified endpoint. Confirmed dead under Playwright too (0 `a.job-link`). Would need that SPA's own
  XHR reverse-engineered. High value (NYC, cap-exempt) — worth a second look.
- **NewYork-Presbyterian**, **Temple Health / Fox Chase**, and CHOP's *front end* — **Phenom People**
  (`cdn.phenompeople.com`). No adapter exists. CHOP was still added because its Phenom site is backed by
  a real Workday tenant (`chop.wd108`); no such backing was found for NYP or Temple Health.
- **Weill Cornell Medicine** — SAP **SuccessFactors** (`career4.successfactors.com`, company
  `C0000274692P`). No adapter.
- **Stony Brook University** — **Taleo** (`stonybrooku.taleo.net`). No adapter.
- **Wilmington University** — **Taleo** (`phh.tbe.taleo.net/phh02/ats/careers/v2/…?org=WILMU`). No adapter.
- **NYU Langone Health** — **SilkRoad OpenHire** (`nyulangone-openhire.silkroad.com`, company 16370).
  No adapter.
- **NYU** (university), **Rockefeller University**, **Hackensack Meridian** — **iCIMS**, already
  documented here as unsupported (JS-rendered SPA, no server HTML and no feed).
- **Penn Medicine (UPHS)** — `careers.pennmedicine.org` answers every plain fetch with **HTTP 403**
  (bot-protection interstitial), so its ATS could not even be identified. Penn's *university* tenant
  (added above) does not carry UPHS hospital reqs.
- **Princeton University**, **Penn State**, **Johns Hopkins** — careers pages return **403** (Cloudflare
  "Just a moment…"); ATS unidentified. Princeton also has `main-princeton.icims.com` — iCIMS, so
  unsupported either way.
- **Temple University** (the university, not the health system) — `careers.temple.edu` serves 65 KB of
  HTML with no ATS hostname anywhere, and no PeopleAdmin feed (`/postings/search.atom` → 404).
  Unidentified in-house front end.
- **CUNY** — `cuny.jobs` returns a 92-byte stub and `cuny.edu/employment` has no ATS hostname. CUNY
  hires through CUNYfirst (PeopleSoft); no public feed found.
- **NJIT, Stevens Institute, Delaware State University** — every plausible host (`njit.jobs`,
  `careers.stevens.edu`, `careers.njit.edu`→`hr.njit.edu` with no ATS hostname, `jobs.desu.edu`, and the
  `*.peopleadmin.com` variants) either fails DNS or carries no ATS hostname. Their real careers URLs
  were not locatable from the public sites; re-check by hand.
- **Rider, Pace, Montclair, St John's, Bryn Mawr, Haverford, Widener, TCNJ, Goldey-Beacom** — probed for
  a PeopleAdmin feed; all 404 or DNS-fail. Not on PeopleAdmin (or on a differently-named host).
- **Wistar Institute, Coriell Institute, Cold Spring Harbor, Yeshiva/Einstein, RWJBarnabas, Penn State
  Health, Lehigh** — careers pages 403/404 or carry no ATS hostname. No feed found.

**Leftover adapters worth building next, ranked by cap-exempt value:** Phenom People (NYP + Temple
Health + many other hospitals), SuccessFactors (Weill Cornell), Taleo (Stony Brook, Wilmington
University). Each would unlock several employers at once, the way PeopleAdmin unlocked five here.


## H-1B employer filing history (2026-09-11)

**The problem it kills:** for most roles the JD is silent on sponsorship — `sponsorship: "unknown"`, LLM
`silent` — so every employer had to be looked up by hand. Now cross-referenced against USCIS data.

### Shipped
- `src/sponsors.ts` — pure normalization + matching + index construction; `scripts/build-sponsor-index.ts`
  downloads and aggregates; `data/sponsors.json` is committed (**81,656 employers, 4.2 MB, FY2021–23**);
  `.github/workflows/sponsor-data.yml` refreshes it monthly and commits only on change.
- Alerts carry `🛂 H-1B: N initial approvals FY21–23` (Telegram + email + dry run), ranking gained a
  "proven sponsor" tier below location and above wage, and each run logs `[sponsor] matched N/M`.
- Measured on the 2026-09-11 dry run: **269/400 alertable employers matched** (73 fuzzy).

### Decisions worth not relitigating
- **USCIS Data Hub over DOL OFLC LCA disclosure.** 2–4 MB/FY vs hundreds; approved petitions vs mere
  intent to file. The DOL files' only edge is per-SOC wages — see follow-ups.
- **Committed JSON over a Supabase table.** No migration, no runtime dependency, no extra request in the
  hot path, and the diff is reviewable. 4.2 MB is fine; it is rewritten at most once a year.
- **Keep employers with continuing-only approvals.** An extension/transfer still proves the employer files.
  Only denial-only employers are dropped (that cut is what keeps the file at 4.2 MB rather than ~7).
- **Never claim "does not sponsor".** The line says *no filings found*, and is suppressed for cap-exempt
  employers, one-word names, and near misses (first token present in the index but the rest unmatched).

### Follow-ups
- **Tier-3 matching: first-token-only when the token is unique in the index.** Would pick up
  `CapTech Consulting` → `CAPTECH VENTURES INC` and `OneMain Financial` → `ONEMAIN GENERAL SERVICES
  CORPORATION` — two real misses seen in the dry run. Deliberately not shipped: it is the first rule that
  can attach a *wrong* employer's filings, so it needs a distinctiveness test for the token first.
- **Known fuzzy false positives**, both visible in the alert because the matched name is printed:
  `GSK` → `GSK SOLUTIONS INC` (an IT staffing firm, not GlaxoSmithKline) and `Warp` → `WARP DRIVE INC`.
  A small curated alias map in `config.ts` would fix these and also reach `ChristianaCare` →
  `CHRISTIANA CARE HEALTH SERVICES INC`, `Jefferson Health` → `THOMAS JEFFERSON UNIVERSITY`,
  `BNY`/`Experian`/`Bosch`/`Vanguard` (all rejected as too ambiguous on one token).
- **DOL OFLC for wages.** Pre-aggregating median wage by (employer, SOC 15-xxxx) offline would sharpen
  the wage-weighted-lottery hint beyond the JD's own salary string. Heavy; only worth it if the hint
  starts driving decisions.
- **Index freshness.** USCIS's newest export is FY2023. The monthly workflow picks up FY2024/25
  automatically when they land — the year list is scraped, not hardcoded.

## Daily apply queue (2026-09-11)

**The problem it kills:** the monitor was a firehose — several alerts a day, ~300 open matches, nothing
turning "here are 300 roles" into "apply to these 5 today". Recall was never the issue; triage was, and
the known failure mode is applications stalling, not opportunities going unseen.

### Shipped
- `src/digest.ts` (pure: eligibility, tiering, ordering, rendering, NY date keys), `src/run-digest.ts`
  (entrypoint, `npm run digest [-- --dry-run]`), `src/candidates.ts` (snapshot ⇄ posting mapping and the
  age arithmetic), digest helpers in `src/state.ts`, `digest` run mode in `src/env.ts`.
- `src/format.ts` — `escapeHtml` + `metaLine` extracted out of `index.ts` so the queue and the firehose
  can't drift apart. `index.ts` otherwise changed by three lines (one import, one `saveCandidates` call).
- `supabase/0004_digest.sql` — `monitor_candidates` (one snapshot per alertable posting) and
  `monitor_digest` (`posting_key`, `digested_on`, `rank`).
- `.github/workflows/daily-digest.yml` — 08:00 America/New_York, plus manual dispatch with a dry-run
  checkbox. 24 unit tests (208 total).

### Decisions worth not relitigating
- **A candidate snapshot table, not the tracker rows.** The obvious "just read `applications`" fails on
  inspection: the tracker keeps company/role/location/status/link/notes and *nothing else* — no LLM
  verdict, no USCIS sponsor history, no cap-exempt flag, no structured salary. A digest built off it
  could neither rank nor explain. Adding those columns to `applications` would also push monitor-internal
  data into the user-facing app's schema. Re-fetching 22k postings at 08:00 was never on the table.
- **`posted_days` at capture + `first_seen`, not a stored date.** Workday reports a *relative* age
  ("Posted 2 Days Ago"). Storing it raw would freeze a role at 2 days old forever and it would never age
  out of the queue; storing only an absolute date would lose the ~40% of sources with unparseable dates.
- **`ignore-duplicates` on the candidate insert.** An upsert would reset `first_seen` and restart that
  clock every run the role reappears.
- **Tier down, never mix.** `yes` fills first; `maybe` (then unclassified) only tops up a short day. A
  "maybe" ranked above a "yes" would quietly devalue the whole list — but an empty morning is worse than
  a hedge, so the fallback exists and the message admits when it fired.
- **Ordering reused from `selectAlertable`, not reimplemented.** Object identity maps ranked postings back
  to candidates, so there is exactly one definition of "best" in the codebase.
- **Read-back from the tracker is URL-based.** `applications.link` is what the monitor writes, and any
  status past `Wishlist` means "he acted on it" — including `Rejected`, which must never come back.

### Follow-ups
- **`/skip <n>` and `/done <n>` replies.** Deliberately not shipped: it needs a Telegram webhook or a
  polling `getUpdates` loop, which is a second always-on process — the daily job is a one-shot. The
  footer hint was left out precisely because the command doesn't exist. Marking the row Applied in the
  tracker already achieves the "don't show me this again" half.
- **Re-queue a role that was shown but never acted on.** Today a digested role is burned permanently. A
  `digested_on < today - 14` + still-Wishlist rule would recycle the best of them once.
- **Backfill.** `monitor_candidates` only fills from the next monitor run onward, so the first day or two
  of queues are thin. A one-off backfill from `applications` + `monitor_llm_verdicts` would seed it, but
  it can't recover sponsor history or cap-exempt flags — probably not worth the code.
- **Weekly "you applied to N of 35 queued" nudge.** The counts are all in `monitor_digest` +
  `applications`; this is the natural next lever against the stall.

---

## The long tail via JobSpy (2026-09-11)

**The problem it kills:** every one of the ~114 sources is an employer's *own* ATS, so the monitor is
structurally blind to employers that don't run one — the small and mid-size companies, and most of
Delaware, that only ever post to Indeed / ZipRecruiter / LinkedIn. No amount of adding config lines
reaches them; they have no board to add.

### Shipped
- `scripts/jobspy_scrape.py` — fixed 5 terms × 5 locations × enabled boards matrix over
  [python-jobspy](https://github.com/speedyapply/JobSpy), `hours_old=72`, 50/query, `country_indeed=USA`.
  Thread pool + per-query `try`/`except` + a wall-clock budget (`JOBSPY_BUDGET_SEC`, 150s); dedups within
  the file on a normalized URL; drops rows with no employer; one summary line per board. Writes
  `$JOBSPY_OUT`.
- `src/adapters/jobspy.ts` — pure `normalizeJobSpy()` + a file read that **cannot throw**. 18 unit tests
  against a fixture trimmed from a real run (226 total).
- `scripts/jobspy-requirements.txt` (pinned `python-jobspy==1.1.82`), the `setup-python` + pip-cache +
  scrape steps in `monitor.yml` (all `continue-on-error`, `timeout-minutes: 5`), one `COMPANIES` entry,
  one `Ats` member, two lines in `index.ts`.
- `src/urlkey.ts` — a two-entry allow-list of *identifying* query params (`jk`, `currentJobId`).

### Measured (2026-09-11)
- **Local (residential IP):** Indeed 25/25 queries, 1,006 rows → 526 unique, **7.3s** total. ZipRecruiter
  Cloudflare `403` then `429` on every query, **0 rows**. LinkedIn not attempted (see below).
- **On the GitHub runner** (run 34645894976): Indeed 25/25 queries, 1,013 rows → 557 unique, **9.4s**;
  ZipRecruiter 0, same block. `[fetch] JobSpy: 557` → `[match] 3002 matched … of 22733 fetched` →
  `[done] alerted 19/19`. The datacenter-IP worry did not materialize for Indeed.
- The 526 rows carried a `job_url_direct` (the employer's real ATS link) on **100%** of rows and a JD on
  **100%**; 353 carried a structured pay range; 29 were Delaware-local.

### Decisions worth not relitigating
- **Out-of-process, file-passed, never fatal.** The scraper is ToS-gray, fragile and blockable. Calling it
  in-process would hand the monitor its failure modes; a JSON handoff plus a `continue-on-error` step
  means "blocked today" costs one log line. The adapter has no throw path at all.
- **No staffing-agency blocklist.** Asked for and deliberately not built: such lists are unmaintainable
  and cut real employers. The LLM screen already answers "is this a real fit", which is the actual
  question. The one hard drop is an empty company — that row can't be sponsor-matched, tracked or deduped.
- **LinkedIn off by default.** It rate-limits hard without residential proxies; left configurable
  (`JOBSPY_SITES`) rather than wired in, so it can't quietly eat the time budget.
- **ZipRecruiter kept despite scoring 0.** It costs ~2s, and an IP-level block is not a permanent
  property of the source. The summary line now says explicitly when a board returns 0 rows from every
  "successful" query — jobspy swallows 403/429 and returns an empty frame, so silence would otherwise
  read as "no jobs today".
- **Prefer `job_url_direct`.** It is both the better apply link and the thing that lets `dedupe()`
  collapse an Indeed copy of a req we already have from the employer's own board.
- **Empty string means unset.** An unset repo Variable in GitHub Actions is passed as an env var set to
  `""`, not as an absent one, so `os.environ.get(name, default)` silently configured **zero boards** on
  the first CI run (`[jobspy] 0 queries: 0 board(s)`). Every env read in the script is `or default`.
- **Pin the library.** It tracks board HTML that changes without notice; an unpinned upgrade is exactly
  how a quiet 0-row run happens.
- **Last in `COMPANIES`.** `dedupe()` keeps the first copy of a URL, so a direct adapter (which has a
  real JD-detail path) always wins the tie.
- **An adapter-provided salary survives enrichment.** `enrich()` now does
  `findSalary(description) ?? p.salary ?? null` — the boards publish a structured range the JD prose
  often never repeats, and `select.ts` ranks on it.

### Follow-ups
- **Residual dedup gap.** Two shapes, both seen in the 2026-09-11 dry run:
  (a) a row with no `job_url_direct` keeps the aggregator URL (the Zapply problem, already documented) —
  currently ~0% on Indeed;
  (b) `job_url_direct` is a *vanity redirect*, not the ATS URL. JPMorgan advertises on Indeed as
  `JPMorganChase.contacthr.com/<id>` while our Oracle CE adapter returns
  `jpmc.fa.oraclecloud.com/…/job/<id>`, so those reqs appear twice. Collapsing them needs a HEAD/redirect
  resolve per row, which is a fetch-per-posting this design is specifically trying to avoid — a
  per-employer vanity-host alias map would be the cheap 80% fix if the duplicates get annoying.
- **ZipRecruiter/LinkedIn need proxies to be real sources.** Both are IP-blocked from here and probably
  more so from a GitHub runner. A residential proxy is the only known fix and costs money — the honest
  position is that this feature is an *Indeed* feature today.
- **The matrix is fixed and small.** If Indeed keeps working, the cheapest next win is more DE/PA ring
  cities (Dover, Bear, Middletown, King of Prussia) rather than more search terms — the terms already
  overlap heavily (1,006 raw → 526 unique).
- **Per-board health over time.** A board silently degrading to 0 rows is only visible in the run log
  today. The `seen` table could carry a per-source row count to make a drop alertable.
- **Google Jobs (`site_name="google"`) is untried.** jobspy supports it and it aggregates the aggregators;
  it uses a different query syntax, so it's a separate piece of work.

- **Hung run 2026-09-12** — manual dispatch 34709543407 stopped producing output at 17:59 in the
  enrich/detail stage and was killed by GitHub's 6h job limit at 23:53; an orphan
  `chrome-headless-shell` was still alive, pointing at the PageUp Playwright detail path
  (`fetchPageUpDetail` → `loadHtml`). `page.goto`/`waitForSelector` carry 60s timeouts, so the
  suspect is `newPage()`/context creation or a WAF page that never settles. Mitigated with a
  job-level `timeout-minutes: 40`; root cause still open — consider wrapping each PageUp call in
  `Promise.race` with a hard deadline and recycling the browser context on timeout.

---

## Job-alert emails as a source (2026-09-16)

**The problem it kills:** five job boards are unreadable by this monitor and always will be.
Handshake is behind school SSO (and is where a large share of the new-grad inventory lives);
LinkedIn, ZipRecruiter, Glassdoor and a growing share of Indeed are behind Cloudflare / a WAF / hard
rate limits — the JobSpy source measured ZipRecruiter at **0 rows, 403 then 429, from every query on
a residential IP**, and LinkedIn is off by default for the same reason. None of that is worth
fighting: proxy rotation, CAPTCHA solving and automated SSO login are all explicitly out of scope.

**The move:** stop pulling, start receiving. Every one of those sites will *push* matching jobs to an
inbox if you save a search with email alerts on, so the monitor reads the alert emails over IMAP.
For Handshake this is the only route that exists. It is also the most durable source here — no bot
detection is involved, and a board redesigning its search UI doesn't break it.

### Shipped
- `src/adapters/emailalerts.ts` — pure `normalizeEmailAlerts(html, meta)` plus an IMAP read that
  **cannot throw**. Read-only mailbox (`mailbox.open(…, { readOnly: true })`), `SINCE` window
  (`ALERT_INBOX_DAYS`, 3), a 200-message cap, a 90s wall-clock budget, per-message `try`/`catch`.
  Credentials from `ALERT_INBOX_USER` / `ALERT_INBOX_APP_PASSWORD` (+ optional `_HOST`, `_PORT`,
  `_MAILBOX`, `_DAYS`, `_MAX_MESSAGES`, `_BUDGET_SEC`); unset ⇒
  `[fetch] Email alerts: skipped (no inbox configured)` and zero rows.
- `JOB_URL_SHAPES` — a one-row-per-board table (Handshake · LinkedIn · Indeed · ZipRecruiter ·
  Glassdoor) giving host, path, where the job id lives and which params survive. Adding a board is
  one row. Tracking wrappers are unwrapped first (`?url=`/`?targetUrl=`/`?redirect=`… **and** the
  SendGrid shape that hides the destination percent-encoded in the path), per-send tracking params
  are stripped, `/rc/clk` is rewritten to `/viewjob?jk=` and LinkedIn's `/comm/` prefix is dropped so
  rows still collapse against the same req from a direct source.
- `scripts/alerts-dump.ts` + `npm run alerts -- --dump` — the diagnostic. Prints sender/subject/date
  and the link count per message, and writes every message that yielded **zero** links to
  `$ALERT_DUMP_DIR`. This is the only way these parsers get corrected, since they were written with
  no real email to look at.
- `test/emailalerts.test.ts` — **73 tests** (308 total) over five synthesized provider fixtures plus
  the URL table, the tracking unwrapper, the entity decoder, the company/location heuristics, merge
  behaviour and `inboxConfig`. No network in `npm test`.
- Two secrets in `monitor.yml`, docs in `.env.example` + README (including the manual setup checklist
  Ray has to run through), one `COMPANIES` entry, one `Ats` member, two lines in `index.ts`,
  `US_STATE_NAMES` exported from `match.ts`.
- Deps: `imapflow` (IMAP) + `mailparser` (MIME) — both Nodemailer-project, both maintained.

### Decisions worth not relitigating
- **Parse links, not layout.** Alert templates are regenerated constantly and differ per send, so
  nothing is pinned to an HTML structure: every anchor is extracted, and the *URL shape* decides
  whether it's a job. A job URL's format changes far more slowly than a mail template's markup.
- **An unknown employer becomes the alert source, never a guess.** `company` is the key for the USCIS
  sponsor lookup, the tracker row and `postingKey` — a wrong name is much worse than a vague one, so
  an underivable company becomes "Handshake"/"LinkedIn" and the LLM screen works from the title.
- **The backward look for a company is fenced to the same table cell.** The first version walked back
  to the previous anchor and cheerfully inherited the *previous job's* employer and location. Only
  the company is taken from behind, never the location: an unknown location passes the filter, a
  wrong one doesn't.
- **Read-only, no exceptions.** Ray reads this inbox himself; the monitor must not mark anything read
  or touch a flag. That also keeps a re-run idempotent.
- **A second dependency (`mailparser`) was accepted.** Alert mail is multipart/alternative with
  quoted-printable or base64 bodies and assorted charsets; hand-rolling that decoding for messages
  we cannot test against would be the fragile choice, not the frugal one.
- **Id-less links keep their query.** Indeed's sponsored `/pagead/clk` rows carry no `jk`. Stripping
  the query (as the id-bearing shapes do) would collapse *every* sponsored row in a run onto the
  single URL `indeed.com/pagead/clk`; instead the non-tracking query survives and the id is a hash of
  it, so distinct jobs stay distinct and a re-alert still dedupes.
- **An unclosed `<a>` can't swallow the next card.** The anchor regex refuses to cross another `<a`,
  because this HTML is routinely invalid and a greedy match turned the following job's whole card
  into a "title".
- **Last in `COMPANIES`.** Same rule as the lists and JobSpy: `dedupe()` keeps the first copy of a
  URL, and a direct adapter's copy has a JD.

### Follow-ups
- **The parsers have never seen a real email.** Fixtures are synthesized and say so. First real pass:
  `npm run alerts -- --dump`, then fix the shape table / heuristics and replace the fixtures with
  captured HTML. Expect the company/location derivation to need the most work — especially LinkedIn's
  digest layout and Glassdoor's card header.
- **Nothing monitors whether the alerts are still arriving.** If a board disables an alert for
  inactivity, or the mail starts landing in spam, this source quietly returns fewer rows; only the
  `[alerts] …` count line shows it. A "0 messages for N consecutive runs" warning needs the same
  per-source state table the D1 follow-up wants.
- **Gmail-specific assumptions.** Defaults are Gmail IMAP + an app password. Outlook/Office365 has
  dropped basic auth for most tenants and would need OAuth2 (`imapflow` supports it), so a personal
  Outlook inbox is not a drop-in.
- **`ALERT_INBOX_DAYS=3` vs. a 15-minute cron** means every alert is re-parsed ~288 times. That costs
  one IMAP session per run and is why the cap and budget exist; the rows dedupe on `company:id`, so
  the only real cost is time. If the inbox gets busy, drop the window to 1 day rather than raising
  the cap.
- **Only the HTML part is parsed.** A text-only alert (rare, but Indeed offers one) yields nothing —
  `textAsHtml` from mailparser covers the common case, but bare URLs in plain text carry no title and
  a posting with no title can't pass the pre-filter anyway.

---

## Weekly NYC company report + local networking overlay (2026-12-02)

**The problem it kills:** 61 days of daily "apply to these 5" queues, and zero applications traced back to
them — Ray's real applications came through LinkedIn and referrals. The weekly plan is "NYC cap-exempt
first, then NYC companies with a real new-grad H-1B record (no record, don't apply), plus referrals", and
it starts from a list of *employers*, not postings. The daily queue answered a question nobody was asking.

### Shipped
- `src/companies.ts` (pure: role filter, employer grouping, viability, ordering), `src/weekly.ts` (pure:
  NY week key, Telegram rendering), `src/weekly-state.ts` (Supabase reads/writes shared by both entrypoints),
  `src/run-weekly.ts` (`npm run weekly [-- --dry-run]`).
- `supabase/0006_weekly_report.sql` — `monitor_weekly_report` (`week_start` = the NY Monday, plus counts).
- `.github/workflows/weekly-report.yml` — two Monday cron lines (12:31 / 13:31 UTC), once-per-NY-week
  guard in the job, failure alert. `daily-digest.yml` is now `workflow_dispatch` only.
- Local-only overlay: `src/network-log.ts` (pure: markdown tables → people, status, employer guess),
  `src/network-overlay.ts` (pure: match + render), `src/run-network.ts` (`npm run network [-- --send]`).
- `sponsors.ts` gained `nameIndex()` so the overlay reuses the H-1B matcher; `sendTelegram` now reports
  whether every part was accepted; `sbGetAll` exported. 92 new unit tests (456 total), synthetic people only.

### Decisions worth not relitigating
- **Employer, not posting, is the unit.** The decision it feeds is "where do I look for a referral and
  apply this week". Top 3 roles per employer are enough to act on.
- **Viable = cap-exempt or ≥1 *initial* approval.** `hasSponsorHistory` also counts continuing approvals
  (extensions/transfers), which say nothing about hiring a new grad.
- **Unviable employers are a count, not a list.** The plan says "no record, don't apply"; listing them
  would invite exactly the applications the plan rules out.
- **Re-match against the current USCIS index at report time.** A snapshot taken before an index refresh,
  or while the index was unreadable, carries stale or no history.
- **Week de-dup in the data, recorded only after Telegram accepted the message.** Same lesson as the
  digest's clock gate: GitHub cron runs hours late. `sendTelegram` used to swallow HTTP failures, so a
  failed send would have burned the week; it now returns a boolean the runner checks.
- **The overlay is local-only by construction**, not by convention: no workflow references it, input and
  output default to the repo's parent directory, an output path inside the repo is refused, `.gitignore`
  blocks both file names, stdout prints counts only, and nothing derived from the log touches Supabase.
- **Employer extraction is conservative.** Only `role @ X`, `role at X`, `X <role>` and `X 工程師`, skipping
  schools, former/incoming employers and internships. A wrong employer points Ray at the wrong company for
  a referral; a missing one costs a line.

### Follow-ups
- **First dry run (2026-12-02) was empty — and not only because of the credit outage.** 1,193 candidates in
  7 days, 29 in greater NYC, 13 of them SWE/DE, and every one of the 13 carries the regex
  `sponsorship: "no"` flag (over 30 days: all 235 NYC candidates are flagged "no", vs ~20% elsewhere). That
  is consistent with only no-sponsorship NYC roles bypassing the outage hold-back, but it is worth
  confirming once the ranking fix ships that NYC "unknown" roles start reaching `monitor_candidates`.
- **Employer extraction misses** a "role, Company" order ("Backend Engineer, Acme") and product-qualified
  names ("Acme Search SWE" → "Acme Search", which the one-direction matcher then refuses). Both fail
  safe (no match); widen only with a fixture for each new shape.
- **Already-applied roles still count** toward an employer. Joining `Applications_Log.md` (local) would
  let the overlay mark "applied" companies; the CI report has no access to it by design.

## NYC-first source expansion (2026-12-02)

Ray's weekly plan is NYC cap-exempt employers first, then NYC companies with a real new-grad H-1B
record. The source list was Bay-Area tech + Delaware heavy. This pass took it from **111 → 133 direct
sources** (9 → 14 ATS platforms / careers sites) and **21 → 35 cap-exempt**. Same method as the
September pass: grep the employer's own careers page for an ATS hostname, probe the real listing for a
200 with job data, never guess an id. Every new reader is a plain unauthenticated GET of a public,
robots-allowed listing; nothing that answered with a challenge, 401/403 or login wall was worked around.

### Added — 22 sources (fetch counts: see the dry-run line under "Verified")

| Source | Reader | Cap-exempt | Where the id came from |
|---|---|---|---|
| NewYork-Presbyterian | Workday `nyp/wd1/nypcareers` | yes | Phenom site `careers.nyp.org`; its embedded search JSON links every apply URL to this tenant |
| Hospital for Special Surgery | Workday `hss/wd1/HSS_Careers` | yes | `hss.edu/careers` |
| NJIT | Workday `njit/wd108/NJIT_Careers` | yes | `hr.njit.edu/careers` (was a dead end in Sept — the link now exists) |
| Stevens Institute of Technology | Workday `stevens/wd5/External` | yes | `stevens.edu/hr/careers-at-stevens` |
| Brookhaven National Laboratory | Workday `bnl/wd1/Externa` (sic) | yes | `bnl.gov/careers` |
| Cold Spring Harbor Laboratory | Workday `cshl/wd12/CSHL` | yes | `cshl.edu/about-us/careers` |
| SUNY Downstate | Oracle CE `ibqujb.fa.ocs.oraclecloud.com` / `CX_1` | yes | `jobs.downstate.edu` is now a vanity host for Oracle CE (no longer PageUp) |
| Rockefeller University | **Jibe** `careers.rockefeller.edu` | yes | iCIMS behind a Jibe front end |
| Albert Einstein College of Medicine | **Jibe** `careers.einsteinmed.edu` | yes | same |
| New York University | **iCIMS** `uscareers-nyu.icims.com` | yes | NYU staff portal (`careers-nyu` is the same reqs plus global) |
| Hackensack Meridian Health | **iCIMS** `careers-hackensackmeridianhealth.icims.com` | yes | `jobs.hackensackmeridianhealth.org` |
| Princeton University | **iCIMS** `main-princeton.icims.com` | yes | (its `careers.princeton.edu` front is Cloudflare-403) |
| Columbia University | **Clinch** `opportunities.columbia.edu` | yes | rebuilt on Clinch since the Sept dead end |
| Teachers College, Columbia | **Clinch** `employment.tc.columbia.edu` | yes | |
| Incyte (moved, not new) | **Jibe** `careers.incyte.com` | no | the old iCIMS stub returned nothing; Jibe's JSON reads it |
| Mastercard | Workday `mastercard/wd1/CorporateCareers` | no | Phenom `careers.mastercard.com` → this tenant |
| Tower Research Capital | Greenhouse `towerresearchcapital` | no | embed script on `tower-research.com/open-positions` |
| Virtu Financial | Greenhouse `virtu` | no | embed script on `virtu.com/careers` |
| Nielsen | SmartRecruiters `TheNielsenCompany` | no | `nielsen.com/careers` (not the NielsenIQ board) |
| Bloomberg | **Avature** `bloomberg.avature.net/careers` | no | `bloomberg.com/company/careers` itself is a 403 "are you a robot" page; the Avature portal is not |
| Jane Street | **own JSON** `janestreet.com/jobs/main.json` | no | fetched by the open-roles page's own script |
| Etsy | **Clinch** `careers.etsy.com` | no | |
| Amazon (New York City) | **own JSON** `amazon.jobs/en/search.json` | no | the search page's backing endpoint |

H-1B record behind the cap-subject picks (USCIS FY21–23 initial approvals, NY/NJ filings, from
`data/sponsors.json`): Amazon Development Center 998, Bloomberg 358, Mastercard 141, Nielsen 55, Jane
Street 45, Tower 23, Etsy 18, Virtu 13.

### Code

- **`adapters/icims.ts` rewritten** (was a no-op stub). A *classic* iCIMS portal publishes every req in
  a public `/sitemap.xml` (advertised in its robots.txt): one request per board. Titles are rebuilt from
  the URL slug (`---` → ` - `, `%2c` → `,`, grade numerals upper-cased); `lastmod` is the date. The job
  page's JSON-LD `JobPosting` gives the JD and the real city on enrichment (`Posting.icimsDetail`, one
  branch in `enrich`). The September "iCIMS is unreadable" verdict was about Jibe SPAs, not iCIMS itself.
- **`adapters/jibe.ts`** — the Jibe SPA's own `/api/jobs?page=N&limit=100` JSON, JD inline, pages 5 s
  apart (robots `crawl-delay: 5`).
- **`adapters/clinch.ts`** — sitemap-only, see the Columbia note below.
- **`adapters/avature.ts`** — `SearchJobs/?jobRecordsPerPage=12&jobOffset=N`, 1 s between pages.
- **`adapters/janestreet.ts`**, **`adapters/amazon.ts`** — one company each, public JSON.
- **`adapters/html.ts`** — entity decoding, plain-text, sitemap parsing and a `getText` that accepts
  **only HTTP 200** (an AWS WAF challenge is a 202, and must surface as a failure, not as an empty board).
- **`locationHint`** on `CompanySource` (`adapters/location-hint.ts`) — appended to a location that names
  no state, in `collectAll` and again after enrichment resolves real locations. Without it NYP's
  "NYP/Weill Cornell Medical Center", NJIT's "Tiernan Hall" and every iCIMS row (empty location) ranked
  as "elsewhere". Known approximation: NYP's Westchester/Hudson Valley sites read as NYC metro.
- 32 new unit tests over fixtures shaped from the live responses (396 total, 33 files).
- **Filter tune:** hospital boards push imaging and food-service tiers through the wide
  `technologist`/`associate` includes, so both nets now exclude `radiology`, `radiologic`,
  `ultrasound`, `sonographer`, `mri`, `ct`, `x ray`, `nuclear medicine`, `catering`, `food service`
  (whole-word, title only — ", CT" in a location is untouched). Applied to the dry-run output below it
  removes 23 rows, all clinical (Hackensack 21, Einstein 1, Princeton 1). `surgical`/`vascular` were
  tried and dropped: they also caught Medtronic's "Quality Engineer I - Software (Surgical)".
- Also fixed: `githublist.ts` carried a literal NUL byte inside `parts.join("…")`, which made git treat
  the file as binary. Replaced with the `\u0000` escape (same character, same hashes).

### Verified (2026-12-02)

`npm test` 396/396, `npm run typecheck` clean. `npm run check` was not usable as a signal today:
every Workday tenant, old and new, answered **HTTP 429** from this IP after the morning's probing
(each new tenant had returned 200 with jobs when probed individually first). Full `npm run dry-run`
(run before the filter tune above): `[health] 132/138 sources ok`, `[match] 2637 matched (US, ≤14d)
of 24871 fetched`, `[dry-run] 1499 would alert`. **Every new source logged `[fetch] <name>: N` with
N>0 and none FAILED.** The six failures were all existing sources (see follow-ups).

| New source | fetched | would alert | NYC-metro | NYC-metro SWE/DE |
|---|---|---|---|---|
| Jane Street | 220 | 28 | 26 | 7 |
| Virtu Financial | 42 | 11 | 7 | 3 |
| Bloomberg | 301 | 19 | 14 | 1 |
| Amazon (NYC) | 500 | 25 | 14 | 1 |
| Columbia University | 682 | 7 | 7 | 1 |
| New York University | 223 | 2 | 2 | 1 |
| NJIT | 28 | 4 | 4 | 0 |
| Tower Research Capital | 92 | 1 | 1 | 0 |
| Nielsen | 29 | 1 | 1 | 0 |
| NewYork-Presbyterian | 5* | 1 | 1 | 0 |
| Albert Einstein College of Medicine | 33 | 1 | 1 | 0 |
| Princeton University | 82 | 8 | 0 (NJ) | 0 (2 data-engineer roles in Princeton NJ) |
| Hackensack Meridian Health | 1389 | 33 → 12 after the tune | 0 (NJ) | 0 |
| Mastercard | 94* | 2 | 0 | 0 |
| Hospital for Special Surgery | 44* | 0 | – | – |
| Stevens | 13* · BNL 22* · CSHL 7* · SUNY Downstate 7 · Rockefeller 26 · Teachers College 19 · Etsy 60 · Incyte 97 | 0 | – | – |

\* Workday counts are low because the first search term ("software engineer") was 429'd on every
tenant in this run; the other three terms carried the fetch. **Total: 14 NYC-metro SWE/data-eng
would-alert roles from the new sources** (SWE/DE = title regex over software/developer/front-end/
back-end/platform/SRE/data-engineer; 78 NYC-metro would-alert roles of any family; 143 overall).

### Columbia / Clinch: why sitemap-only

Columbia's listing pages are server-rendered now (the Sept note said otherwise — it was rebuilt), and
the first two pages read fine. The third, 5 s later per `crawl-delay`, came back **HTTP 202 with an AWS
WAF JS challenge**, and from then on every listing page on Columbia *and* Teachers College answered 202
(Etsy's did not). That is a bot check, so the adapter does not page the listing at all. It reads
`/sitemap.xml` instead — advertised in robots.txt, unchallenged, one request for the whole board (682
Columbia roles, each with a `lastmod`). Cost: Clinch slugs run title and city together, so titles keep
the campus words ("Research Staff Assistant Manhattanville"); state/country are peeled off into the
location. There is no JD (the job page is the same WAF-guarded app, and at `crawl-delay: 5` a per-role
fetch would cost minutes per run anyway).

### Investigated and NOT added — exact dead end

- **NYU Langone Health** — `jobs.nyulangone.org` is WordPress; the job list loads client-side from
  `jobsapi-internal.m-cloud.io` (a Radancy/CWS API with "internal" in its name, keyed per org) and the
  apply flow is SilkRoad (`jobs.silkroad.com/NYULangone/NYULHCareers`, robots `Crawl-Delay: 10`). No
  public listing a plain GET reads. (Sept: SilkRoad OpenHire — unchanged in substance.)
- **Weill Cornell Medicine** — SAP SuccessFactors Recruiting Marketing at `jobs.weill.cornell.edu`. The
  RSS feed exists but lives under `/services/`, which robots.txt disallows. The search page renders only
  5 tiles per request (196 roles → 40 requests). The public `sitemap.xml` is allowed and lists all 196
  (`/NY/job/New-York-Financial-Analyst-I-NY-10065/1437040400/`), but the slug fuses city and title with
  no separator — viable as a follow-up "RMK sitemap" adapter if city prefixes are stripped per source.
- **The New School** — `newschool.edu` answers **HTTP 429 "Vercel Security Checkpoint"**. Dead end.
- **Barnard College** — `barnard.edu/careers` **403 Access denied**. Dead end.
- **CUNY** — re-checked: `cuny.jobs` is still a 92-byte stub and `cuny.edu/employment/search-jobs` has
  no ATS hostname; hiring runs through CUNYfirst (PeopleSoft). No public feed.
- **Stony Brook University** — still Taleo (`stonybrooku.taleo.net/careersection/…`); no adapter, and
  Taleo's `jobsearch.ftl` is JS-driven. (SUNY Downstate moved to Oracle; Stony Brook has not.)
- **Pace University** — UKG Ready / SaaSHR (`secure6.saashr.com/ta/6000630.careers`). Not probed further;
  one employer on a platform with no adapter. Candidate for later.
- **The Cooper Union** — no ATS; openings are Drupal pages at `cooper.edu/work/employment-opportunities`
  with email applications, a handful a year.
- **New York Genome Center** — SilkRoad (`jobs.silkroad.com/NYGenome/Careers/Jobs/{id}`); the listing is
  a WordPress page on `nygenome.org` (~20 roles), and `jobs.silkroad.com/NYGenome/Careers` redirects
  back to it. Would need a one-site HTML scraper. Not added.
- **Princeton front end** — `careers.princeton.edu` is Cloudflare **403** (the iCIMS portal underneath
  was added instead). **Incyte / Rockefeller iCIMS sitemaps** — `careers-incyte.icims.com` and both
  Rockefeller iCIMS hosts answer `/sitemap.xml` with **403**; their Jibe fronts were used instead.
- **Goldman Sachs** — `higher.gs.com/roles` is a client-rendered app over a private API; the
  only ATS hostname on goldmansachs.com is a bare `recruiting360.avature.net/` reference, not a job-board
  link, so no portal path was verified (and none was guessed). Not added.
- **Morgan Stanley** — `morganstanley.com/careers/` is a 404 from a plain fetch; ATS not identified.
- **BlackRock** — `careers.blackrock.com` has no ATS hostname (early careers link to Beamery flows);
  `/job-search-results/` 404. Unidentified.
- **Two Sigma**, **D. E. Shaw**, **Jefferies** — own sites with no ATS hostname. D. E. Shaw's
  `deshaw.com/careers` does server-render its openings (`/careers/{slug}-{id}` links) — a one-site HTML
  scraper is possible later (35 NY approvals).
- **Moody's** — SuccessFactors (`career8.successfactors.com`, company `MoodysProd`); same platform gap as
  Weill Cornell.
- **Hudson River Trading** — `hudsonrivertrading.com/careers` **403**; its board token could not be read
  off its own page, so it was not guessed.
- **DoorDash** (`careersatdoordash.com` **403**), **Uber** (`jobs.uber.com` Cloudflare "Just a moment"
  **403**) — dead ends.
- **Plaid, Oscar Health, Flatiron Health, Chainalysis, Paxos** — careers pages carry no ATS hostname in
  the server HTML (boards load client-side). Re-check by hand for an embed token.
- **Google / Meta / Microsoft** — the biggest sponsors in the index, but none publishes a simple public
  listing endpoint; not attempted.

### Follow-ups

- Bloomberg's Avature portal ignores a larger page size, so a full read is ~26 page loads (~60 s) every
  run. If run time becomes a problem, read only the first few pages (the list is newest-first) and rely
  on the `seen` state.
- An "RMK sitemap" adapter would unlock Weill Cornell (and Moody's, if its RMK site has one).
- The iCIMS/Clinch `lastmod` is last-updated, not first-posted: a refreshed req reads as fresh.
- iCIMS titles come from the slug; the JSON-LD on enrichment has the real title but `JobDetail` has no
  title field. Adding one would fix alert titles for iCIMS (and future sitemap adapters).
- **Seen in passing, not fixed here (existing sources):** Thoughtworks' Greenhouse board
  (`thoughtworks`) and Cursor's Ashby board (`cursor`) both return **HTTP 404** now — they have moved
  ATS; re-identify from their careers pages. *(Fixed 2026-12-16: Thoughtworks is on Ashby as
  `thoughtworks` — its careers page's `/rest/careersv2/jobs` ids all match that board; Cursor was
  removed, its careers page lists no open roles. `test/config.test.ts` now fails any source whose
  `ats` lacks its board id or still carries another ATS's.)* Drexel, Seton Hall and Swarthmore (PageUp/Playwright)
  timed out in `waitForSelector` on both dry runs *(fixed 2026-12-22, see "PageUp boards that moved")*,
  and Spotify's Lever call timed out once. And every Workday tenant answered **HTTP 429** to its
  first search term ("software engineer") from this residential IP after a morning of probing — the
  per-term catch kept the other three terms, but those runs under-count Workday SWE roles. Worth a
  look if CI shows the same pattern (a short back-off and one retry on 429 would cover it).

---

## PageUp boards that moved (2026-12-22)

Drexel, Rowan, Seton Hall and Swarthmore each waited 60 s for `a.job-link` and failed as `timeout`. The
cause was not a bot challenge: the schools had left PageUp, the old listing URL redirected to a new
board, and that board has no `a.job-link`. The dates are the last good and first failed CI runs sampled.

| Source | Last good → first failed | `/en-us/listing/` now goes to | Now |
|---|---|---|---|
| Swarthmore | 09-25 → 10-01 | 301 → Workday `swarthmore/wd108/External` | Workday, 31 roles on the board |
| Drexel | 10-01 → 10-08 | 307 → Clinch, same host | Clinch sitemap, 56 roles |
| Seton Hall | 10-22 → 10-29 | 307 → Clinch, same host | **removed**, see below |
| Rowan | 12-17 → 12-18 | 307 → Clinch, same host | Clinch sitemap, 151 roles |

- **Seton Hall was removed.** Its Clinch site is the only one here whose robots.txt says
  `User-agent: *` / `Disallow: /`; the other five block only a few paths (`/api/`, `/me/`, query searches). The
  sitemap does answer a plain GET, but this monitor reads robots-allowed listings only. Re-check
  `jobs.shu.edu/robots.txt`: if it opens up, the source is one config line.
- **Cost of the move:** Clinch gives no JD, and titles carry the campus words, as for Columbia. Ids
  changed too, so roles posted in the last 14 days alert once more (19 on 2026-12-22).
- **Fail fast next time** `[x]` (2026-12-23): University of Delaware is the last PageUp source. If its
  listing redirects to a page with no job links, it now fails after 10 s as `moved` and logs the new address.
