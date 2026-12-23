import { describe, it, expect } from "vitest";
import { distinctRoles, postingId, requisitionId, titleKey } from "../src/role-copies";

const role = (via: string | null, url: string, title = "Software Engineer") => ({ via, url, title });
const urls = (rows: { url: string }[]) => rows.map((r) => r.url);

describe("requisitionId", () => {
  it("reads the id wherever the ATS or the list puts it", () => {
    expect(requisitionId("https://higher.gs.com/roles/191547")).toBe("191547");
    expect(requisitionId("https://zapply.jobs/l/d/oracle-goldman-sachs-191547?s=x")).toBe("191547");
    expect(requisitionId("https://www.amazon.jobs/en/jobs/10628296/jr-software-engineer")).toBe("10628296");
    expect(requisitionId("https://x.wd1.myworkdayjobs.com/S/job/NYC/Data-Engineer_R1001729-1")).toBe("1001729");
  });

  it("takes the last number, since some boards put a company id before the job id", () => {
    expect(requisitionId("https://jobs.citi.com/job/new-york/engineer/287000/104770979760")).toBe("104770979760");
  });

  it("does not mistake a ZIP code, a year or a query value for an id", () => {
    expect(requisitionId("https://jobs.example.com/New-York-NY-10013/engineer-2027?src=12345678")).toBeNull();
    expect(requisitionId("https://go.vansh.nyc/20H")).toBeNull();
    expect(requisitionId("not a url")).toBeNull();
  });
});

describe("titleKey", () => {
  it("ignores case, punctuation and spacing but keeps + and #", () => {
    expect(titleKey("Associate, Full-Stack  Engineer")).toBe(titleKey("Associate Full-Stack Engineer"));
    expect(titleKey("C++ Developer")).not.toBe(titleKey("C# Developer"));
  });
});

describe("postingId", () => {
  it("is shared by two addresses of one posting on one site", () => {
    const a = role("Indeed", "https://www.amazon.jobs/jobs/10628296/jr-engineer--ny?cmpid=1");
    const b = role(null, "https://www.amazon.jobs/en/jobs/10628296/jr-engineer-ny");
    expect(postingId(a)).toBe(postingId(b));
  });

  it("differs by site, by id and by title", () => {
    const base = postingId(role(null, "https://a.com/jobs/1234567"));
    expect(postingId(role(null, "https://b.com/jobs/1234567"))).not.toBe(base);
    expect(postingId(role(null, "https://a.com/jobs/7654321"))).not.toBe(base);
    expect(postingId(role(null, "https://a.com/jobs/1234567", "Data Engineer"))).not.toBe(base);
  });

  it("differs between two employers on a host they share", () => {
    const at = (tenant: string) =>
      postingId(role(null, `https://wd1.myworkdaysite.com/recruiting/${tenant}/careers/job/NYC/Software-Engineer_R1001729`));
    expect(at("upenn")).not.toBe(at("acme"));
  });

  it("is null when the address carries no id", () => {
    expect(postingId(role("vansh", "https://go.vansh.nyc/20H"))).toBeNull();
  });
});

describe("distinctRoles", () => {
  it("keeps every posting one source lists under the same title", () => {
    const rows = [4274288002, 8599644002, 8594541002].map((id) => role(null, `https://janestreet.com/position/${id}/`));
    expect(distinctRoles(rows)).toEqual(rows);
  });

  it("drops another source's copies, keeping the employer's own links", () => {
    const own = [role(null, "https://gh.io/robinhood/jobs/8477099"), role(null, "https://gh.io/robinhood/jobs/8477126")];
    const copies = [role("Indeed", "https://grnh.se/l3bjwoe31us"), role("Indeed", "https://grnh.se/7bctxojc1us")];
    expect(distinctRoles([...copies, ...own])).toEqual(own);
  });

  it("counts a list's redirect and its direct link to one req once", () => {
    const rows = [
      role("Zapply", "https://boards.greenhouse.io/stubhub/jobs/5059525101?utm_source=zapply"),
      role("Zapply", "https://zapply.jobs/l/d/greenhouse-stubhub-5059525101?s=x"),
    ];
    expect(urls(distinctRoles(rows))).toEqual([rows[0].url]);
  });

  it("trusts the source that lists the most when the employer's own list is shorter", () => {
    const own = role(null, "https://gh.io/acme/jobs/1111111");
    const indeed = [role("Indeed", "https://grnh.se/aaa"), role("Indeed", "https://grnh.se/bbb")];
    expect(distinctRoles([own, ...indeed])).toEqual(indeed);
  });

  it("keeps another source's row when its id proves it is a different req", () => {
    const own = role(null, "https://www.amazon.jobs/en/jobs/10628296/swe");
    const other = role("Indeed", "https://amazon.jobs/jobs/10699999/swe");
    const copy = role("SimplifyJobs", "https://amazon.jobs/jobs/10699999/swe-ny");
    expect(distinctRoles([own, other, copy])).toEqual([own, other]);
  });

  it("does not take a different id on another site as proof", () => {
    const own = role(null, "https://citi.wd5.myworkdayjobs.com/2/job/NYC/Rust-Engineer_26101234");
    const copy = role("Indeed", "https://jobs.citi.com/job/new-york/rust-engineer/287/104770979760");
    expect(distinctRoles([copy, own])).toEqual([own]);
  });

  it("never merges different titles", () => {
    const rows = [role(null, "https://gh.io/a/jobs/1111111"), role("Indeed", "https://grnh.se/a", "Data Engineer")];
    expect(distinctRoles(rows)).toEqual(rows);
  });
});
