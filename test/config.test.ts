import { describe, it, expect } from "vitest";
import { COMPANIES } from "../src/config";
import { type Ats, type CompanySource } from "../src/types";

type Field = keyof CompanySource;

// Every per-ATS field on CompanySource is optional, so a source whose `ats`
// was changed without its board id (or with the old one left behind) still
// type-checks — and then fetches `/undefined` and fails as a 404 every run.
const REQUIRED: Record<Ats, Field[]> = {
  workday: ["tenant", "site"], // plus `wd` or `wdHost`, checked below
  greenhouse: ["ghToken"],
  lever: ["leverToken"],
  icims: ["icimsHost"],
  oracle: ["oracleHost", "oracleSite"],
  pageup: ["pageupUrl"],
  ashby: ["ashbyToken"],
  smartrecruiters: ["srCompany"],
  peopleadmin: ["paHost"],
  jibe: ["jibeHost"],
  clinch: ["clinchHost"],
  avature: ["avatureUrl"],
  janestreet: [],
  amazon: ["amazonCity"],
  githublist: ["listUrl"],
  jobspy: [],
  emailalerts: [],
};

// Optional fields that still belong to one ATS.
const OPTIONAL: Partial<Record<Ats, Field[]>> = {
  workday: ["wd", "wdHost"],
  peopleadmin: ["paLocation"],
  githublist: ["listFormat"], // unset reads as the Simplify JSON format
};

const owned = (ats: Ats): Field[] => [...REQUIRED[ats], ...(OPTIONAL[ats] ?? [])];
const ATS_FIELDS = [...new Set((Object.keys(REQUIRED) as Ats[]).flatMap(owned))];
const bySource = COMPANIES.map((c) => [c.name, c] as const);

describe("COMPANIES", () => {
  it.each(bySource)("%s carries the board id its adapter reads", (_name, c) => {
    const missing = REQUIRED[c.ats].filter((k) => !c[k]);
    expect(missing).toEqual([]);
  });

  it.each(bySource.filter(([, c]) => c.ats === "workday"))(
    "%s names its Workday host",
    (_name, c) => {
      expect(Boolean(c.wd || c.wdHost)).toBe(true);
    },
  );

  it.each(bySource)("%s carries no field of another ATS", (_name, c) => {
    const mine = new Set(owned(c.ats));
    const stray = ATS_FIELDS.filter((k) => !mine.has(k) && c[k] !== undefined);
    expect(stray).toEqual([]);
  });
});
