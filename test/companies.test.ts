import { describe, it, expect } from "vitest";
import { type Candidate } from "../src/candidates";
import {
  ROLES_PER_COMPANY,
  companyKey,
  isViable,
  roleQualifies,
  selectWeeklyCompanies,
  targetFamily,
} from "../src/companies";
import { type SponsorHistory } from "../src/sponsors";
import { type LlmVerdict } from "../src/types";

const NOW = Date.parse("2026-11-30T15:00:00Z"); // Monday 10:00 in New York
const DAY = 86_400_000;

const verdict = (over: Partial<LlmVerdict> = {}): LlmVerdict => ({
  newGradFit: "yes",
  seniority: "new-grad",
  roleFamily: "swe",
  sponsorship: "silent",
  remoteUS: false,
  summary: "Entry-level backend role.",
  ...over,
});

const hist = (matched: string, initial: number, over: Partial<SponsorHistory> = {}): SponsorHistory => ({
  matched,
  initialApprovals: initial,
  continuingApprovals: 10,
  lastFy: 2025,
  fyRange: [2023, 2025],
  confidence: "exact",
  states: ["NY"],
  nearMiss: false,
  ...over,
});

let n = 0;
const mk = (over: Partial<Candidate> = {}): Candidate => {
  n++;
  return {
    key: `Acme:${n}`,
    company: "Acme Corp",
    title: "Software Engineer",
    location: "New York, NY",
    url: `https://jobs.example.com/${n}`,
    postedOn: "2026-11-29",
    postedDaysAtCapture: 1,
    firstSeen: new Date(NOW - DAY).toISOString(),
    salary: null,
    remote: false,
    capExempt: false,
    via: null,
    sponsorship: "unknown",
    sponsorshipReason: null,
    llm: verdict(),
    sponsorHistory: hist("ACME CORP", 40),
    ...over,
  };
};

const opts = { windowDays: 7, now: NOW };

describe("roleQualifies", () => {
  it("keeps a new-grad NYC SWE role at face value", () => {
    expect(roleQualifies(mk(), NOW)).toBe(true);
  });

  it("drops roles outside greater NYC, including Delaware and upstate", () => {
    expect(roleQualifies(mk({ location: "Wilmington, DE" }), NOW)).toBe(false);
    expect(roleQualifies(mk({ location: "Buffalo, NY" }), NOW)).toBe(false);
    expect(roleQualifies(mk({ location: "USA - New York - Malta" }), NOW)).toBe(false);
    expect(roleQualifies(mk({ location: "Manhattan Beach, CA" }), NOW)).toBe(false);
    expect(roleQualifies(mk({ location: "Uniondale, NY" }), NOW)).toBe(true);
    expect(roleQualifies(mk({ location: "Jersey City, NJ" }), NOW)).toBe(true);
    expect(roleQualifies(mk({ location: "Newark, NJ" }), NOW)).toBe(true);
  });

  it("keeps only SWE and data-engineering families", () => {
    expect(roleQualifies(mk({ llm: verdict({ roleFamily: "data-engineer" }) }), NOW)).toBe(true);
    expect(roleQualifies(mk({ llm: verdict({ roleFamily: "data-analyst" }) }), NOW)).toBe(false);
    expect(roleQualifies(mk({ llm: verdict({ roleFamily: "ml" }) }), NOW)).toBe(false);
  });

  it("falls back to the title when there is no verdict", () => {
    expect(targetFamily(mk({ llm: null, title: "Data Engineer I" }))).toBe("data-engineer");
    expect(roleQualifies(mk({ llm: null, title: "Business Analyst" }), NOW)).toBe(false);
    expect(roleQualifies(mk({ llm: null, title: "Backend Developer" }), NOW)).toBe(true);
  });

  it("drops out-of-reach roles: an LLM reject, or a senior title with no verdict", () => {
    expect(roleQualifies(mk({ llm: verdict({ newGradFit: "no", seniority: "senior" }) }), NOW)).toBe(false);
    expect(roleQualifies(mk({ llm: null, title: "Staff Software Engineer" }), NOW)).toBe(false);
    expect(roleQualifies(mk({ llm: verdict({ newGradFit: "maybe" }) }), NOW)).toBe(true);
  });

  it("drops roles whose sponsorship is ruled out by the regex or the LLM", () => {
    expect(roleQualifies(mk({ sponsorship: "no" }), NOW)).toBe(false);
    expect(roleQualifies(mk({ llm: verdict({ sponsorship: "no-sponsorship" }) }), NOW)).toBe(false);
  });
});

describe("viability and grouping keys", () => {
  it("counts cap-exempt or initial approvals as viable, never continuing-only", () => {
    expect(isViable(true, null)).toBe(true);
    expect(isViable(false, hist("X", 3))).toBe(true);
    expect(isViable(false, hist("X", 0))).toBe(false); // transfers only: not a new-grad record
    expect(isViable(false, hist("X", 9, { confidence: "none", matched: null }))).toBe(false);
    expect(isViable(false, null)).toBe(false);
  });

  it("keys on the USCIS name when matched, else on the normalized ATS name", () => {
    expect(companyKey("Fakebank Chase", hist("FAKEBANK CHASE & CO", 5))).toBe("fakebank chase");
    expect(companyKey("Fakebank Chase & Co.", null)).toBe("fakebank chase");
  });
});

describe("selectWeeklyCompanies", () => {
  it("groups two spellings of one employer together", () => {
    const pool = [
      mk({ company: "Fakebank Chase", sponsorHistory: hist("FAKEBANK CHASE & CO", 900) }),
      mk({ company: "FAKEBANK CHASE & CO", sponsorHistory: hist("FAKEBANK CHASE & CO", 900) }),
    ];
    const r = selectWeeklyCompanies(pool, opts);
    expect(r.companies).toHaveLength(1);
    expect(r.companies[0].roleCount).toBe(2);
    expect(r.companies[0].name).toBe("Fakebank Chase");
    expect(r.companies[0].aliases).toEqual(["Fakebank Chase", "FAKEBANK CHASE & CO"]);
  });

  it("does not merge employers that only share a first word", () => {
    const pool = [
      mk({ company: "Alloy Labs", sponsorHistory: hist("ALLOY LABS INC", 5) }),
      mk({ company: "Alloy Steel", sponsorHistory: hist("ALLOY STEEL LLC", 5) }),
    ];
    expect(selectWeeklyCompanies(pool, opts).companies).toHaveLength(2);
  });

  it("orders cap-exempt first, then initial approvals, then open roles", () => {
    const pool = [
      mk({ company: "Big Approvals", sponsorHistory: hist("BIG APPROVALS", 500) }),
      mk({ company: "Few Approvals", sponsorHistory: hist("FEW APPROVALS", 5) }),
      mk({ company: "Few Approvals Two", sponsorHistory: hist("FEW APPROVALS TWO", 5) }),
      mk({ company: "Few Approvals Two", sponsorHistory: hist("FEW APPROVALS TWO", 5) }),
      mk({ company: "Example University", capExempt: true, sponsorHistory: null }),
    ];
    const names = selectWeeklyCompanies(pool, opts).companies.map((c) => c.name);
    expect(names).toEqual(["Example University", "Big Approvals", "Few Approvals Two", "Few Approvals"]);
  });

  it("skips unviable employers but counts them", () => {
    const pool = [
      mk({ company: "No Record One", sponsorHistory: null }),
      mk({ company: "No Record Two", sponsorHistory: hist("NO RECORD TWO", 0) }),
      mk({ company: "Has Record", sponsorHistory: hist("HAS RECORD", 2) }),
    ];
    const r = selectWeeklyCompanies(pool, opts);
    expect(r.companies.map((c) => c.name)).toEqual(["Has Record"]);
    expect(r.counts.unviable).toBe(2);
    expect(r.counts.roles).toBe(3);
  });

  it("prefers a fresh lookup over the history frozen into the snapshot", () => {
    const pool = [mk({ company: "Late Sponsor", sponsorHistory: null })];
    const r = selectWeeklyCompanies(pool, { ...opts, lookup: () => hist("LATE SPONSOR", 7) });
    expect(r.companies).toHaveLength(1);
    expect(r.companies[0].initialApprovals).toBe(7);
  });

  it("only reads candidates first seen inside the window", () => {
    const pool = [mk(), mk({ firstSeen: new Date(NOW - 9 * DAY).toISOString() })];
    expect(selectWeeklyCompanies(pool, opts).counts.pool).toBe(1);
  });

  it("collapses the same posting reached through two sources", () => {
    const pool = [
      mk({ url: "https://jobs.example.com/req/42?src=list" }),
      mk({ url: "https://jobs.example.com/req/42/" }),
    ];
    expect(selectWeeklyCompanies(pool, opts).companies[0].roleCount).toBe(1);
  });

  it("does not count another source's copy of a role as a second role", () => {
    const pool = [
      mk({ via: "Indeed", url: "https://grnh.se/2me0uy981us" }),
      mk({ key: "own", url: "https://boards.greenhouse.io/acme/jobs/8486476" }),
      mk({ via: "Zapply list", url: "https://zapply.jobs/l/d/greenhouse-acme-8486476" }),
    ];
    const r = selectWeeklyCompanies(pool, opts);
    expect(r.counts.roles).toBe(1);
    expect(r.companies[0].topRoles.map((t) => t.candidate.key)).toEqual(["own"]);
  });

  it("keeps two reqs when a list repeats one of them with the same address", () => {
    const pool = [
      mk({ via: "SimplifyJobs list", url: "https://gh.io/acme/jobs/1111111?src=list" }),
      mk({ url: "https://gh.io/acme/jobs/1111111" }),
      mk({ url: "https://gh.io/acme/jobs/2222222" }),
    ];
    expect(selectWeeklyCompanies(pool, opts).companies[0].roleCount).toBe(2);
  });

  it("joins two company names that list the same posting, keeping the H-1B record", () => {
    // "Amazon" matches no single USCIS filer; Indeed's "Amazon.com" does.
    const pool = [
      mk({ company: "Amazon", sponsorHistory: null, url: "https://www.amazon.jobs/en/jobs/10628296/swe-ny" }),
      mk({ company: "Amazon", sponsorHistory: null, url: "https://www.amazon.jobs/en/jobs/10630346/fde", title: "Forward Deployed Engineer" }),
      mk({
        company: "Amazon.com",
        via: "Indeed",
        sponsorHistory: hist("AMAZON.COM SERVICES LLC", 10229),
        url: "https://www.amazon.jobs/jobs/10628296/swe--ny?cmpid=1",
      }),
    ];
    const r = selectWeeklyCompanies(pool, opts);
    expect(r.counts).toEqual({ pool: 3, roles: 2, unviable: 0 });
    expect(r.companies).toHaveLength(1);
    expect(r.companies[0]).toMatchObject({ initialApprovals: 10229, roleCount: 2 });
    expect(r.companies[0].aliases).toEqual(["Amazon", "Amazon.com", "AMAZON.COM SERVICES LLC"]);
  });

  it("names and keys a joined employer the same way in either order", () => {
    const url = (locale: string) => `https://www.amazon.jobs/${locale}jobs/10628296/swe`;
    // What matchSponsor returns when nothing matched: a history, not null.
    const unmatched = hist("", 0, { matched: null, confidence: "none", continuingApprovals: 0 });
    const own = mk({ company: "Amazon", sponsorHistory: unmatched, url: url("en/") });
    const listed = mk({ company: "Amazon.com", via: "Indeed", sponsorHistory: hist("AMAZON.COM SERVICES LLC", 0), url: url("") });
    for (const pool of [[own, listed], [listed, own]]) {
      const [entry, ...rest] = selectWeeklyCompanies(pool.map((c) => ({ ...c, capExempt: c === own })), opts).companies;
      expect(rest).toEqual([]);
      expect(entry).toMatchObject({ name: "Amazon", key: "amazon com services", capExempt: true, roleCount: 1 });
      expect(entry.history?.matched).toBe("AMAZON.COM SERVICES LLC");
      expect(entry.aliases).toEqual(["Amazon", "Amazon.com", "AMAZON.COM SERVICES LLC"]);
    }
  });

  it("joins a chain of names, whatever order the links appear in", () => {
    const at = (company: string, id: number) =>
      mk({ company, sponsorHistory: hist(company.toUpperCase(), 3), title: `Software Engineer ${id}`, url: `https://x.com/jobs/${id}` });
    const pool = [at("Alpha", 1000001), at("Gamma", 1000002), at("Beta", 1000001), at("Beta", 1000002), at("Delta", 1000003)];
    for (const order of [pool, [...pool].reverse()]) {
      const r = selectWeeklyCompanies(order, opts);
      expect(r.companies.map((c) => c.roleCount).sort()).toEqual([1, 2]);
    }
  });

  it("joins two spellings that differ only in spacing", () => {
    const pool = [
      mk({ company: "FakebankChase", via: "Indeed", sponsorHistory: null, url: "https://fb.example.com/154593861" }),
      mk({ company: "Fakebank Chase", sponsorHistory: hist("FAKEBANK CHASE & CO", 900), url: "https://jobs.example.com/210819046" }),
    ];
    const r = selectWeeklyCompanies(pool, opts);
    expect(r.counts).toEqual({ pool: 2, roles: 1, unviable: 0 });
    expect(r.companies[0].initialApprovals).toBe(900);
  });

  it("shows the top roles SWE before data-eng, then freshest", () => {
    const pool = [
      mk({ key: "de-fresh", llm: verdict({ roleFamily: "data-engineer" }), postedDaysAtCapture: 0 }),
      mk({ key: "swe-old", postedDaysAtCapture: 6 }),
      mk({ key: "swe-new", postedDaysAtCapture: 1 }),
      mk({ key: "swe-unknown", postedDaysAtCapture: null }),
    ];
    const top = selectWeeklyCompanies(pool, opts).companies[0].topRoles.map((r) => r.candidate.key);
    expect(top).toHaveLength(ROLES_PER_COMPANY);
    expect(top).toEqual(["swe-new", "swe-old", "swe-unknown"]);
  });

  it("returns an empty report for an empty pool", () => {
    expect(selectWeeklyCompanies([], opts)).toEqual({
      companies: [],
      counts: { pool: 0, roles: 0, unviable: 0 },
    });
  });
});
