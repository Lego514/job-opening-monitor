/**
 * Networking overlay — parsing Ray's local LinkedIn connections log.
 *
 * PRIVACY: the log names third parties and links their profiles, and this repo
 * is public. Everything in this module is pure and runs only on Ray's machine
 * (src/run-network.ts); nothing it returns may be committed, uploaded to CI or
 * Supabase, or logged beyond aggregate counts. Tests use synthetic people only.
 *
 * The log is hand- and agent-maintained markdown: many tables, written on
 * different days with different column sets (`對象 | 個人檔案 | 選擇依據 | 狀態`,
 * `姓名 | URL | 依據 | 時間 | 結果`, …), free-text status cells, and the same
 * person re-listed when their status changes. So columns are found by header
 * keyword, people are merged by profile URL, and the employer is extracted only
 * when the text says it plainly — a missing employer costs one overlay line, a
 * wrong one points Ray at the wrong company for a referral.
 */

export type ConnectionStatus = "connected" | "pending" | "not-invited" | "unknown";

export interface Person {
  name: string;
  profileUrl: string | null;
  employer: string | null;
  status: ConnectionStatus;
}

// --- Markdown tables -------------------------------------------------------

/** Split a `| a | b |` row on unescaped pipes; cells trimmed, outer pipes dropped. */
export function splitRow(line: string): string[] {
  const body = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return body.split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, "|").trim());
}

const SEPARATOR = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

interface Table {
  header: string[];
  rows: string[][];
}

/** Every header + separator + rows block in the document; anything else is ignored. */
export function parseTables(md: string): Table[] {
  const lines = md.split(/\r?\n/);
  const tables: Table[] = [];
  for (let i = 0; i < lines.length - 1; i++) {
    if (!lines[i].trim().startsWith("|") || !SEPARATOR.test(lines[i + 1].trim())) continue;
    const header = splitRow(lines[i]);
    const rows: string[][] = [];
    let j = i + 2;
    for (; j < lines.length && lines[j].trim().startsWith("|"); j++) {
      if (!SEPARATOR.test(lines[j].trim())) rows.push(splitRow(lines[j]));
    }
    tables.push({ header, rows });
    i = j - 1;
  }
  return tables;
}

// Header keywords, in the log's own vocabulary. A basis column can mention
// "profile" ("選擇依據（實際 profile）"), so 依據 rules a header out of the URL role.
const NAME_COL = /對象|姓名|人選|名字|name|person/i;
const URL_COL = /個人檔案|個人頁|網址|連結|url|link|profile/i;
const BASIS_COL = /依據|basis|headline|背景/i;
const STATUS_COL = /狀態|結果|核對|status|result/i;
const DEFERRED_TABLE = /暫緩|deferred|skipped/i;

interface Columns {
  name: number;
  url: number;
  basis: number;
  status: number;
  deferred: boolean;
}

function findColumns(header: string[]): Columns | null {
  const idx = (re: RegExp, not?: RegExp) => header.findIndex((h) => re.test(h) && !(not && not.test(h)));
  const name = idx(NAME_COL, /依據/);
  if (name < 0) return null;
  const url = idx(URL_COL, /依據/);
  const deferred = header.some((h) => DEFERRED_TABLE.test(h));
  const basis = idx(BASIS_COL, DEFERRED_TABLE);
  // Last match wins: a "核對結果" column sits at the end, after any time column.
  let status = -1;
  header.forEach((h, k) => {
    if (k !== name && k !== url && k !== basis && STATUS_COL.test(h)) status = k;
  });
  return { name, url, basis, status, deferred };
}

// --- Cells -----------------------------------------------------------------

const URL_RE = /https?:\/\/[^\s|)<>\]]+/i;

/** Plain text of a cell: markdown links, emphasis and code ticks removed. */
export function cellText(cell: string | undefined): string {
  return (cell ?? "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`]/g, "")
    .replace(/<\/?[^>]+>/g, "")
    .trim();
}

/**
 * `linkedin/in/<slug>` lower-cased (the merge key), or the URL trimmed of noise.
 * Host-agnostic past "linkedin": www., country subdomains and with/without
 * www all name the same profile.
 */
export function normalizeProfileUrl(url: string): string {
  const m = /^(?:https?:\/\/)?[^/]*linkedin[^/]*\/in\/([^/?#\s]+)/i.exec(url.trim());
  if (m) {
    let slug = m[1];
    try {
      slug = decodeURIComponent(slug);
    } catch {
      // A malformed %-escape: the raw slug is still a stable merge key.
    }
    return `linkedin/in/${slug.toLowerCase()}`;
  }
  return url.replace(/[?#].*$/, "").replace(/\/+$/, "").toLowerCase();
}

/**
 * Read a free-text status cell. Checked in this order because the cells mix
 * vocabulary: "已連線" (connected) beats anything else, an explicit "Pending"
 * beats a stray "未…" elsewhere in the cell, and "未送出"/"暫緩" (not sent /
 * deferred) must be caught before the bare "送出"/"Sent" that they contain.
 */
export function classifyStatus(text: string): ConnectionStatus {
  const t = text.trim();
  if (!t) return "unknown";
  // "Pending 不等於對方已接受" ("pending does not mean accepted") is a pending row.
  const negatedAccept = /(?:未|不|沒有)[^；;，,。]{0,8}(?:接受|連線)|\bnot (?:yet )?(?:connected|accepted)\b/i;
  if (!negatedAccept.test(t) && /已連線|已建立連線|已接受|\b1st\b|\bconnected\b|\baccepted\b/i.test(t)) {
    return "connected";
  }
  if (/pending/i.test(t)) return "pending";
  if (/未送出|未邀請|暫緩|跳過|\bskipped\b|\bnot sent\b|\bwithdrawn\b|已撤回/i.test(t)) return "not-invited";
  if (/invitation sent|邀請已送|已送出|送出|\bsent\b/i.test(t)) return "pending";
  return "unknown";
}

// --- Employer extraction ---------------------------------------------------

// A role head that may sit directly before "@" / "at": the person works there.
// Student/major/graduate/alum are deliberately absent — "CS @ University of
// Delaware" and "Student at …" name a school, not an employer.
const ROLE_HEAD =
  String.raw`(?:SWE|SDE(?:\s*I{1,3})?|Engineer|Developer|Engineering|Scientist|Analyst|Associate|Architect|Lead|Manager|Recruiter|Consultant|Specialist|Director|Partner|Programmer|Member of Technical Staff)`;
const AT_ROLE = new RegExp(String.raw`${ROLE_HEAD}\s*(?:II|III|IV|\d)?\s*(?:@|\bat\b)\s*(.+)$`, "i");

// Words that end a company name when they follow it ("Acme SWE", "Acme Bank
// Backend Engineer", "Widget Labs Senior Manager SWE", "Acme NYC SWE").
const MODIFIERS = new Set(
  [
    "senior", "sr", "sr.", "staff", "lead", "principal", "junior", "jr", "associate", "manager",
    "technical", "java", "python", "backend", "back-end", "back", "end", "frontend", "front-end",
    "front", "full-stack", "full", "stack", "software", "data", "platform", "cloud", "full-time",
    "nyc", "ny", "remote", "onsite", "hybrid", "全職", "現任",
  ].map((w) => w.toLowerCase()),
);
const CONNECTORS = new Set(["of", "and", "&", "the", "de", "for"]);
const ROLE_TAIL =/^(?:swe|sde|engineer|developer|programmer|recruiter|recruiting|工程師)$/i;
// A first word that is a place or a label, never an employer.
const NOT_A_COMPANY = /^(?:new|nyc|ny|brooklyn|queens|manhattan|jersey|greater|ud|udel|university|about|experience|profile|headline|senior|sr\.?|staff|full|software|research|technical|computer|incoming|ms|mscs|bs|cs|m\.s\.?)$/i;
// Former / future employment: a referral needs someone who works there NOW.
// Checked against the start of a segment ("前Acme…", "Incoming Acme…").
const NOT_CURRENT = /(?<!目)前|曾|\bformer(?:ly)?\b|\bex-|\bpreviously\b|\bprior\b|\bincoming\b/i;
// An internship anywhere in the segment ("Acme SWE internship") is past or
// temporary, not a colleague who can refer.
const INTERNSHIP = /\bintern(?:ship)?s?\b|實習/i;
// Leading filler the log puts in front of an employer: CJK narration
// ("實際Experience核對…") and the profile-section labels it cites.
const FILLER = /^(?:[㐀-鿿]+|About|Experience|profile|Featured|Highlights|headline|topcard|[：:\s])+/i;

function cleanCompany(raw: string): string | null {
  const c = raw
    .split(/\s+(?:in|for|on|at|with)\s+|[（(]|\s[-–—]\s/i)[0]
    .replace(/[㐀-鿿].*$/, "")
    .replace(/[.,;:!]+$/, "")
    .trim();
  const words = c.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 6) return null;
  if (!/^[A-Z0-9]/.test(words[0]) || NOT_A_COMPANY.test(words[0])) return null;
  return c;
}

/** "Acme SWE" / "Widget Labs Senior Manager SWE" / "Acme 工程師" → the company part. */
function companyBeforeRole(segment: string): string | null {
  const tokens = segment.replace(/(全職|現任)/g, " $1 ").replace(/(工程師)/g, " $1").split(/\s+/).filter(Boolean);
  const company: string[] = [];
  let k = 0;
  for (; k < tokens.length; k++) {
    const t = tokens[k];
    const w = t.toLowerCase();
    if (MODIFIERS.has(w) || ROLE_TAIL.test(w)) break;
    // A lower-case word ends the name ("Acme backend-focused SWE") unless it is
    // a connector inside one ("Bank of Example").
    if (company.length > 0 && /^[a-z]/.test(t) && !CONNECTORS.has(t)) break;
    if (!/^[A-Za-z0-9][A-Za-z0-9.&'/-]*$/.test(t)) return null;
    company.push(t);
  }
  if (company.length === 0 || company.length > 4) return null;
  // Then only descriptors until a role word, within a few tokens: the known
  // modifiers, or lower-case words like "backend-focused" / "full-time".
  for (let n = 0; k < tokens.length && n < 5; k++, n++) {
    const t = tokens[k];
    const w = t.toLowerCase();
    if (ROLE_TAIL.test(w)) return cleanCompany(company.join(" "));
    if (!MODIFIERS.has(w) && !/^[a-z][a-z-]*$/.test(t)) return null;
  }
  return null;
}

/**
 * The person's current employer from a free-text basis cell, or null.
 *
 * Patterns, tried per segment (the log separates facts with ；／、 etc.):
 *  - `<role> @ X` and `<role> at X` — "SWE @ Acme", "Analyst at Acme Bank";
 *  - `X <role>` at the start of a segment — "Acme SWE", "Acme Backend Engineer",
 *    "Acme 工程師".
 * Segments about a former, incoming or internship employer are skipped, and
 * the first segment that yields a name wins (the log leads with the current job).
 */
export function extractEmployer(basis: string): string | null {
  const segments = cellText(basis).split(/[；;，,、|\n]|／|\s\/\s/);
  for (const raw of segments) {
    const seg = raw.trim();
    if (!seg) continue;
    const lead = FILLER.exec(seg)?.[0] ?? "";
    if (NOT_CURRENT.test(lead) || NOT_CURRENT.test(seg.slice(0, 12)) || INTERNSHIP.test(seg)) continue;
    const body = seg.slice(lead.length).trim();

    const at = AT_ROLE.exec(seg);
    if (at) {
      if (NOT_CURRENT.test(seg.slice(0, at.index))) continue;
      const c = cleanCompany(at[1]);
      if (c) return c;
      continue;
    }
    const c = companyBeforeRole(body);
    if (c) return c;
  }
  return null;
}

// --- People ----------------------------------------------------------------

const STATUS_RANK: Record<ConnectionStatus, number> = {
  connected: 3,
  pending: 2,
  unknown: 1,
  "not-invited": 0,
};

/**
 * Every person in the log, merged across tables by profile URL (else by name):
 * the most advanced status any row records wins, and the first employer any row
 * yields is kept (a later status-only table carries no basis column).
 */
export function parsePeople(md: string): Person[] {
  const byKey = new Map<string, Person>();
  for (const table of parseTables(md)) {
    const cols = findColumns(table.header);
    if (!cols) continue;
    for (const row of table.rows) {
      // A person row has at least a name and one more cell; a lone cell is a
      // broken line (a stray pipe), not a person.
      if (row.length < 2) continue;
      const name = cellText(row[cols.name]);
      if (!name || /^[-–—\s]*$/.test(name)) continue;
      const urlCell = cols.url >= 0 ? row[cols.url] : undefined;
      const url = URL_RE.exec(urlCell ?? "")?.[0] ?? URL_RE.exec(row[cols.name] ?? "")?.[0] ?? null;
      const status: ConnectionStatus = cols.deferred
        ? "not-invited"
        : cols.status >= 0
          ? classifyStatus(cellText(row[cols.status]))
          : "unknown";
      const employer = cols.basis >= 0 ? extractEmployer(row[cols.basis] ?? "") : null;

      const key = url ? normalizeProfileUrl(url) : `name:${name.toLowerCase().replace(/\s+/g, " ")}`;
      const prev = byKey.get(key);
      if (!prev) {
        byKey.set(key, { name, profileUrl: url, employer, status });
        continue;
      }
      byKey.set(key, {
        name: prev.name,
        profileUrl: prev.profileUrl ?? url,
        employer: prev.employer ?? employer,
        status: STATUS_RANK[status] > STATUS_RANK[prev.status] ? status : prev.status,
      });
    }
  }
  return [...byKey.values()];
}
