import { describe, it, expect } from "vitest";
import { type Candidate } from "../src/candidates";
import { type CompanyEntry, type WeeklyReport } from "../src/companies";
import { chunkMessage } from "../src/notify/telegram";
import { companyTags, weekKeyNY, weekLabel, weeklyMessage } from "../src/weekly";

const role = (title: string, url = "https://jobs.example.com/1?a=1&b=2"): Candidate => ({
  key: `X:${title}`,
  company: "Example Co",
  title,
  location: "New York, NY",
  url,
  postedOn: "",
  postedDaysAtCapture: 2,
  firstSeen: "2026-11-29T12:00:00Z",
  salary: null,
  remote: false,
  capExempt: false,
  via: null,
  sponsorship: "unknown",
  sponsorshipReason: null,
  llm: null,
  sponsorHistory: null,
});

const company = (over: Partial<CompanyEntry> = {}): CompanyEntry => ({
  key: "example co",
  name: "Example Co",
  aliases: ["Example Co"],
  capExempt: false,
  history: {
    matched: "EXAMPLE CO INC",
    initialApprovals: 1234,
    continuingApprovals: 50,
    lastFy: 2025,
    fyRange: [2023, 2025],
    confidence: "exact",
    states: ["NY"],
    nearMiss: false,
  },
  initialApprovals: 1234,
  roleCount: 4,
  topRoles: [{ candidate: role("Software Engineer <I>"), family: "swe", ageDays: 2 }],
  ...over,
});

const report = (companies: CompanyEntry[], unviable = 0): WeeklyReport => ({
  companies,
  counts: { pool: 40, roles: 12, unviable },
});

const settings = { windowDays: 7, maxCompanies: 25 };

describe("weekKeyNY", () => {
  it("maps every day of a New York week to its Monday", () => {
    expect(weekKeyNY(Date.parse("2026-11-30T15:00:00Z"))).toBe("2026-11-30"); // Mon
    expect(weekKeyNY(Date.parse("2026-12-02T15:00:00Z"))).toBe("2026-11-30"); // Wed
    expect(weekKeyNY(Date.parse("2026-12-06T23:00:00Z"))).toBe("2026-11-30"); // Sun 18:00 ET
  });

  it("uses the New York date, not UTC, at the week boundary", () => {
    // 02:00 UTC Monday is still Sunday evening in New York.
    expect(weekKeyNY(Date.parse("2026-12-07T02:00:00Z"))).toBe("2026-11-30");
    expect(weekKeyNY(Date.parse("2026-12-07T05:30:00Z"))).toBe("2026-12-07");
  });

  it("is unaffected by a DST change inside the week", () => {
    // US DST ended Sun 2026-11-01; that Sunday still belongs to the week of Oct 26.
    expect(weekKeyNY(Date.parse("2026-11-01T16:00:00Z"))).toBe("2026-10-26");
    expect(weekKeyNY(Date.parse("2026-11-02T16:00:00Z"))).toBe("2026-11-02");
  });

  it("labels a week key for humans", () => {
    expect(weekLabel("2026-11-30")).toBe("Nov 30");
  });
});

describe("weeklyMessage", () => {
  it("lists each employer with its sponsor evidence and linked roles", () => {
    const msg = weeklyMessage(report([company()]), "2026-11-30", settings);
    expect(msg).toContain("week of Nov 30");
    expect(msg).toContain("<b>1. Example Co</b>");
    expect(msg).toContain("1,234 initial approvals FY23–25");
    expect(msg).toContain("4 matching roles");
    // HTML-escaped title and attribute-escaped URL.
    expect(msg).toContain('<a href="https://jobs.example.com/1?a=1&amp;b=2">Software Engineer &lt;I&gt;</a>');
  });

  it("marks cap-exempt employers and hedges a fuzzy USCIS match", () => {
    const exempt = company({ capExempt: true, history: null, initialApprovals: 0, roleCount: 1 });
    expect(companyTags(exempt)).toEqual(["✅ cap-exempt — no lottery", "1 matching role"]);
    const fuzzy = company({ history: { ...company().history!, confidence: "fuzzy" } });
    expect(companyTags(fuzzy).join(" ")).toContain("(~EXAMPLE CO INC)");
  });

  it("reports unviable employers as one line, not a list", () => {
    const msg = weeklyMessage(report([company()], 9), "2026-11-30", settings);
    expect(msg).toContain("9 more NYC employers are hiring but have no H-1B record — skipped.");
    expect(weeklyMessage(report([company()], 1), "2026-11-30", settings)).toContain("1 more NYC employer is hiring but has no H-1B record");
  });

  it("says so plainly on an empty week", () => {
    const msg = weeklyMessage(report([], 3), "2026-11-30", settings);
    expect(msg).toContain("No sponsor-viable NYC employer is hiring a matching role this week.");
    expect(msg).toContain("3 more NYC employers");
  });

  it("caps the list and says how many were left out", () => {
    const many = Array.from({ length: 5 }, (_, i) => company({ key: `k${i}`, name: `Example ${i}` }));
    const msg = weeklyMessage(report(many), "2026-11-30", { windowDays: 7, maxCompanies: 2 });
    expect(msg).toContain("<b>2. Example 1</b>");
    expect(msg).not.toContain("Example 2</b>");
    expect(msg).toContain("…and 3 more viable employers");
  });

  it("splits a long report between employers, never inside one", () => {
    const many = Array.from({ length: 60 }, (_, i) =>
      company({ key: `k${i}`, name: `Example ${i}`, topRoles: [1, 2, 3].map((j) => ({ candidate: role(`Software Engineer ${j}`), family: "swe" as const, ageDays: j })) }),
    );
    const parts = chunkMessage(weeklyMessage(report(many), "2026-11-30", { windowDays: 7, maxCompanies: 60 }));
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) {
      expect(p.length).toBeLessThanOrEqual(4000);
      expect((p.match(/<a /g) ?? []).length).toBe((p.match(/<\/a>/g) ?? []).length);
    }
  });
});
