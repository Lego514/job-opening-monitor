import { describe, it, expect } from "vitest";
import { withLocationHint } from "../src/adapters/location-hint";
import { isNycMetro } from "../src/rank";
import { decodeEntities, parseSitemap } from "../src/adapters/html";

describe("withLocationHint", () => {
  it("adds the campus city to a building-only location", () => {
    expect(withLocationHint("NYP/Weill Cornell Medical Center", "New York, NY")).toBe(
      "NYP/Weill Cornell Medical Center (New York, NY)",
    );
    expect(withLocationHint("Tiernan Hall", "Newark, NJ")).toBe("Tiernan Hall (Newark, NJ)");
  });

  it("makes those roles visible to the NYC-metro ranking", () => {
    expect(isNycMetro("NYP/Weill Cornell Medical Center")).toBe(false);
    expect(isNycMetro(withLocationHint("NYP/Weill Cornell Medical Center", "New York, NY"))).toBe(true);
    expect(isNycMetro(withLocationHint("Tiernan Hall", "Newark, NJ"))).toBe(true);
  });

  it("fills an empty location with the hint", () => {
    expect(withLocationHint("", "Princeton, NJ")).toBe("Princeton, NJ");
  });

  it("leaves a location that already names a state alone", () => {
    expect(withLocationHint("West Palm Beach, FL", "New York, NY")).toBe("West Palm Beach, FL");
    expect(withLocationHint("Hackensack, New Jersey", "New Jersey")).toBe("Hackensack, New Jersey");
    expect(withLocationHint("Remote - Florida", "New York, NY")).toBe("Remote - Florida");
  });

  it("does nothing without a hint", () => {
    expect(withLocationHint("Tiernan Hall", undefined)).toBe("Tiernan Hall");
  });
});

describe("html helpers", () => {
  it("decodes named and numeric entities", () => {
    expect(decodeEntities("R&amp;D &#8211; caf&#xe9; &rsquo;24 &bogus;")).toBe("R&D – café '24 &bogus;");
  });

  it("parses sitemap entries with and without lastmod", () => {
    expect(
      parseSitemap("<urlset><url><loc>https://a/x?a=1&amp;b=2</loc><lastmod>2026-12-01</lastmod></url><url><loc>https://a/y</loc></url></urlset>"),
    ).toEqual([
      { loc: "https://a/x?a=1&b=2", lastmod: "2026-12-01" },
      { loc: "https://a/y", lastmod: "" },
    ]);
  });
});
