// Synthetic people only — see the note at the top of network-log.test.ts.
import { describe, it, expect } from "vitest";
import { type CompanyEntry, type WeeklyReport } from "../src/companies";
import { type Person } from "../src/network-log";
import { buildOverlay, companyResolver, overlayMarkdown, overlayTelegram } from "../src/network-overlay";
import { buildSponsorIndex, normalizeEmployer } from "../src/sponsors";

const company = (name: string, aliases: string[] = [], over: Partial<CompanyEntry> = {}): CompanyEntry => ({
  key: normalizeEmployer(aliases[aliases.length - 1] ?? name),
  name,
  aliases: [name, ...aliases],
  capExempt: false,
  history: null,
  initialApprovals: 10,
  roleCount: 1,
  topRoles: [],
  ...over,
});

const person = (name: string, employer: string | null, status: Person["status"] = "connected"): Person => ({
  name,
  profileUrl: `https://www.example.com/in/${name.toLowerCase().replace(/\s+/g, "-")}`,
  employer,
  status,
});

const FAKEBANK = company("Fakebank Chase", ["FAKEBANK CHASE & CO"]);
const WIDGETS = company("Acme Widgets Inc.");
const UNI = company("Example University", [], { capExempt: true, initialApprovals: 0 });
const report: WeeklyReport = {
  companies: [UNI, FAKEBANK, WIDGETS],
  counts: { pool: 30, roles: 9, unviable: 4 },
};

describe("companyResolver", () => {
  const resolve = companyResolver(report.companies);

  it("matches across legal suffixes and punctuation", () => {
    expect(resolve("Fakebank Chase & Co.")).toBe(FAKEBANK);
    expect(resolve("acme widgets")).toBe(WIDGETS);
  });

  it("accepts a shorter, prefix-anchored name (one direction only)", () => {
    expect(resolve("Fakebank")).toBe(FAKEBANK);
    expect(resolve("Fakebank Chase Ohio")).toBeNull(); // dropping a token changes the employer
    expect(resolve("Chase")).toBeNull(); // not anchored on the first token
  });

  it("returns null for an employer not on this week's list", () => {
    expect(resolve("Unrelated Holdings")).toBeNull();
  });

  it("falls back to the USCIS index for a spelling no posting used", () => {
    const full = buildSponsorIndex({
      source: "t",
      sourceUrl: "t",
      generatedAt: "t",
      fiscalYears: [2025],
      employers: [["FAKEBANK CHASE & CO", [[100, 50]], "NY"]],
    });
    const keyedOnUscis = company("FB Chase NA", [], { key: "fakebank chase" });
    const r = companyResolver([keyedOnUscis], full);
    expect(r("Fakebank Chase")).toBe(keyedOnUscis);
  });
});

describe("buildOverlay", () => {
  const people = [
    person("Alice Example", "Fakebank Chase", "pending"),
    person("Bob Placeholder", "Acme Widgets", "connected"),
    person("Carol Sample", "Fakebank Chase", "connected"),
    person("Dave Dummy", null, "connected"),
    person("Erin Fixture", "Acme Widgets", "not-invited"),
    person("Frank Faux", "Unrelated Holdings", "pending"),
  ];
  const o = buildOverlay(report, people);

  it("puts companies where Ray knows someone first, referral-ready ones on top", () => {
    expect(o.known.map((k) => k.company.name)).toEqual(["Fakebank Chase", "Acme Widgets Inc."]);
    expect(o.rest.map((c) => c.name)).toEqual(["Example University"]);
  });

  it("separates accepted connections from pending invitations", () => {
    const fb = o.known[0];
    expect(fb.connected.map((p) => p.name)).toEqual(["Carol Sample"]);
    expect(fb.pending.map((p) => p.name)).toEqual(["Alice Example"]);
  });

  it("ignores people who were never invited", () => {
    expect(o.known[1].connected.map((p) => p.name)).toEqual(["Bob Placeholder"]);
    expect(o.known[1].pending).toEqual([]);
  });

  it("counts in aggregate", () => {
    expect(o.counts).toEqual({ people: 6, withEmployer: 5, connected: 3, pending: 2, matchedPeople: 3 });
  });

  it("orders pending-only companies after referral-ready ones", () => {
    const o2 = buildOverlay(report, [person("Gina Mock", "Fakebank", "pending"), person("Hank Stub", "Acme Widgets")]);
    expect(o2.known.map((k) => k.company.name)).toEqual(["Acme Widgets Inc.", "Fakebank Chase"]);
  });
});

describe("rendering", () => {
  const o = buildOverlay(report, [person("Carol Sample", "Fakebank Chase"), person("Alice Example", "Fakebank", "pending")]);

  it("writes a markdown report: known companies, then the rest", () => {
    const md = overlayMarkdown(o, "2026-11-30", "2026-12-02");
    expect(md).toContain("# Network targets — 2026-12-02");
    expect(md).toContain("LOCAL ONLY");
    expect(md.indexOf("## Hiring + sponsor-viable + you know someone (1)")).toBeLessThan(md.indexOf("## The rest of this week's list (2)"));
    expect(md).toContain("✅ **Connected — ask for a referral now (1):** [Carol Sample](https://www.example.com/in/carol-sample)");
    expect(md).toContain("⏳ Invitation pending (1): [Alice Example]");
  });

  it("renders a Telegram message with escaped names and links", () => {
    const tg = overlayTelegram(buildOverlay(report, [person("Ivy <Test>", "Acme Widgets")]), "2026-11-30");
    expect(tg).toContain("Ivy &lt;Test&gt;");
    expect(tg).toContain("referral-ready");
  });

  it("says so when nobody matches", () => {
    const empty = buildOverlay(report, []);
    expect(overlayMarkdown(empty, "2026-11-30", "2026-12-02")).toContain("Nobody you know works at one of this week's companies.");
  });
});
