// Every person in this file is synthetic: obviously fake names, example.com /
// placeholder profile slugs. Never paste rows from the real connections log here
// — it names third parties, and this repo is public.
import { describe, it, expect } from "vitest";
import {
  cellText,
  classifyStatus,
  extractEmployer,
  normalizeProfileUrl,
  parsePeople,
  parseTables,
  splitRow,
} from "../src/network-log";

const LOG = `# Connection log (synthetic)

Some narrative text mentioning Testy McTestface — not a table row, never parsed.

| 對象 | 個人檔案 | 選擇依據（頁面可見資訊） | 狀態 |
|---|---|---|---|
| Alice Example | https://www.linkedin.example.com/in/alice-example-000/ | SWE @ Fakebank Chase；University 背景 | 邀請已送出，Pending |
| Bob Placeholder | https://www.linkedin.example.com/in/bob-placeholder-000 | Analyst at Example Capital；Greater Philadelphia | 已連線 |
| Carol Sample | https://www.linkedin.example.com/in/carol-sample-000 | Student at Example University | Pending |

## Later batch

| 姓名 | URL | 實際profile依據 | 時間（NY） | 結果 |
|---|---|---|---|---|
| Dave Dummy | https://www.linkedin.example.com/in/dave-dummy-000 | New York；Acme Widgets Senior SWE；About：backend | 2026-10-01 09:00 | Send without a note；Invitation sent to Dave；Pending |
| Erin Fixture | https://www.linkedin.example.com/in/erin-fixture-000 | Jersey City NJ／Example Bank Backend Engineer／MS CS | 2026-10-01 09:05 | Send without a note；Pending，本輪第2位 |
| Malformed row with no other cells |
| | https://www.linkedin.example.com/in/nobody-000 | SWE @ Ghost Corp | Pending |

### Status re-check (no basis column)

| 人選 | 個人頁 | 已確認狀態 |
|---|---|---|
| Alice Example | https://linkedin.example.com/in/Alice-Example-000 | 已連線 |
| Dave Dummy | https://www.linkedin.example.com/in/dave-dummy-000 | Pending |

### Deferred

| 人選 | 個人頁 | 暫緩依據 |
|---|---|---|
| Frank Faux | https://www.linkedin.example.com/in/frank-faux-000 | 顯示 Software Engineer，未核實職務內容 |
`;

describe("markdown tables", () => {
  it("finds every header+separator block and ignores prose", () => {
    const tables = parseTables(LOG);
    expect(tables).toHaveLength(4);
    expect(tables[0].header[0]).toBe("對象");
    expect(tables[1].rows).toHaveLength(4); // the malformed and nameless rows are still rows
  });

  it("splits rows on unescaped pipes only", () => {
    expect(splitRow("| a | b \\| c | d |")).toEqual(["a", "b | c", "d"]);
  });

  it("strips markdown from cells", () => {
    expect(cellText("**[Alice Example](https://example.com/a)**")).toBe("Alice Example");
  });

  it("normalizes profile URLs to one merge key", () => {
    expect(normalizeProfileUrl("https://www.linkedin.example.com/in/Alice-Example-000/?trk=x")).toBe("linkedin/in/alice-example-000");
    expect(normalizeProfileUrl("https://linkedin.example.com/in/alice-example-000")).toBe("linkedin/in/alice-example-000");
  });
});

describe("classifyStatus", () => {
  it.each([
    ["已連線", "connected"],
    ["已建立連線", "connected"],
    ["Profile shows 1st", "connected"],
    ["邀請已送出，Pending", "pending"],
    ["Send without a note；Invitation sent to X；Pending", "pending"],
    ["執行前已在Sent；非本輪送出；精確日期待確認", "pending"],
    ["Sent 2 hours ago；今日既有，來源未確認", "pending"],
    ["Pending 不等於對方已接受", "pending"],
    ["未送出", "not-invited"],
    ["暫緩", "not-invited"],
    ["", "unknown"],
    ["待確認", "unknown"],
  ])("%s → %s", (text, expected) => {
    expect(classifyStatus(text)).toBe(expected);
  });
});

describe("extractEmployer", () => {
  it.each([
    ["SWE @ Fakebank Chase；University 背景", "Fakebank Chase"],
    ["Associate SWE at Example Capital；Anytown, ST", "Example Capital"],
    ["Software Engineer @ Acme Widgets ／ Mentor ／ Go", "Acme Widgets"],
    ["New York；Acme Widgets Senior SWE；About：backend", "Acme Widgets"],
    ["Jersey City NJ／Example Bank Backend Engineer／MS CS", "Example Bank"],
    ["New York；Bank of Example SWE／alum", "Bank of Example"],
    ["Queens NY；Widgetco SWE II", "Widgetco"],
    ["NYC Metropolitan；實際Experience核對Gizmo Labs全職Software Engineer，工作地New York", "Gizmo Labs"],
    ["Jersey City NJ；實際 Experience 核對 Sprocket Senior Backend Engineer，工作地 NYC", "Sprocket"],
    ["Brooklyn；Doohickey Insurance Senior SWE Platform", "Doohickey Insurance"],
    ["Example 工程師", "Example"],
    ["New York；Acme backend-focused SWE；About：Java", "Acme"],
    ["Experience 核對 Widgetco full-time SWE III", "Widgetco"],
  ])("%s → %s", (basis, expected) => {
    expect(extractEmployer(basis)).toBe(expected);
  });

  it.each([
    ["Student at Example University"], // a school, not an employer
    ["Honors CS @ Example University"], // CS @ = school
    ["Economics Major and History Minor at Example University"],
    ["Software Engineering Lead / Example Architect；Anytown"],
    ["New York；MSCS Example U／SWE；About：backend"],
    ["Incoming Example Corp Engineering Scholar"],
    ["NYC Metropolitan；SWE Go／Rust"],
    ["前 Example Corp payments"],
    ["實際About：NYC data engineer、Scala"],
    ["Full Stack：Go / Elm"],
    [""],
  ])("%s → null", (basis) => {
    expect(extractEmployer(basis)).toBeNull();
  });

  it("takes the current job, not a former one listed later", () => {
    expect(extractEmployer("New York；Acme Widgets Senior SWE NYC；前Example Bank platform")).toBe("Acme Widgets");
    expect(extractEmployer("前Example Bank SWE；目前Acme Widgets SWE")).toBe("Acme Widgets");
  });

  it("does not treat an internship as a current employer", () => {
    expect(extractEmployer("本人Featured核對Example Mutual SWE internship")).toBeNull();
  });
});

describe("parsePeople", () => {
  const people = parsePeople(LOG);
  const byName = (n: string) => people.find((p) => p.name === n);

  it("parses people across tables and skips malformed / nameless rows", () => {
    expect(people.map((p) => p.name).sort()).toEqual([
      "Alice Example",
      "Bob Placeholder",
      "Carol Sample",
      "Dave Dummy",
      "Erin Fixture",
      "Frank Faux",
    ]);
  });

  it("merges a re-listed person by profile URL, keeping the most advanced status", () => {
    const alice = byName("Alice Example")!;
    expect(alice.status).toBe("connected"); // pending in batch 1, connected on re-check
    expect(alice.employer).toBe("Fakebank Chase"); // kept from the row that had a basis
    expect(people.filter((p) => p.name === "Alice Example")).toHaveLength(1);
  });

  it("reads status variants from differently named columns", () => {
    expect(byName("Bob Placeholder")!.status).toBe("connected");
    expect(byName("Dave Dummy")!.status).toBe("pending");
    expect(byName("Erin Fixture")!.employer).toBe("Example Bank");
  });

  it("marks a deferred table's people as not invited", () => {
    expect(byName("Frank Faux")!.status).toBe("not-invited");
    expect(byName("Frank Faux")!.employer).toBeNull();
  });

  it("leaves the employer empty rather than guessing", () => {
    expect(byName("Carol Sample")!.employer).toBeNull();
  });

  it("returns nothing for a document with no tables", () => {
    expect(parsePeople("# Just notes\n\nNo tables here.")).toEqual([]);
  });

  it("falls back to the name as the merge key when a row has no URL", () => {
    const md = "| 對象 | 狀態 |\n|---|---|\n| Gina Mock | Pending |\n| Gina  Mock | 已連線 |\n";
    const ps = parsePeople(md);
    expect(ps).toHaveLength(1);
    expect(ps[0]).toMatchObject({ name: "Gina Mock", profileUrl: null, status: "connected" });
  });
});
