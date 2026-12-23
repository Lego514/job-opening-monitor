import { describe, it, expect } from "vitest";
import {
  selectAlertable,
  llmRejects,
  roleTier,
  familyFromTitle,
  locationTier,
  titleLooksSenior,
  outOfReach,
} from "../src/select";
import { type LlmVerdict, type Posting } from "../src/types";

const mk = (id: string, sponsorship: "no" | "unknown", postedOn: string): Posting => ({
  id,
  company: "C",
  title: id,
  location: "Remote",
  url: "u",
  postedOn,
  sponsorship,
});

const sample: Posting[] = [
  mk("flagged-fresh", "no", "Posted Today"),
  mk("ok-old", "unknown", "Posted 20 Days Ago"),
  mk("ok-fresh", "unknown", "Posted Today"),
  mk("flagged-old", "no", "Posted 40+ Days Ago"),
];

describe("selectAlertable", () => {
  it("puts sponsorable roles first, then freshest first", () => {
    const out = selectAlertable(sample, { skipNoSponsorship: false });
    expect(out.map((p) => p.id)).toEqual(["ok-fresh", "ok-old", "flagged-fresh", "flagged-old"]);
  });
  it("drops flagged roles when skipNoSponsorship is set", () => {
    const out = selectAlertable(sample, { skipNoSponsorship: true });
    expect(out.every((p) => p.sponsorship !== "no")).toBe(true);
    expect(out).toHaveLength(2);
  });
  it("applies a max age limit (unknown age passes)", () => {
    const withUnknown = [...sample, mk("ok-unknown-age", "unknown", "whenever")];
    const out = selectAlertable(withUnknown, { skipNoSponsorship: false, maxAgeDays: 7 });
    const ids = out.map((p) => p.id);
    expect(ids).toContain("ok-fresh"); // 0 days
    expect(ids).toContain("ok-unknown-age"); // unparseable -> passes
    expect(ids).not.toContain("ok-old"); // 20 days > 7
    expect(ids).not.toContain("flagged-old"); // 40 days > 7
  });
  it("ranks a viable employer first, then location, then wage, above a fresher role", () => {
    const de = { ...mk("de-old", "unknown", "Posted 20 Days Ago"), location: "Wilmington, DE" };
    const capExempt = { ...mk("cap-old", "unknown", "Posted 20 Days Ago"), location: "Remote", capExempt: true };
    const highWage = { ...mk("wage-old", "unknown", "Posted 20 Days Ago"), location: "Remote", salary: "$180,000" };
    const remoteFresh = mk("remote-fresh", "unknown", "Posted Today");
    const flagged = { ...mk("flagged-de", "no", "Posted Today"), location: "Newark, DE" };
    const out = selectAlertable([remoteFresh, highWage, capExempt, de, flagged], { skipNoSponsorship: false });
    // cap-exempt is the only viable employer; among the rest DE/Philly beats
    // "elsewhere", and the higher wage beats the fresher posting.
    expect(out.map((p) => p.id)).toEqual(["cap-old", "de-old", "wage-old", "remote-fresh", "flagged-de"]);
  });
});

describe("selectAlertable — location tiers", () => {
  const at = (id: string, location: string, capExempt = false): Posting => ({
    id,
    company: "C",
    title: id,
    location,
    url: "u",
    postedOn: "Posted Today",
    sponsorship: "unknown",
    capExempt,
  });

  it("puts a viable employer first, then NYC > DE/Philly > elsewhere", () => {
    const out = selectAlertable(
      [
        at("elsewhere", "Austin, TX"),
        at("nyc", "New York, NY"),
        at("capexempt", "Boston, MA", true),
        at("delaware", "Wilmington, DE"),
      ],
      { skipNoSponsorship: false },
    );
    expect(out.map((p) => p.id)).toEqual(["capexempt", "nyc", "delaware", "elsewhere"]);
  });

  // The weekly plan says: no new-grad sponsorship record → don't apply. So an
  // unproven NYC employer is worth less than a cap-exempt one in Delaware.
  it("puts a cap-exempt role above an unproven NYC one", () => {
    const out = selectAlertable(
      [at("nyc", "Brooklyn, NY"), at("capexempt", "Newark, DE", true)],
      { skipNoSponsorship: false },
    );
    expect(out[0].id).toBe("capexempt");
  });
});

describe("selectAlertable — LLM verdicts", () => {
  const verdict = (over: Partial<LlmVerdict> = {}): LlmVerdict => ({
    newGradFit: "yes",
    seniority: "new-grad",
    roleFamily: "data-analyst",
    sponsorship: "silent",
    remoteUS: false,
    summary: "",
    ...over,
  });
  const withLlm = (id: string, over: Partial<LlmVerdict> = {}): Posting => ({
    id,
    company: "C",
    title: id,
    location: "Remote",
    url: "u",
    postedOn: "Posted Today",
    sponsorship: "unknown",
    llm: verdict(over),
  });

  it("keeps a role with no verdict — the LLM never silently swallows one it didn't see", () => {
    const unseen: Posting = { id: "unseen", company: "C", title: "t", location: "Remote", url: "u", postedOn: "" };
    expect(llmRejects(unseen)).toBe(false);
    expect(selectAlertable([unseen], { skipNoSponsorship: false })).toHaveLength(1);
  });

  it("rejects newGradFit:no and anything mid or above", () => {
    expect(llmRejects(withLlm("x", { newGradFit: "no" }))).toBe(true);
    expect(llmRejects(withLlm("x", { seniority: "mid" }))).toBe(true);
    expect(llmRejects(withLlm("x", { seniority: "senior" }))).toBe(true);
    expect(llmRejects(withLlm("x", { seniority: "exec" }))).toBe(true);
    expect(llmRejects(withLlm("x", { newGradFit: "maybe" }))).toBe(false);
    expect(llmRejects(withLlm("x", { seniority: "entry" }))).toBe(false);
    expect(llmRejects(withLlm("x", { seniority: "intern" }))).toBe(false);
  });

  it("drops rejected roles from the alert set by default", () => {
    const out = selectAlertable(
      [withLlm("fit"), withLlm("too-senior", { seniority: "senior" }), withLlm("no-fit", { newGradFit: "no" })],
      { skipNoSponsorship: false },
    );
    expect(out.map((p) => p.id)).toEqual(["fit"]);
  });

  it("sorts rejects to the bottom, alongside no-sponsorship, when kept", () => {
    const de = { ...withLlm("de-reject", { newGradFit: "no" }), location: "Wilmington, DE" };
    const out = selectAlertable([de, withLlm("remote-fit")], {
      skipNoSponsorship: false,
      skipLlmReject: false,
    });
    // DE-local would normally win; a dead end never leads.
    expect(out.map((p) => p.id)).toEqual(["remote-fit", "de-reject"]);
  });
});

describe("selectAlertable — H-1B filing history", () => {
  const hist = (n: number): Posting["sponsorHistory"] => ({
    matched: "SOME EMPLOYER INC",
    initialApprovals: n,
    continuingApprovals: 0,
    lastFy: 2023,
    fyRange: [2021, 2023],
    confidence: "exact",
    states: ["DE"],
    nearMiss: false,
  });
  const role = (id: string, extra: Partial<Posting> = {}): Posting => ({
    id,
    company: id,
    title: id,
    location: "Austin, TX",
    url: "u",
    postedOn: "Posted Today",
    sponsorship: "unknown",
    ...extra,
  });

  it("prefers an employer with H-1B approvals on file over one with none", () => {
    const out = selectAlertable(
      [role("unknown-employer"), role("proven", { sponsorHistory: hist(120) })],
      { skipNoSponsorship: false },
    );
    expect(out.map((p) => p.id)).toEqual(["proven", "unknown-employer"]);
  });

  it("does not penalize a cap-exempt employer for having no filings", () => {
    // Cap-exempt petitions skip the lottery, so a thin cap-subject history is
    // irrelevant — it must not fall behind a proven cap-subject employer.
    const out = selectAlertable(
      [role("proven", { sponsorHistory: hist(500) }), role("capexempt", { capExempt: true })],
      { skipNoSponsorship: false },
    );
    expect(out.map((p) => p.id)).toEqual(["capexempt", "proven"]);
  });

  it("ranks a proven sponsor above location and wage", () => {
    const out = selectAlertable(
      [
        role("rich-unproven", { salary: "$200,000" }),
        role("proven-poor", { salary: "$90,000", sponsorHistory: hist(9) }),
        role("de-unproven", { location: "Wilmington, DE" }),
      ],
      { skipNoSponsorship: false },
    );
    expect(out.map((p) => p.id)).toEqual(["proven-poor", "de-unproven", "rich-unproven"]);
  });

  it("treats a zero-approval 'none' match as unproven", () => {
    const none: Posting["sponsorHistory"] = {
      matched: null,
      initialApprovals: 0,
      continuingApprovals: 0,
      lastFy: null,
      fyRange: [2021, 2023],
      confidence: "none",
      states: [],
      nearMiss: false,
    };
    const out = selectAlertable(
      [role("no-match", { sponsorHistory: none }), role("proven", { sponsorHistory: hist(1) })],
      { skipNoSponsorship: false },
    );
    expect(out.map((p) => p.id)).toEqual(["proven", "no-match"]);
  });
});

describe("selectAlertable — NYC first, SWE first (strategy of 2026-10-28 / 11-23)", () => {
  const hist: Posting["sponsorHistory"] = {
    matched: "SOME EMPLOYER INC",
    initialApprovals: 40,
    continuingApprovals: 0,
    lastFy: 2023,
    fyRange: [2021, 2023],
    confidence: "exact",
    states: ["NY"],
    nearMiss: false,
  };
  const job = (id: string, extra: Partial<Posting> = {}): Posting => ({
    id,
    company: id,
    title: id,
    location: "New York, NY",
    url: "u",
    postedOn: "Posted Today",
    sponsorship: "unknown",
    sponsorHistory: hist,
    ...extra,
  });

  it("among viable employers, NYC beats Delaware even when Delaware is cap-exempt", () => {
    const out = selectAlertable(
      [job("de-capexempt", { location: "Newark, DE", capExempt: true }), job("nyc-proven")],
      { skipNoSponsorship: false },
    );
    expect(out.map((p) => p.id)).toEqual(["nyc-proven", "de-capexempt"]);
  });

  it("in the same city, cap-exempt beats a proven cap-subject sponsor", () => {
    const out = selectAlertable([job("nyc-proven"), job("nyc-capexempt", { capExempt: true })], {
      skipNoSponsorship: false,
    });
    expect(out.map((p) => p.id)).toEqual(["nyc-capexempt", "nyc-proven"]);
  });

  it("then SWE > data engineering > data analyst, ahead of wage", () => {
    const v = (roleFamily: string) =>
      ({
        newGradFit: "yes",
        seniority: "new-grad",
        roleFamily,
        sponsorship: "silent",
        remoteUS: false,
        summary: "",
      }) as LlmVerdict;
    const out = selectAlertable(
      [
        job("da", { llm: v("data-analyst"), salary: "$150,000" }),
        job("de", { llm: v("data-engineer") }),
        job("swe", { llm: v("swe") }),
      ],
      { skipNoSponsorship: false },
    );
    expect(out.map((p) => p.id)).toEqual(["swe", "de", "da"]);
  });

  it("falls back to the title when a posting has no verdict", () => {
    const out = selectAlertable(
      [job("Data Analyst I"), job("Software Engineer, New Grad")],
      { skipNoSponsorship: false },
    );
    expect(out.map((p) => p.id)).toEqual(["Software Engineer, New Grad", "Data Analyst I"]);
  });
});

describe("locationTier / roleTier / familyFromTitle", () => {
  const p = (over: Partial<Posting>): Posting => ({
    id: "x", company: "c", title: "t", location: "", url: "u", postedOn: "", ...over,
  });

  it("orders NYC, DE/Philly, remote, elsewhere", () => {
    expect(locationTier(p({ location: "Jersey City, NJ" }))).toBe(0);
    expect(locationTier(p({ location: "Philadelphia, PA" }))).toBe(1);
    expect(locationTier(p({ location: "Anywhere", remote: true }))).toBe(2);
    expect(locationTier(p({ location: "Austin, TX" }))).toBe(3);
    expect(locationTier(p({ location: "Owego, NY" }))).toBe(3);
  });

  it("reads the role family from common titles", () => {
    expect(familyFromTitle("Software Engineer I")).toBe("swe");
    expect(familyFromTitle("Backend Developer")).toBe("swe");
    expect(familyFromTitle("Full-Stack Engineer")).toBe("swe");
    expect(familyFromTitle("Data Engineer, New Grad")).toBe("data-engineer");
    expect(familyFromTitle("Analytics Engineer")).toBe("data-engineer");
    expect(familyFromTitle("Machine Learning Engineer")).toBe("ml");
    expect(familyFromTitle("Data Analyst")).toBe("data-analyst");
    expect(familyFromTitle("Credit Risk Analyst")).toBe("analyst-other");
    expect(familyFromTitle("Patient Services Associate II")).toBe("other");
  });

  it("prefers the LLM's family over the title when both exist", () => {
    const verdict = {
      newGradFit: "yes", seniority: "entry", roleFamily: "data-analyst",
      sponsorship: "silent", remoteUS: false, summary: "",
    } as LlmVerdict;
    expect(roleTier(p({ title: "Software Engineer", llm: verdict }))).toBe(3);
    expect(roleTier(p({ title: "Software Engineer" }))).toBe(0);
  });
});

describe("titleLooksSenior / outOfReach — the guard for postings with no verdict", () => {
  const unscreened = (title: string): Posting => ({
    id: title, company: "c", title, location: "New York, NY", url: "u", postedOn: "Posted Today",
  });

  it("flags senior titles", () => {
    for (const t of [
      "Staff+ Software Engineer, Developer Acceleration",
      "Engineering Manager, Enterprise",
      "Senior Data Engineer",
      "Sr. Software Engineer",
      "Principal Engineer",
      "Tech Lead, Payments",
      "Director of Analytics",
      "Solutions Architect",
    ]) expect(titleLooksSenior(t)).toBe(true);
  });

  it("leaves entry titles alone, including Capital One's entry-tier Senior Associate", () => {
    for (const t of [
      "Software Engineer, New Grad",
      "Data Analyst I",
      "Associate Software Engineer",
      "Senior Associate, Data Science",
      "Leadership Development Program",
    ]) expect(titleLooksSenior(t)).toBe(false);
  });

  // "Fellow" is two different things. Titles seen by 2026-12-16 (monitor_seen_jobs):
  // a company RANK above principal when the title starts with it (AMD-style
  // "Fellow, Software Development Engineering"), and an early-career PROGRAM
  // when it follows the role ("Software Engineer Fellow"). Postdoctoral fellows
  // need a PhD and were dropped before this change, so they still are.
  it("flags a Fellow rank, a Technical Fellow and a postdoctoral fellow", () => {
    for (const t of [
      "Fellow, Software Development Engineering",
      "Fellow Firmware Engineering",
      "Fellow, Software Engineering- Infrastructure",
      "Technical Fellow, AI Platform",
      "Postdoctoral Fellow/Research Scientist",
      "Associate Scientist, Postdoctoral Fellow – AI/ML and Agentic AI for Drug Discovery",
      "Associate Scientist, Postdoctoral Research Fellow, AI-Guided Functional Immunology",
      // the rank behind a prefix — the bare "fellow" used to catch these
      "AMD - Fellow, Software Development Engineering",
      "[Remote] Fellow, Firmware Engineering",
      "Corporate Fellow, Silicon Design",
      // every spelling of a postdoctoral fellow, in either order
      "Post-Doctoral Fellow, Neuroscience",
      "Post Doctoral Research Fellow",
      "Research Fellow (Postdoc), Genomics",
    ]) expect(titleLooksSenior(t)).toBe(true);
  });

  // The match stage now drops postdocs, but candidates saved before that (and
  // anything that reaches the digest or weekly report another way) still have
  // to be caught here when there is no verdict.
  it("flags every postdoc, not only postdoctoral fellows", () => {
    for (const t of [
      "Postdoctoral Researcher",
      "Postdoctoral Research Associate - Engineering",
      "PostDoctoral Associate in Artificial Intelligence",
      "Post-doc Associate, Computational Biology",
      "Post Doctoral Research Scientist",
      "Postdocs in Machine Learning",
      "Post-doctorate Research Scientist",
      "Post\u2011doctoral Researcher", // non-breaking hyphen, as some ATSs send it
      "Post\u2013doc Associate", // en dash
      "Senior Associate, Postdoctoral Research", // the Senior Associate exemption must not win
    ]) expect(titleLooksSenior(t)).toBe(true);
  });

  it("does not mistake other post- and doc- words for a postdoc", () => {
    for (const t of ["Post-Sales Engineer", "Documentation Analyst", "Doctoral Intern, Data Science"])
      expect(titleLooksSenior(t)).toBe(false);
  });

  it("keeps fellowship programs for early-career people", () => {
    for (const t of [
      "Software Engineer Fellow",
      "Data Scientist Fellow",
      "Graduate Fellow - AI & Knowledge Management",
      "Associate Research Fellow",
      "Rainmaker Fellow, Machine Learning",
      "Machine Learning Fellow - Human Frontier Collective (US)",
      "NextStay Fellow, Tech Ops & Programs",
      "Fellowship Program Engineer", // \b keeps "fellowship" out
    ]) expect(titleLooksSenior(t)).toBe(false);
  });

  it("alerts on an unscreened fellowship program but not on a Fellow rank", () => {
    const out = selectAlertable(
      [unscreened("Fellow, Software Development Engineering"), unscreened("Software Engineer Fellow")],
      { skipNoSponsorship: false },
    );
    expect(out.map((p) => p.id)).toEqual(["Software Engineer Fellow"]);
  });

  it("drops an unscreened senior role from the alerts", () => {
    const out = selectAlertable(
      [unscreened("Engineering Manager, Enterprise"), unscreened("Software Engineer, New Grad")],
      { skipNoSponsorship: false },
    );
    expect(out.map((p) => p.id)).toEqual(["Software Engineer, New Grad"]);
  });

  it("lets a verdict overrule the title", () => {
    const entry = {
      ...unscreened("Senior Analyst"),
      llm: {
        newGradFit: "yes", seniority: "entry", roleFamily: "analyst-other",
        sponsorship: "silent", remoteUS: false, summary: "",
      } as LlmVerdict,
    };
    expect(outOfReach(entry)).toBe(false);
  });
});
