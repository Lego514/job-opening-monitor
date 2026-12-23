import { describe, it, expect } from "vitest";
import { COMPANIES } from "../src/config";
import { dollarValue, salaryFloor, isDelaware, isNycMetro, h1bWageHint } from "../src/rank";

describe("dollarValue / salaryFloor", () => {
  it("parses plain, comma'd, and K-suffixed amounts", () => {
    expect(dollarValue("$64,491")).toBe(64491);
    expect(dollarValue("$95K")).toBe(95000);
    expect(dollarValue("$95k–$120k")).toBe(95000); // floor of a range
    expect(dollarValue("$130,000-$160,000")).toBe(130000);
    expect(salaryFloor("$120K")).toBe(120000);
  });
  it("returns null when there's no amount", () => {
    expect(dollarValue("competitive")).toBeNull();
    expect(dollarValue(null)).toBeNull();
  });
});

describe("h1bWageHint uses the K-aware floor", () => {
  it("flags a $130K+ role as strong, $105–130K as decent", () => {
    expect(h1bWageHint("$180,000")).toMatch(/strong/);
    expect(h1bWageHint("$130K")).toMatch(/strong/);
    expect(h1bWageHint("$110K")).toMatch(/decent/);
    expect(h1bWageHint("$90,000")).toBeNull();
  });
});

describe("isDelaware", () => {
  it("matches DE commutable-ring cities", () => {
    expect(isDelaware("Wilmington, DE")).toBe(true);
    expect(isDelaware("Newark, DE")).toBe(true);
    expect(isDelaware("Philadelphia, PA")).toBe(true);
    expect(isDelaware("Delaware, United States")).toBe(true);
    expect(isDelaware("San Francisco, CA")).toBe(false);
    expect(isDelaware("")).toBe(false);
  });
  it("rejects same-named cities in other states (C1)", () => {
    expect(isDelaware("Newark, NJ")).toBe(false);
    expect(isDelaware("Newark, New Jersey")).toBe(false);
    expect(isDelaware("Wilmington, NC")).toBe(false);
    expect(isDelaware("Wilmington, Massachusetts")).toBe(false);
  });
  it("keeps a DE role even when a second location names another state", () => {
    expect(isDelaware("Wilmington, DE · Jersey City, NJ")).toBe(true);
  });
});

describe("isNycMetro", () => {
  it("matches the city and its boroughs", () => {
    for (const loc of ["New York, NY", "NYC", "Brooklyn, NY", "Manhattan", "Long Island City, NY"]) {
      expect(isNycMetro(loc)).toBe(true);
    }
  });

  it("matches the NJ/CT commuter ring", () => {
    for (const loc of ["Jersey City, NJ", "Hoboken, NJ", "Stamford, CT", "Newark, NJ"]) {
      expect(isNycMetro(loc)).toBe(true);
    }
  });

  // "New York" is a state as well as a city; upstate is not a NYC commute.
  it("rejects upstate New York", () => {
    for (const loc of ["Buffalo, NY", "Rochester, NY", "Albany, NY"]) {
      expect(isNycMetro(loc)).toBe(false);
    }
  });

  it("rejects unrelated locations", () => {
    for (const loc of ["Wilmington, DE", "Philadelphia, PA", "Remote, India", ""]) {
      expect(isNycMetro(loc)).toBe(false);
    }
  });

  // The seven-city list above can't grow fast enough: these are the shapes and
  // towns the sources sent between 2026-10 and 2026-12.
  it.each([
    "Malta, NY",
    "USA - New York - Malta",
    "United States of America - New York - Malta",
    "Menands, NY, US",
    "Victor, NY, US",
    "New Hartford, NY, US",
    "Owego, NY",
    "Fairport, NY",
    "Rome, NY",
    "Greene, NY, US",
    "Getzville New York United States",
    "East Aurora, New York, United...",
    "United States-New York-Buffalo",
    "US, NY - Binghamton",
    "USA - Outside New York State",
    "Upstate New York",
    "Hybrid work in Malta, NY",
    "Remote in Rome, NY 13441",
  ])("rejects a New York town outside the metro: %s", (loc) => {
    expect(isNycMetro(loc)).toBe(false);
  });

  // Orange County is its own metro area (Kiryas Joel-Poughkeepsie-Newburgh).
  it.each(["Middletown, NY, US", "Central Valley, NY, US"])("rejects Orange County: %s", (loc) => {
    expect(isNycMetro(loc)).toBe(false);
  });

  it.each([
    "Manhattan Beach, CA",
    "United States-California-Manhattan Beach",
    "Manhattan, KS",
    "Manhattan, Kansas, United States",
    "Brooklyn, OH",
    "Brooklyn Park, Minnesota, United States",
    "Greenwich, NY",
    "Stamford, New York",
  ])("rejects a same-named place elsewhere: %s", (loc) => {
    expect(isNycMetro(loc)).toBe(false);
  });

  it.each([
    "Manhattan, NY",
    "Manhattan, NY, US",
    "Brooklyn, NY, United States",
    "Queens, NY, US",
    "Bronx, NY",
    "Staten Island, NY, United States",
    "Jamaica, NY, US",
    "Far Rockaway, NY, US",
    "Washington Heights, Manhattan",
    "Midtown, New York",
    "Williamsburg, NY",
    "Manhattan Beach, NY",
  ])("keeps the five boroughs: %s", (loc) => {
    expect(isNycMetro(loc)).toBe(true);
  });

  // config.ts lists Brookhaven (Upton) and Cold Spring Harbor as NYC-metro sources.
  it.each([
    "Uniondale, NY",
    "Holtsville, New York",
    "SELDEN, NY",
    "Building 510 (Upton, NY)",
    "St. James, NY",
    "Long Island, NY",
    "Nassau County, NY",
    "East Farmingdale, NY",
    "Hicksville, N.Y.",
  ])("keeps Long Island: %s", (loc) => {
    expect(isNycMetro(loc)).toBe(true);
  });

  it.each([
    "White Plains, NY, US",
    "Yonkers",
    "Purchase, NY, US",
    "Mt. Kisco, NY",
    "Hastings-on-Hudson, NY",
    "Chestnut Ridge, NY",
    "United States - New York - Pearl River",
    "Greenwich, Connecticut, United...",
    "Hoboken New Jersey",
    "West New York, NJ",
  ])("keeps the near suburbs: %s", (loc) => {
    expect(isNycMetro(loc)).toBe(true);
  });

  it.each([
    "New York, NY, US",
    "New York New York United States",
    "New York, New York, United...",
    "NY - New York, 1407 Broadway Floor 12",
    "USA, NY, New York City",
    "New York, 745 7th Avenue",
    "310 E 64th St, New York, 10021",
    "1 New York Plaza",
    "New York, NY (HQ)",
    "Greater New York City Area",
    "New York Metropolitan Area",
    "San Francisco, CA, New York",
    "NYC, San Francisco, CA",
    "SF & NYC, CA",
    "Jersey City, Austin, TX",
    "Headquarters, New York",
    "In-Office - New York",
    "Our New York Office",
    "Position based in New York",
    "Hybrid work in New York, NY 10001",
    "North America - New York",
    "U.S. - New York",
    "USA - New York - Headquarters",
  ])("keeps the city however it is written: %s", (loc) => {
    expect(isNycMetro(loc)).toBe(true);
  });

  it.each([
    "New York",
    "New York, United States",
    "United States - New York -...",
    "Remote - New York",
    "US, New York, Remote",
  ])("keeps a place that names only the state: %s", (loc) => {
    expect(isNycMetro(loc)).toBe(true);
  });

  // One posting can list several places; any one in the metro is enough.
  it("judges each listed place on its own", () => {
    expect(isNycMetro("Malta, NY · New York, NY")).toBe(true);
    expect(isNycMetro("Buffalo, NY · New York, NY")).toBe(true);
    expect(isNycMetro("Bethlehem · New York · Holmdel")).toBe(true);
    expect(isNycMetro("Stamford, CT or New York, NY")).toBe(true);
    expect(isNycMetro("Malta, NY · Manhattan Beach, CA")).toBe(false);
  });

  it("still sees every New York location hint in the config", () => {
    const hints = COMPANIES.map((c) => c.locationHint ?? "").filter((h) => h.endsWith(", NY"));
    expect(hints).toEqual(expect.arrayContaining(["Upton, NY", "Cold Spring Harbor, NY", "Bronx, NY"]));
    expect(hints.filter((h) => !isNycMetro(h))).toEqual([]);
  });

  // Newark is Delaware's ring city too — the two must not both claim it.
  it("keeps Newark DE and Newark NJ apart", () => {
    expect(isNycMetro("Newark, DE")).toBe(false);
    expect(isDelaware("Newark, NJ")).toBe(false);
  });
});
