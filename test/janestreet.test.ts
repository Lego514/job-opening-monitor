import { describe, it, expect } from "vitest";
import { normalizeJaneStreet, type JaneStreetRole } from "../src/adapters/janestreet";
import { type CompanySource } from "../src/types";

const js: CompanySource = { name: "Jane Street", ats: "janestreet" };

// Shape copied from the live www.janestreet.com/jobs/main.json.
const feed: JaneStreetRole[] = [
  {
    id: "8631912002",
    position: "Software Engineer ",
    category: "Technology",
    availability: "Full-Time: New Grad",
    city: "NYC",
    overview: "<h3>About the Position</h3>\n<p>Write OCaml &amp; ship it.</p>",
    min_salary: "250,000",
    max_salary: "300,000",
  } as JaneStreetRole,
  { id: "8919585002", position: "AML Onboarding Analyst", city: "LDN", overview: "" },
  { id: "1", position: "Mystery Role", city: "ZRH" },
  { position: "No id" },
];

describe("normalizeJaneStreet", () => {
  it("maps a role, expanding the office code and appending pay to the JD", () => {
    const out = normalizeJaneStreet(js, feed);
    expect(out).toHaveLength(3);
    expect(out[0]).toEqual({
      id: "8631912002",
      company: "Jane Street",
      title: "Software Engineer",
      location: "New York, NY",
      url: "https://www.janestreet.com/join-jane-street/position/8631912002/",
      postedOn: "",
      description: "About the Position Write OCaml & ship it.\n\nCompensation: $250,000 - $300,000",
    });
  });

  it("keeps a foreign office visible and an unknown code as-is", () => {
    const out = normalizeJaneStreet(js, feed);
    expect(out[1].location).toBe("London, United Kingdom");
    expect(out[1].description).toBeUndefined();
    expect(out[2].location).toBe("ZRH");
  });

  it("tolerates a non-array response", () => {
    expect(normalizeJaneStreet(js, {} as unknown as JaneStreetRole[])).toEqual([]);
  });
});
