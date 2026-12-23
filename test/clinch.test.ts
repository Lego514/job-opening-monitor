import { describe, it, expect } from "vitest";
import { normalizeClinch, parseClinchSlug } from "../src/adapters/clinch";
import { withLocationHint } from "../src/adapters/location-hint";
import { COMPANIES, LOCAL_FILTERS } from "../src/config";
import { matches } from "../src/match";
import { isDelaware } from "../src/rank";
import { type CompanySource, type Posting } from "../src/types";

const columbia: CompanySource = {
  name: "Columbia University",
  ats: "clinch",
  clinchHost: "opportunities.columbia.edu",
  capExempt: true,
};

// Shape copied from the live opportunities.columbia.edu/sitemap.xml.
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://opportunities.columbia.edu/home</loc>
    <lastmod>2024-05-28</lastmod>
  </url>
  <url>
    <loc>https://opportunities.columbia.edu/jobs/search</loc>
  </url>
  <url>
    <loc>https://opportunities.columbia.edu/jobs/research-staff-assistant-manhattanville-new-york-united-states-ca7b401b-62c5-4de6-b8b0-f82d3be32cd0</loc>
    <lastmod>2026-12-02</lastmod>
  </url>
  <url>
    <loc>https://opportunities.columbia.edu/jobs/data-analyst-new-york-united-states</loc>
    <lastmod>2026-11-30</lastmod>
  </url>
</urlset>`;

describe("parseClinchSlug", () => {
  it("peels the uuid, country and state off the title", () => {
    expect(
      parseClinchSlug("research-staff-assistant-manhattanville-new-york-united-states-ca7b401b-62c5-4de6-b8b0-f82d3be32cd0"),
    ).toEqual({
      id: "ca7b401b-62c5-4de6-b8b0-f82d3be32cd0",
      title: "Research Staff Assistant Manhattanville",
      location: "New York, United States",
    });
  });

  it("matches the longest state name and uses the slug as id when there is no uuid", () => {
    expect(parseClinchSlug("software-engineer-charleston-west-virginia-united-states")).toEqual({
      id: "software-engineer-charleston-west-virginia-united-states",
      title: "Software Engineer Charleston",
      location: "West Virginia, United States",
    });
  });

  it("keeps a foreign country visible for the blocklist", () => {
    expect(parseClinchSlug("consumer-communications-manager-europe-united-kingdom").location).toBe("United Kingdom");
  });
});

describe("normalizeClinch", () => {
  it("maps job URLs only, with the sitemap date as postedOn", () => {
    const out = normalizeClinch(columbia, sitemap);
    expect(out).toHaveLength(2);
    expect(out[1]).toEqual({
      id: "data-analyst-new-york-united-states",
      company: "Columbia University",
      title: "Data Analyst",
      location: "New York, United States",
      url: "https://opportunities.columbia.edu/jobs/data-analyst-new-york-united-states",
      postedOn: "2026-11-30",
    });
  });
});

// Slugs copied from the live sitemaps on 2026-12-22, read through the real
// config entries: both schools left PageUp for Clinch in 2026-10..12.
describe("schools that moved from PageUp to Clinch", () => {
  const read = (name: string, slug: string): Posting => {
    const source = COMPANIES.find((c) => c.name === name)!;
    const xml = `<url><loc>https://${source.clinchHost}/jobs/${slug}</loc><lastmod>2026-12-22</lastmod></url>`;
    const [posting] = normalizeClinch(source, xml);
    return { ...posting, location: withLocationHint(posting.location, source.locationHint) };
  };

  it("matches a Drexel analyst role, in the Philadelphia ring", () => {
    const p = read("Drexel University", "it-security-analyst-university-city-philadelphia-pa-pennsylvania-united-states");
    expect(p.url).toMatch(/^https:\/\/careers\.drexel\.edu\/jobs\//);
    expect(isDelaware(p.location)).toBe(true);
    expect(matches(p, LOCAL_FILTERS)).toBe(true);
  });

  it("places a Drexel role whose slug names a second campus after the state", () => {
    const p = read(
      "Drexel University",
      "group-exercise-instructor-salus-campus-elkins-park-pennsylvania-united-states-university-city-philadelphia-pa",
    );
    expect(p.location).toBe("Philadelphia, PA");
  });

  it("places a Rowan role whose slug was cut off before the state", () => {
    const p = read(
      "Rowan University",
      "overnight-veterinary-assistants-and-veterinary-technicians-emergency-and-critical-care-shreiber-school-of-veterinary-medicine-of-rowan-university-glassbor-10046646-c939-4d68-988d-9dee6a45ba0a",
    );
    expect(p.url).toMatch(/^https:\/\/jobs\.rowan\.edu\/jobs\//);
    expect(p.location).toBe("Glassboro, NJ");
  });
});
