/**
 * Networking overlay — joining the weekly company report with the people Ray
 * already knows, and rendering the result.
 *
 * PRIVACY: the output names third parties. It is written to a file OUTSIDE the
 * repo and, with `--send`, to Ray's own Telegram chat — nowhere else (see
 * src/run-network.ts). Pure and unit-tested with synthetic people only.
 *
 * Employer matching reuses src/sponsors.ts rather than a second matcher: the
 * same normalization ("JPMorgan Chase" ↔ "JPMORGAN CHASE & CO") and the same
 * false-positive guards (one-direction subset, ambiguous one-word names refused)
 * that keep the H-1B lookup honest keep a referral suggestion honest too.
 */
import { type CompanyEntry, type WeeklyReport } from "./companies";
import { escapeHtml } from "./format";
import { type ConnectionStatus, type Person } from "./network-log";
import { type SponsorIndex, matchSponsor, nameIndex, normalizeEmployer } from "./sponsors";
import { companyTags, escapeAttr, weekLabel } from "./weekly";

export interface CompanyContacts {
  company: CompanyEntry;
  /** Accepted connections — can be asked for a referral now. */
  connected: Person[];
  /** Invitations still pending — not a contact yet. */
  pending: Person[];
}

export interface Overlay {
  /** Report companies where Ray knows someone: referral-ready ones first. */
  known: CompanyContacts[];
  /** The rest of the week's list, in report order. */
  rest: CompanyEntry[];
  counts: {
    people: number;
    withEmployer: number;
    connected: number;
    pending: number;
    /** People whose employer matched a company in this week's report. */
    matchedPeople: number;
  };
}

/**
 * Resolve an employer name to a company in the report, or null.
 *
 * First against the report's own spellings (raw ATS names plus the USCIS name
 * each matched), then — for a spelling the person's profile uses but no posting
 * did — through the full USCIS index, since each report company is keyed on
 * its normalized USCIS name.
 */
export function companyResolver(
  companies: CompanyEntry[],
  fullIndex?: SponsorIndex | null,
): (employer: string) => CompanyEntry | null {
  const byKey = new Map(companies.map((c) => [c.key, c]));
  const byAlias = new Map<string, CompanyEntry>();
  for (const c of companies) {
    for (const a of [c.name, ...c.aliases]) {
      const n = normalizeEmployer(a);
      if (n && !byAlias.has(n)) byAlias.set(n, c);
    }
  }
  const local = nameIndex(companies.flatMap((c) => [c.name, ...c.aliases]));

  return (employer) => {
    const hit = matchSponsor(local, employer);
    if (hit.confidence !== "none" && hit.matched) {
      const c = byAlias.get(normalizeEmployer(hit.matched));
      if (c) return c;
    }
    if (fullIndex) {
      const h = matchSponsor(fullIndex, employer);
      if (h.confidence !== "none" && h.matched) return byKey.get(normalizeEmployer(h.matched)) ?? null;
    }
    return null;
  };
}

/** Join people to the week's companies. */
export function buildOverlay(
  report: WeeklyReport,
  people: Person[],
  fullIndex?: SponsorIndex | null,
): Overlay {
  const resolve = companyResolver(report.companies, fullIndex);
  const contacts = new Map<string, { connected: Person[]; pending: Person[] }>();
  let matchedPeople = 0;
  for (const p of people) {
    if (!p.employer) continue;
    // Only someone who is actually in Ray's network (or about to be) helps:
    // a deferred / never-invited name is not a contact.
    if (p.status !== "connected" && p.status !== "pending") continue;
    const c = resolve(p.employer);
    if (!c) continue;
    matchedPeople++;
    const slot = contacts.get(c.key) ?? { connected: [], pending: [] };
    contacts.set(c.key, {
      connected: p.status === "connected" ? [...slot.connected, p] : slot.connected,
      pending: p.status === "pending" ? [...slot.pending, p] : slot.pending,
    });
  }

  const known: CompanyContacts[] = [];
  const rest: CompanyEntry[] = [];
  for (const company of report.companies) {
    const slot = contacts.get(company.key);
    if (slot) known.push({ company, ...slot });
    else rest.push(company);
  }
  // Stable sort: referral-ready companies first, otherwise the report's order.
  known.sort((a, b) => Number(b.connected.length > 0) - Number(a.connected.length > 0));

  const count = (s: ConnectionStatus) => people.filter((p) => p.status === s).length;
  return {
    known,
    rest,
    counts: {
      people: people.length,
      withEmployer: people.filter((p) => p.employer).length,
      connected: count("connected"),
      pending: count("pending"),
      matchedPeople,
    },
  };
}

// --- Markdown (the local file) ---------------------------------------------

/** Escape the characters that would break a markdown link label. */
function mdText(s: string): string {
  return s.replace(/([[\]\\|*_`])/g, "\\$1");
}

function mdPerson(p: Person): string {
  return p.profileUrl ? `[${mdText(p.name)}](${p.profileUrl})` : mdText(p.name);
}

function mdRoles(c: CompanyEntry): string[] {
  return c.topRoles.map((r) => {
    const title = mdText(r.candidate.title);
    const link = r.candidate.url ? `[${title}](${r.candidate.url})` : title;
    const age = r.ageDays == null ? "" : r.ageDays === 0 ? " · today" : ` · ${r.ageDays}d`;
    return `  - ${link} — ${mdText(r.candidate.location)}${age}`;
  });
}

function mdCompany(c: CompanyEntry, i: number): string[] {
  return [`### ${i + 1}. ${mdText(c.name)}`, "", `${companyTags(c).join(" · ")}`, "", ...mdRoles(c), ""];
}

export function overlayMarkdown(o: Overlay, weekKey: string, dateKey: string): string {
  const lines = [
    `# Network targets — ${dateKey}`,
    "",
    `Week of ${weekLabel(weekKey)}. LOCAL ONLY — names third parties; never commit or upload this file.`,
    "",
    `${o.counts.people} people in the log (${o.counts.connected} connected, ${o.counts.pending} pending), ` +
      `${o.counts.withEmployer} with a readable employer, ${o.counts.matchedPeople} at a company on this week's list.`,
    "",
    `## Hiring + sponsor-viable + you know someone (${o.known.length})`,
    "",
  ];
  if (o.known.length === 0) lines.push("_Nobody you know works at one of this week's companies._", "");
  o.known.forEach((k, i) => {
    lines.push(...mdCompany(k.company, i).slice(0, -1));
    if (k.connected.length > 0) {
      lines.push(`- ✅ **Connected — ask for a referral now (${k.connected.length}):** ${k.connected.map(mdPerson).join(", ")}`);
    }
    if (k.pending.length > 0) {
      lines.push(`- ⏳ Invitation pending (${k.pending.length}): ${k.pending.map(mdPerson).join(", ")}`);
    }
    lines.push("");
  });
  lines.push(`## The rest of this week's list (${o.rest.length})`, "");
  o.rest.forEach((c, i) => lines.push(...mdCompany(c, i)));
  return lines.join("\n");
}

// --- Telegram (only with --send, to Ray's own chat) --------------------------

function htmlPerson(p: Person): string {
  const name = escapeHtml(p.name);
  return p.profileUrl ? `<a href="${escapeAttr(p.profileUrl)}">${name}</a>` : name;
}

export function overlayTelegram(o: Overlay, weekKey: string): string {
  const header =
    `🤝 <b>Where you know someone — week of ${escapeHtml(weekLabel(weekKey))}</b>\n` +
    `NYC employers hiring new-grad SWE / data eng that can sponsor, joined with your LinkedIn log.`;
  const blocks = o.known.map((k, i) =>
    [
      `<b>${i + 1}. ${escapeHtml(k.company.name)}</b>`,
      `   ${escapeHtml(companyTags(k.company).join(" · "))}`,
      k.connected.length ? `   ✅ referral-ready: ${k.connected.map(htmlPerson).join(", ")}` : null,
      k.pending.length ? `   ⏳ pending: ${k.pending.map(htmlPerson).join(", ")}` : null,
      ...k.company.topRoles.map((r) => {
        const t = escapeHtml(r.candidate.title);
        return `   • ${r.candidate.url ? `<a href="${escapeAttr(r.candidate.url)}">${t}</a>` : t}`;
      }),
    ]
      .filter(Boolean)
      .join("\n"),
  );
  const none = o.known.length === 0 ? "Nobody you know works at one of this week's companies." : null;
  const footer = `${o.rest.length} more viable employer(s) this week with no contact — see the local Network_Targets file.`;
  return [header, ...blocks, none, footer].filter(Boolean).join("\n\n");
}
