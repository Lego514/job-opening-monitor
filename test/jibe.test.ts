import { describe, it, expect } from "vitest";
import { normalizeJibe, type JibeResponse } from "../src/adapters/jibe";
import { type CompanySource } from "../src/types";

const rockefeller: CompanySource = {
  name: "Rockefeller University",
  ats: "jibe",
  jibeHost: "careers.rockefeller.edu",
  capExempt: true,
};

// Shape copied from the live careers.rockefeller.edu/api/jobs?page=1&limit=100.
const page: JibeResponse = {
  totalCount: 3,
  jobs: [
    {
      data: {
        slug: "2789",
        req_id: "2789",
        language: "en-us",
        title: "Research Assistant | Laboratory of Neurophysiology and Behavior ",
        description: "Organization Overview<br><br>The lab&nbsp;studies flies.",
        qualifications: "<p><strong>REQUIRED:</strong> BS in biology</p>",
        responsibilities: "<ul><li>Run assays</li></ul>",
        full_location: "New York, New York",
        city: "New York",
        state: "New York",
        country: "United States",
        posted_date: "2026-12-02T14:19:00+0000",
      },
    },
    {
      data: {
        slug: "6587",
        req_id: "6587",
        title: "Clinical Scientist",
        city: "Geneva",
        country: "Switzerland",
        posted_date: "2026-10-21T14:50:00+0000",
      },
    },
    { data: { slug: "9", title: "" } }, // malformed row — dropped
  ],
};

describe("normalizeJibe", () => {
  it("maps a row, joining the JD parts as plain text", () => {
    const out = normalizeJibe(rockefeller, page);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual({
      id: "2789",
      company: "Rockefeller University",
      title: "Research Assistant | Laboratory of Neurophysiology and Behavior",
      location: "New York, New York",
      url: "https://careers.rockefeller.edu/jobs/2789?lang=en-us",
      postedOn: "2026-12-02",
      description: "Organization Overview The lab studies flies.\n\nRun assays\n\nREQUIRED: BS in biology",
    });
  });

  it("appends a non-US country so the blocklist can see it", () => {
    const out = normalizeJibe(rockefeller, page);
    expect(out[1].location).toBe("Geneva, Switzerland");
    expect(out[1].description).toBeUndefined();
  });

  it("tolerates an empty response", () => {
    expect(normalizeJibe(rockefeller, {})).toEqual([]);
  });
});
