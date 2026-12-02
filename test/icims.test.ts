import { describe, it, expect } from "vitest";
import { normalizeIcims, parseJobPostingJsonLd, titleFromSlug } from "../src/adapters/icims";
import { type CompanySource } from "../src/types";

const nyu: CompanySource = {
  name: "New York University",
  ats: "icims",
  icimsHost: "uscareers-nyu.icims.com",
  locationHint: "New York, NY",
  capExempt: true,
};

// Shape copied from the live uscareers-nyu.icims.com/sitemap.xml (one line in
// the real file; split here for readability).
const sitemap = `<?xml version='1.0' encoding='utf-8'?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>https://uscareers-nyu.icims.com/jobs/intro</loc></url>
<url><loc>https://uscareers-nyu.icims.com/jobs/17416/assistant-director%2c-financial-aid-services/job</loc><lastmod>2026-12-02T13:59:49-05:00</lastmod></url>
<url><loc>https://uscareers-nyu.icims.com/jobs/16077/administrative-aide-ii/job</loc><lastmod>2026-12-02T12:29:34-05:00</lastmod></url>
<url><loc>https://uscareers-nyu.icims.com/jobs/185699/np---adult-or-gerontology-acute-care-fellowship/job</loc><lastmod>2026-11-20T16:00:01-05:00</lastmod></url>
</urlset>`;

// Trimmed from a real iCIMS job page (?in_iframe=1).
const jobPage = `<html><head>
<script type="application/ld+json">{"@context":"http://schema.org","@type":"WebSite","name":"x"}</script>
<script type="application/ld+json">{"hiringOrganization":{"@type":"Organization","name":"New York University"},
"jobLocation":[{"address":{"addressCountry":"US","streetAddress":"UNAVAILABLE","@type":"PostalAddress","postalCode":"UNAVAILABLE","addressLocality":"New York","addressRegion":"NY"},"@type":"Place"}],
"@type":"JobPosting","description":"<h2>Position Summary</h2>\\n<p>Build &amp; maintain data pipelines.</p>","datePosted":"2026-12-02T05:00:00.000Z","title":"Data Engineer"}</script>
</head><body></body></html>`;

describe("titleFromSlug", () => {
  it("decodes escapes, spaced dashes and grade numerals", () => {
    expect(titleFromSlug("assistant-director%2c-financial-aid-services")).toBe("Assistant Director, Financial Aid Services");
    expect(titleFromSlug("administrative-aide-ii")).toBe("Administrative Aide II");
    expect(titleFromSlug("np---adult-or-gerontology-acute-care-fellowship")).toBe("Np - Adult Or Gerontology Acute Care Fellowship");
    expect(titleFromSlug("sr.-business-intelligence-analyst")).toBe("Sr. Business Intelligence Analyst");
  });

  it("survives a malformed escape instead of throwing", () => {
    expect(titleFromSlug("data-%zz-analyst")).toBe("Data %zz Analyst");
  });
});

describe("normalizeIcims", () => {
  it("maps every req in the sitemap and skips the intro page", () => {
    const out = normalizeIcims(nyu, sitemap);
    expect(out).toHaveLength(3);
    expect(out[0]).toEqual({
      id: "17416",
      company: "New York University",
      title: "Assistant Director, Financial Aid Services",
      location: "",
      url: "https://uscareers-nyu.icims.com/jobs/17416/assistant-director%2c-financial-aid-services/job",
      postedOn: "2026-12-02",
      icimsDetail: "https://uscareers-nyu.icims.com/jobs/17416/assistant-director%2c-financial-aid-services/job?in_iframe=1",
    });
  });

  it("returns nothing for a sitemap with no reqs", () => {
    expect(normalizeIcims(nyu, "<urlset></urlset>")).toEqual([]);
  });
});

describe("parseJobPostingJsonLd", () => {
  it("reads the JobPosting block's JD and city, ignoring other JSON-LD", () => {
    expect(parseJobPostingJsonLd(jobPage)).toEqual({
      description: "Position Summary Build & maintain data pipelines.",
      locations: ["New York, NY"],
    });
  });

  it("returns null when the page has no JobPosting", () => {
    expect(parseJobPostingJsonLd("<html><script type=\"application/ld+json\">{bad json</script></html>")).toBeNull();
  });
});
