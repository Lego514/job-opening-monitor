import { describe, it, expect } from "vitest";
import { normalizeAvature, parseAvaturePage } from "../src/adapters/avature";
import { type CompanySource } from "../src/types";

const bloomberg: CompanySource = {
  name: "Bloomberg",
  ats: "avature",
  avatureUrl: "https://bloomberg.avature.net/careers",
};

// Trimmed from the live bloomberg.avature.net/careers/SearchJobs/ page.
const page = `<div class="list-controls__text__legend" aria-label="301 results"> 1-12 of 301 results </div>
<div class="results results--listed"> <div class="results__panel">
<article class="article article--result" id="article--1"> <div class="article__header"> <div class="article__header__text">
<h3 class="article__header__text__title title title--04"> <a class="link" href="https://bloomberg.avature.net/careers/JobDetail/Software-Engineer-2027/46431"> Software Engineer &amp; Developer - 2027 </a> </h3>
<div class="article__header__text__subtitle"> <span class="list-item-location">New York, New York, United States of America</span> </div> </div> </div>
<div class="article__footer"> <a class="button button--primary" href="https://bloomberg.avature.net/careers/JobDetail/Software-Engineer-2027/46431"> Apply </a> </div> </article>
<article class="article article--result" id="article--2"> <div class="article__header"> <div class="article__header__text">
<h3 class="article__header__text__title title title--04"> <a class="link" href="https://bloomberg.avature.net/careers/JobDetail/Network-Engineer/46422"> Network Engineer </a> </h3>
<div class="article__header__text__subtitle"> <span class="list-item-location">London, United Kingdom</span> </div> </div> </div> </article>
<article class="article article--result" id="article--3"> no link here </article>
</div></div>`;

describe("parseAvaturePage", () => {
  it("reads the total and every card with a JobDetail link", () => {
    const { total, rows } = parseAvaturePage(page);
    expect(total).toBe(301);
    expect(rows).toEqual([
      {
        url: "https://bloomberg.avature.net/careers/JobDetail/Software-Engineer-2027/46431",
        title: "Software Engineer & Developer - 2027",
        location: "New York, New York, United States of America",
      },
      {
        url: "https://bloomberg.avature.net/careers/JobDetail/Network-Engineer/46422",
        title: "Network Engineer",
        location: "London, United Kingdom",
      },
    ]);
  });

  it("returns no total and no rows for a page without results", () => {
    expect(parseAvaturePage("<html></html>")).toEqual({ total: null, rows: [] });
  });
});

describe("normalizeAvature", () => {
  it("uses the numeric JobDetail id", () => {
    const out = normalizeAvature(bloomberg, parseAvaturePage(page).rows);
    expect(out[0]).toEqual({
      id: "46431",
      company: "Bloomberg",
      title: "Software Engineer & Developer - 2027",
      location: "New York, New York, United States of America",
      url: "https://bloomberg.avature.net/careers/JobDetail/Software-Engineer-2027/46431",
      postedOn: "",
    });
  });
});
