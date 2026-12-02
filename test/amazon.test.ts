import { describe, it, expect } from "vitest";
import { amazonDate, normalizeAmazon, type AmazonResponse } from "../src/adapters/amazon";
import { type CompanySource } from "../src/types";

const amazon: CompanySource = { name: "Amazon", ats: "amazon", amazonCity: "New York" };

// Shape copied from the live amazon.jobs/en/search.json response.
const page: AmazonResponse = {
  hits: 1288,
  jobs: [
    {
      id_icims: "10619198",
      title: "Software Development Engineer, Prime Video ",
      normalized_location: "Bellevue, Washington, USA",
      locations: [
        '{"normalizedLocation":"Bellevue, Washington, USA","city":"Bellevue"}',
        '{"normalizedLocation":"New York, New York, USA","city":"New York"}',
        "not json",
      ],
      posted_date: "December  2, 2026",
      job_path: "/en/jobs/10619198/software-development-engineer-prime-video",
      description: "Build &amp; run services.<br/>",
      basic_qualifications: "- 3+ years of non-internship professional software development experience",
      preferred_qualifications: "",
    },
    {
      id_icims: "10600001",
      title: "Data Engineer",
      normalized_location: "New York, New York, USA",
      posted_date: "November 9, 2026",
      job_path: "/en/jobs/10600001/data-engineer",
    },
    { title: "no id" },
  ],
};

describe("amazonDate", () => {
  it("parses the site's double-spaced date", () => {
    expect(amazonDate("December  2, 2026")).toBe("2026-12-02");
    expect(amazonDate("November 30, 2026")).toBe("2026-11-30");
  });
  it("returns empty for anything else", () => {
    expect(amazonDate("about 3 hours")).toBe("");
    expect(amazonDate(undefined)).toBe("");
  });
});

describe("normalizeAmazon", () => {
  it("lists every location of a multi-site req and joins the JD parts", () => {
    const out = normalizeAmazon(amazon, page);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual({
      id: "10619198",
      company: "Amazon",
      title: "Software Development Engineer, Prime Video",
      location: "Bellevue, Washington, USA · New York, New York, USA",
      url: "https://www.amazon.jobs/en/jobs/10619198/software-development-engineer-prime-video",
      postedOn: "2026-12-02",
      description: "Build & run services.\n\n- 3+ years of non-internship professional software development experience",
    });
  });

  it("falls back to normalized_location when the locations array is absent", () => {
    const out = normalizeAmazon(amazon, page);
    expect(out[1].location).toBe("New York, New York, USA");
    expect(out[1].description).toBeUndefined();
  });
});
