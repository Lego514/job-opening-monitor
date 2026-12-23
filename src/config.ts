import { type CompanySource } from "./types";

// Target employers. Add more by appending here — Workday tenants are easy to
// find (the careers URL is `{tenant}.{wd}.myworkdayjobs.com/{site}`).
export const COMPANIES: CompanySource[] = [
  // Workday employers — one adapter covers all. Delaware-relevant pharma / finance / chem.
  { name: "AstraZeneca", ats: "workday", tenant: "astrazeneca", wd: "wd3", site: "Careers", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Capital One", ats: "workday", tenant: "capitalone", wd: "wd12", site: "Capital_One", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "ChristianaCare", ats: "workday", tenant: "christianacare", wd: "wd5", site: "CCHS", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  { name: "DuPont", ats: "workday", tenant: "dupont", wd: "wd5", site: "Jobs", everifyGuess: "Yes", sponsorsGuess: "Unknown" },
  { name: "WSFS Bank", ats: "workday", tenant: "wsfsbank", wd: "wd1", site: "wsfscareers", everifyGuess: "Unknown", sponsorsGuess: "Unknown" },
  { name: "M&T Bank", ats: "workday", tenant: "mtb", wd: "wd5", site: "MTB", everifyGuess: "Unknown", sponsorsGuess: "Unknown" },
  { name: "Barclays", ats: "workday", tenant: "barclays", wd: "wd3", site: "external_career_site_barclays", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Citi", ats: "workday", tenant: "citi", wd: "wd5", site: "2", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Vanguard", ats: "workday", tenant: "vanguard", wd: "wd5", site: "vanguard_external", everifyGuess: "Yes", sponsorsGuess: "Unknown" },
  // wd5 started returning 410 (tenant moved datacenters) — now wd115.
  { name: "Comcast", ats: "workday", tenant: "comcast", wd: "wd115", site: "Comcast_Careers", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Corteva", ats: "workday", tenant: "corteva", wd: "wd5", site: "Corteva", everifyGuess: "Yes", sponsorsGuess: "Unknown" },
  // More Delaware-local employers (Wilmington / Newark HQ) — incl. smaller ones.
  { name: "Solenis", ats: "workday", tenant: "solenis", wd: "wd1", site: "Solenis", everifyGuess: "Yes", sponsorsGuess: "Unknown" },
  { name: "W.L. Gore", ats: "workday", tenant: "johngore", wd: "wd1", site: "Careers", everifyGuess: "Yes", sponsorsGuess: "Unknown" },
  { name: "Navient", ats: "workday", tenant: "navient", wd: "wd1", site: "Navient_Jobs", everifyGuess: "Yes", sponsorsGuess: "Unknown" },
  // Big visa sponsors (tech + pharma) — strong for remote / sponsorship-seeking candidates.
  { name: "NVIDIA", ats: "workday", tenant: "nvidia", wd: "wd5", site: "NVIDIAExternalCareerSite", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Salesforce", ats: "workday", tenant: "salesforce", wd: "wd12", site: "External_Career_Site", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Adobe", ats: "workday", tenant: "adobe", wd: "wd5", site: "external_experienced", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Pfizer", ats: "workday", tenant: "pfizer", wd: "wd1", site: "PfizerCareers", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "GSK", ats: "workday", tenant: "gsk", wd: "wd5", site: "GSKCareers", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Cisco", ats: "workday", tenant: "cisco", wd: "wd5", site: "Cisco_Careers", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "PayPal", ats: "workday", tenant: "paypal", wd: "wd1", site: "jobs", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Workday Inc", ats: "workday", tenant: "workday", wd: "wd5", site: "Workday", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  // Found by grepping each careers page for an ATS hostname rather than guessing
  // a tenant — the method the backlog now mandates.
  { name: "S&P Global", ats: "workday", tenant: "spgi", wd: "wd5", site: "spgi_careers", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Nasdaq", ats: "workday", tenant: "nasdaq", wd: "wd1", site: "global_external_site", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Guardian Life", ats: "workday", tenant: "guardianlife", wd: "wd5", site: "guardian-life-careers", everifyGuess: "Yes", sponsorsGuess: "Unknown" },
  // Mastercard (Purchase NY HQ + NYC tech hub; 141 initial H-1B approvals
  // FY21–23, filed in NY). careers.mastercard.com is Phenom over this tenant.
  { name: "Mastercard", ats: "workday", tenant: "mastercard", wd: "wd1", site: "CorporateCareers", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  // Greenhouse employers (remote-friendly tech, strong sponsors) — different adapter, clean public API.
  { name: "Affirm", ats: "greenhouse", ghToken: "affirm", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Reddit", ats: "greenhouse", ghToken: "reddit", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Robinhood", ats: "greenhouse", ghToken: "robinhood", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Datadog", ats: "greenhouse", ghToken: "datadog", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Databricks", ats: "greenhouse", ghToken: "databricks", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "GitLab", ats: "greenhouse", ghToken: "gitlab", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Stripe", ats: "greenhouse", ghToken: "stripe", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Airbnb", ats: "greenhouse", ghToken: "airbnb", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Lyft", ats: "greenhouse", ghToken: "lyft", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Instacart", ats: "greenhouse", ghToken: "instacart", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Pinterest", ats: "greenhouse", ghToken: "pinterest", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Dropbox", ats: "greenhouse", ghToken: "dropbox", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Twilio", ats: "greenhouse", ghToken: "twilio", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Asana", ats: "greenhouse", ghToken: "asana", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Figma", ats: "greenhouse", ghToken: "figma", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Chime", ats: "greenhouse", ghToken: "chime", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Discord", ats: "greenhouse", ghToken: "discord", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "SoFi", ats: "greenhouse", ghToken: "sofi", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  // More high-sponsor tech (large new-grad / H-1B volume).
  { name: "Roblox", ats: "greenhouse", ghToken: "roblox", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Anthropic", ats: "greenhouse", ghToken: "anthropic", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Samsara", ats: "greenhouse", ghToken: "samsara", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Scale AI", ats: "greenhouse", ghToken: "scaleai", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Brex", ats: "greenhouse", ghToken: "brex", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Fivetran", ats: "greenhouse", ghToken: "fivetran", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Gusto", ats: "greenhouse", ghToken: "gusto", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Faire", ats: "greenhouse", ghToken: "faire", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Carta", ats: "greenhouse", ghToken: "carta", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Checkr", ats: "greenhouse", ghToken: "checkr", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Airtable", ats: "greenhouse", ghToken: "airtable", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  // NYC-metro employers (second-choice location). Every token below was probed
  // against the live board before being added — see the backlog's note on not
  // guessing ATS ids. Counts are NYC-metro roles at the time of adding.
  { name: "Point72", ats: "greenhouse", ghToken: "point72", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "MongoDB", ats: "greenhouse", ghToken: "mongodb", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Justworks", ats: "greenhouse", ghToken: "justworks", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Zocdoc", ats: "greenhouse", ghToken: "zocdoc", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Peloton", ats: "greenhouse", ghToken: "peloton", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Jump Trading", ats: "greenhouse", ghToken: "jumptrading", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Betterment", ats: "greenhouse", ghToken: "betterment", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Alloy", ats: "greenhouse", ghToken: "alloy", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "BetterHelp", ats: "greenhouse", ghToken: "betterhelp", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Squarespace", ats: "greenhouse", ghToken: "squarespace", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "IMC Trading", ats: "greenhouse", ghToken: "imc", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Cockroach Labs", ats: "greenhouse", ghToken: "cockroachlabs", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Yext", ats: "greenhouse", ghToken: "yext", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Attentive", ats: "greenhouse", ghToken: "attentive", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Klaviyo", ats: "greenhouse", ghToken: "klaviyo", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  // NYC trading firms with NY H-1B filings (USCIS FY21–23 initial approvals:
  // Tower 23, Virtu 13). Tokens read off their own careers pages' embed script.
  { name: "Tower Research Capital", ats: "greenhouse", ghToken: "towerresearchcapital", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Virtu Financial", ats: "greenhouse", ghToken: "virtu", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  // Ashby employers. The best-shaped source here: one call returns the board
  // WITH the plain-text JD and a parsed pay range, so these need no detail
  // fetch. Ramp and Harvey are NYC-heavy; the rest are strong sponsors.
  { name: "Ramp", ats: "ashby", ashbyToken: "ramp", everifyGuess: "Yes", sponsorsGuess: "Yes" },  // 109 NYC
  { name: "Harvey", ats: "ashby", ashbyToken: "harvey", everifyGuess: "Yes", sponsorsGuess: "Yes" },  // 92 NYC
  { name: "Decagon", ats: "ashby", ashbyToken: "decagon", everifyGuess: "Yes", sponsorsGuess: "Yes" },  // 24 NYC
  { name: "Warp", ats: "ashby", ashbyToken: "warp", everifyGuess: "Yes", sponsorsGuess: "Yes" },  // 19 NYC
  { name: "OpenAI", ats: "ashby", ashbyToken: "openai", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Notion", ats: "ashby", ashbyToken: "notion", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Perplexity", ats: "ashby", ashbyToken: "perplexity", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "ElevenLabs", ats: "ashby", ashbyToken: "elevenlabs", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Sierra", ats: "ashby", ashbyToken: "sierra", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Vanta", ats: "ashby", ashbyToken: "vanta", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Linear", ats: "ashby", ashbyToken: "linear", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  // Moved off Greenhouse (its board now 404s). thoughtworks.com/careers reads
  // /rest/careersv2/jobs, whose ids all match this Ashby board (52 of 52, 2026-12-16).
  { name: "Thoughtworks", ats: "ashby", ashbyToken: "thoughtworks", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  // Cursor removed 2026-12-16: its Ashby board 404s and cursor.com/careers lists
  // no open roles ("Cursor is now Grok Build"). Re-add from that page if it hires again.
  // SmartRecruiters employers. Global boards, so the adapter asks for country=us
  // server-side (Experian: 434 roles worldwide, 37 in the US).
  { name: "Experian", ats: "smartrecruiters", srCompany: "Experian", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "NielsenIQ", ats: "smartrecruiters", srCompany: "NielsenIQ", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "Bosch", ats: "smartrecruiters", srCompany: "BoschGroup", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  // Nielsen (NYC HQ; 55 initial H-1B approvals, NY) — not the same board as NielsenIQ.
  { name: "Nielsen", ats: "smartrecruiters", srCompany: "TheNielsenCompany", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  // ------------------------------------------------------------------------
  // NYC employers with a real H-1B record whose careers sites are their own
  // (no shared ATS). One small adapter each; all read a public, robots-allowed
  // listing with a plain GET.
  // Bloomberg — 358 initial H-1B approvals FY21–23, all filed in NY: the single
  // largest NYC new-grad SWE sponsor that was missing. Avature portal.
  { name: "Bloomberg", ats: "avature", avatureUrl: "https://bloomberg.avature.net/careers", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  // Jane Street — 45 approvals (NY). The open-roles page's own static JSON feed.
  { name: "Jane Street", ats: "janestreet", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  // Etsy (Brooklyn HQ; 18 approvals, NY) — a Clinch site, same adapter as Columbia.
  { name: "Etsy", ats: "clinch", clinchHost: "careers.etsy.com", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  // Amazon — 998 initial approvals under AMAZON DEVELOPMENT CENTER US (VA|WA|NY).
  // amazon.jobs' public search JSON, filtered server-side to New York City.
  { name: "Amazon", ats: "amazon", amazonCity: "New York", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  // Lever employers (clean public API; description inline).
  { name: "Spotify", ats: "lever", leverToken: "spotify", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  // Oracle Cloud Candidate Experience — JPMorgan Chase (Wilmington DE is a major
  // Chase hub; top referral channel). Two public CE sites host different brands/
  // req sets, so both are polled; global results are trimmed by the location filter.
  { name: "JPMorgan Chase", ats: "oracle", oracleHost: "jpmc.fa.oraclecloud.com", oracleSite: "CX_1001", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "JPMorgan Chase", ats: "oracle", oracleHost: "jpmc.fa.oraclecloud.com", oracleSite: "CX_1002", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  // Nemours Children's Health — cap-exempt nonprofit with a Wilmington DE hospital
  // (duPont). Also Oracle CE, so it reuses the JPMC adapter: no new code. NOTE the
  // careers site is Oracle, not Workday — the earlier "Workday 422" was a wrong
  // tenant guess, not a session/cookie problem.
  { name: "Nemours", ats: "oracle", oracleHost: "epyz.fa.us2.oraclecloud.com", oracleSite: "CX_1", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  // NYC-metro banks on Oracle CE (same adapter as JPMC).
  { name: "American Express", ats: "oracle", oracleHost: "egug.fa.us2.oraclecloud.com", oracleSite: "CX_1", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  { name: "BNY", ats: "oracle", oracleHost: "eofe.fa.us2.oraclecloud.com", oracleSite: "bny-careers", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  // PageUp — University of Delaware. Cap-exempt (a university), Newark DE, and
  // the single highest-value employer on this list for the H-1B lottery problem.
  // It needs the browser-driven adapter: UD fronts PageUp with an AWS WAF
  // challenge that answers a plain fetch with a 202 + JS proof-of-work page.
  { name: "University of Delaware", ats: "pageup", pageupUrl: "https://careers.udel.edu/en-us/listing/", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  // ------------------------------------------------------------------------
  // MORE CAP-EXEMPT EMPLOYERS (universities, university hospitals, nonprofit
  // research orgs). These skip the H-1B lottery entirely — the single highest-
  // value property on this list, so select.ts ranks them second only to
  // Delaware-local roles. Every id below was found by grepping the employer's
  // OWN careers page for an ATS hostname and then probing the real API for a
  // 200 with job data; none were guessed (see the backlog's "Workday 422"
  // lesson). Ordered DE/Philadelphia first, then NYC metro.
  //
  // Cap-exempt on Workday — config-only, no new code.
  { name: "Jefferson Health", ats: "workday", tenant: "jeffersonhealth", wd: "wd5", site: "ThomasJeffersonExternal", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  { name: "Children's Hospital of Philadelphia", ats: "workday", tenant: "chop", wd: "wd108", site: "CHOPExternalCareers", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  { name: "Memorial Sloan Kettering", ats: "workday", tenant: "msk", wd: "wd108", site: "MSKCC_Careers_Primary", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  { name: "Montefiore", ats: "workday", tenant: "montefiore", wd: "wd12", site: "MMC", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  { name: "Cornell University", ats: "workday", tenant: "cornell", wd: "wd1", site: "CornellCareerPage", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  // Simons Foundation / Flatiron Institute — NYC nonprofit research org.
  { name: "Simons Foundation", ats: "workday", tenant: "simonsfoundation", wd: "wd1", site: "simonsfoundationcareers", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  // University of Pennsylvania — Workday, but on the SHARED myworkdaysite host,
  // where the public URL is /recruiting/{tenant}/{site} instead of /{site}.
  // `wdHost` covers that; the CXS API path is identical, so no new adapter.
  { name: "University of Pennsylvania", ats: "workday", wdHost: "wd1.myworkdaysite.com", tenant: "upenn", site: "careers-at-penn", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  // Cap-exempt on Oracle Cloud CE — same adapter as JPMC / Nemours.
  { name: "Northwell Health", ats: "oracle", oracleHost: "eppr.fa.us2.oraclecloud.com", oracleSite: "CX_2", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  { name: "Mount Sinai", ats: "oracle", oracleHost: "ejis.fa.us6.oraclecloud.com", oracleSite: "CX", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  // Three Philly / South Jersey schools that left PageUp in 2026-09..12; their old
  // listing URLs redirect to the new boards. Clinch cuts long slugs off before
  // the state (or puts a second campus after it), and Swarthmore's Workday labels
  // every role "Swarthmore College", so each needs the hint to place such a role.
  { name: "Drexel University", ats: "clinch", clinchHost: "careers.drexel.edu", locationHint: "Philadelphia, PA", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  { name: "Rowan University", ats: "clinch", clinchHost: "jobs.rowan.edu", locationHint: "Glassboro, NJ", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  { name: "Swarthmore College", ats: "workday", tenant: "swarthmore", wd: "wd108", site: "External", locationHint: "Swarthmore, PA", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  // Seton Hall is not here on purpose: it moved to Clinch too, but its
  // jobs.shu.edu/robots.txt disallows every path for every bot. Re-check that
  // file before adding it back (clinchHost "jobs.shu.edu", hint "South Orange, NJ").
  // Cap-exempt on PeopleAdmin (the dominant higher-ed ATS) — public Atom feed,
  // JD inline, no key. Rutgers is the only one of these that publishes
  // pa:city/pa:state; the rest get their campus city from `paLocation` so the
  // location filter (and the Delaware wide-net check) has something to read.
  { name: "Rutgers University", ats: "peopleadmin", paHost: "jobs.rutgers.edu", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  { name: "Villanova University", ats: "peopleadmin", paHost: "jobs.villanova.edu", paLocation: "Villanova, PA", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  { name: "Delaware Technical Community College", ats: "peopleadmin", paHost: "dtcc.peopleadmin.com", paLocation: "Dover, DE", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  { name: "Fordham University", ats: "peopleadmin", paHost: "careers.fordham.edu", paLocation: "Bronx, NY", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  { name: "Hofstra University", ats: "peopleadmin", paHost: "hofstra.peopleadmin.com", paLocation: "Hempstead, NY", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  // ------------------------------------------------------------------------
  // NYC-METRO CAP-EXEMPT EXPANSION (2026-12-02). Same rule as above: every id
  // was read off the employer's own careers page and probed for a 200 with
  // real jobs before it was written here. `locationHint` covers the boards
  // that label a role by building or campus instead of a city.
  //
  // On Workday / Oracle CE — config only.
  { name: "NewYork-Presbyterian", ats: "workday", tenant: "nyp", wd: "wd1", site: "nypcareers", locationHint: "New York, NY", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  { name: "Hospital for Special Surgery", ats: "workday", tenant: "hss", wd: "wd1", site: "HSS_Careers", locationHint: "New York, NY", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  { name: "NJIT", ats: "workday", tenant: "njit", wd: "wd108", site: "NJIT_Careers", locationHint: "Newark, NJ", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  { name: "Stevens Institute of Technology", ats: "workday", tenant: "stevens", wd: "wd5", site: "External", locationHint: "Hoboken, NJ", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  { name: "Brookhaven National Laboratory", ats: "workday", tenant: "bnl", wd: "wd1", site: "Externa", locationHint: "Upton, NY", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  { name: "Cold Spring Harbor Laboratory", ats: "workday", tenant: "cshl", wd: "wd12", site: "CSHL", locationHint: "Cold Spring Harbor, NY", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  // SUNY Downstate (Brooklyn) left PageUp for Oracle CE — jobs.downstate.edu is a vanity host.
  { name: "SUNY Downstate", ats: "oracle", oracleHost: "ibqujb.fa.ocs.oraclecloud.com", oracleSite: "CX_1", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  // Jibe (iCIMS-owned front end) — the SPA's own public /api/jobs JSON, JD inline.
  { name: "Rockefeller University", ats: "jibe", jibeHost: "careers.rockefeller.edu", locationHint: "New York, NY", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  { name: "Albert Einstein College of Medicine", ats: "jibe", jibeHost: "careers.einsteinmed.edu", locationHint: "Bronx, NY", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  // iCIMS classic portals — the public /sitemap.xml lists every req; the job
  // page's JSON-LD gives the JD and real city on enrichment.
  { name: "New York University", ats: "icims", icimsHost: "uscareers-nyu.icims.com", locationHint: "New York, NY", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  { name: "Hackensack Meridian Health", ats: "icims", icimsHost: "careers-hackensackmeridianhealth.icims.com", locationHint: "New Jersey", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  { name: "Princeton University", ats: "icims", icimsHost: "main-princeton.icims.com", locationHint: "Princeton, NJ", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  // Clinch career sites — server-rendered listing + sitemap dates. Columbia was
  // a dead end in Sept (an SPA with no job links); it has since moved to Clinch.
  { name: "Columbia University", ats: "clinch", clinchHost: "opportunities.columbia.edu", locationHint: "New York, NY", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  { name: "Teachers College, Columbia University", ats: "clinch", clinchHost: "employment.tc.columbia.edu", locationHint: "New York, NY", everifyGuess: "Unknown", sponsorsGuess: "Unknown", capExempt: true },
  //
  // Incyte (Wilmington DE) — the Jibe site that the old iCIMS stub could not
  // read. Jibe's own /api/jobs JSON reads it fine.
  { name: "Incyte", ats: "jibe", jibeHost: "careers.incyte.com", everifyGuess: "Yes", sponsorsGuess: "Yes" },
  // Community-maintained GitHub new-grad lists. These are AGGREGATORS, not
  // employers: `name` is only a label for logs/alerts, and every row carries its
  // own company. Deliberately last in this array — dedupe() keeps the first copy
  // of a duplicated application URL, and a direct ATS source is worth more than a
  // list row (only the direct one has a JD-detail path for sponsorship + salary).
  // Fetched from raw.githubusercontent.com; the `dev` branch is where these repos
  // keep the machine-readable file that generates their README.
  { name: "SimplifyJobs list", ats: "githublist", listFormat: "simplify-json", listUrl: "https://raw.githubusercontent.com/SimplifyJobs/New-Grad-Positions/dev/.github/scripts/listings.json", everifyGuess: "Unknown", sponsorsGuess: "Unknown" },
  { name: "vanshb03 New-Grad-2027 list", ats: "githublist", listFormat: "simplify-json", listUrl: "https://raw.githubusercontent.com/vanshb03/New-Grad-2027/dev/.github/scripts/listings.json", everifyGuess: "Unknown", sponsorsGuess: "Unknown" },
  { name: "Zapply New-Grad-2027 list", ats: "githublist", listFormat: "zapply-md", listUrl: "https://raw.githubusercontent.com/zapplyjobs/New-Grad-Jobs-2027/main/README.md", everifyGuess: "Unknown", sponsorsGuess: "Unknown" },
  // Rejected: jobright-ai/Daily-H1B-Jobs-In-Tech. Its README table parses fine, but
  // the repo has been dead since 2026-05-06 — every row is months stale, so it would
  // add ~1,300 expired rows and no new signal. Re-evaluate if it resumes updating.
  //
  // The long tail: Indeed / ZipRecruiter rows scraped by scripts/jobspy_scrape.py
  // into $JOBSPY_FILE before the Node run. Another aggregator (each row names its
  // own employer), and the only source here that reaches small/mid employers with
  // no ATS board of their own — which is most of Delaware. LAST in the array for
  // the same reason as the lists above, and it matters more here: Indeed rows
  // carry the employer's real ATS URL, so they collapse against a direct
  // adapter's copy and the direct one (configured earlier) wins. Takes no config
  // — no file, no rows, never a failure.
  { name: "JobSpy", ats: "jobspy", everifyGuess: "Unknown", sponsorsGuess: "Unknown" },
  //
  // The boards that cannot be read at all: Handshake (school SSO), LinkedIn,
  // ZipRecruiter, Glassdoor and the Cloudflare-guarded half of Indeed. Each one
  // will happily EMAIL its matches if you save a search with alerts on, so this
  // source reads those alert emails over IMAP rather than fighting the front
  // door. Another aggregator (each row names its own employer — or the alert
  // source, when the email doesn't say), and LAST for the same dedup reason as
  // the lists above: a direct adapter's copy of a req has a real JD and wins.
  // Takes no config here — ALERT_INBOX_* in the environment, or one skip line.
  { name: "Email alerts", ats: "emailalerts", everifyGuess: "Unknown", sponsorsGuess: "Unknown" },
];

// Keep the four existing searches and rotate one specialist term per tenant.
// Neither a slow tenant nor a delayed schedule should double the request load.
const CORE_TERMS = ["software engineer", "data engineer", "data scientist", "analyst"];
const SPECIALIST_TERMS = [
  "forward deployed", "integration engineer", "implementation engineer",
  "product engineer", "internal tools", "sdet", "qa automation",
  "test automation", "backend engineer", "full stack", "solutions engineer",
];
const ENGINEERING_TITLES = [
  ...SPECIALIST_TERMS, "forward-deployed", "fde", "fdse", "customer engineer",
  "deployment engineer", "full-stack", "fullstack", "internal tooling",
  "integrations engineer", "software development engineer in test",
];

export function searchTermsForRun(run: number, source: string): string[] {
  const offset = [...source].reduce((n, c) => n + c.charCodeAt(0), 0);
  const term = SPECIALIST_TERMS[(run + offset) % SPECIALIST_TERMS.length];
  return [...CORE_TERMS, term];
}

export interface MatchFilters {
  includeKeywords: string[]; // title must contain at least one (substring)
  excludeKeywords: string[]; // title must contain none (whole-word)
  allowLocations: string[]; // location must contain one (substring); empty = allow all
  blockLocations: string[]; // reject if location contains any of these (foreign regions)
}

// Whole-word title excludes shared by both nets: hospital imaging and
// food-service roles that the wide "technologist" / "associate" includes drag in.
const CLINICAL_SUPPORT_EXCLUDES = [
  "radiology", "radiologic", "ultrasound", "sonographer", "mri", "ct", "x ray",
  "nuclear medicine", "catering", "food service",
];

// Postdocs need a PhD; Ray has an MS. 74 postdoc postings (70 distinct titles)
// reached monitor_seen_jobs by 2026-12-16 through the "researcher" / "associate"
// / "scientist" includes, and each one cost an LLM call to reject (or, with no
// verdict, went out as an alert). Whole-word, so every ASCII spelling is listed;
// a Unicode-hyphen spelling ("Post‑doctoral") falls through to the LLM, which is
// told a PhD role is not open to him, and to titleLooksSenior in select.ts.
const POSTDOC_EXCLUDES = [
  "postdoc", "postdocs", "postdoctoral", "postdoctorate",
  "post-doc", "post-doctoral", "post-doctorate",
  "post doc", "post doctoral", "post doctorate",
];

// Tune these to taste — all one-line edits.
//
// Since the LLM stage (src/llm.ts) landed, this is a WIDE pre-filter, not the
// filter. Its only job is to get plausible roles in front of Claude cheaply;
// Claude then decides what is actually open to a new MS grad. So the seniority
// excludes are gone — they were killing Capital One's "Senior Associate", bank
// "Associate" and similar early-career tiers — and the include list now covers
// the names employers give new-grad roles: programs, rotations, "Graduate",
// "Applied Scientist", "2027 Analyst Program".
export const FILTERS: MatchFilters = {
  includeKeywords: [
    ...ENGINEERING_TITLES,
    // MS-CS core.
    "software engineer",
    "software developer",
    "data engineer",
    "data scientist",
    "machine learning",
    "ml engineer",
    "backend engineer",
    "full stack",
    "fullstack",
    "analytics engineer",
    "data analyst",
    "business analyst",
    "business intelligence",
    "quantitative analyst",
    "risk analyst",
    "credit analyst",
    // Wide net for the new-grad titles no keyword list can enumerate.
    // "engineer" and "scientist" are bare on purpose: the non-software
    // disciplines they drag in are cut by the excludes below, so the LLM never
    // pays to reject them.
    "engineer",
    "developer",
    "analyst",
    "analytics",
    "scientist",
    "researcher",
    "associate",
    "graduate",
    "program",
    "rotational",
    "early career",
    "new grad",
    "university",
    "technologist",
  ],
  // Whole-word excludes, now only two kinds:
  //  1. unmistakably executive titles — no JD makes these a new-grad fit;
  //  2. the disciplines the wide includes drag in. Non-software engineering
  //     (DuPont/Corteva/Solenis/Bosch are full of it) and clinical roles
  //     (ChristianaCare/Nemours) are far cheaper to cut with a regex than to
  //     pay Claude to reject a few hundred of them a day.
  excludeKeywords: [
    "principal", "director", "vp", "head", "chief", "president", "svp", "evp",
    "mechanical", "chemical", "civil", "electrical", "industrial", "manufacturing",
    "structural", "hvac", "maintenance", "packaging", "polymer", "plant",
    "facilities", "aerospace", "automotive", "technician", "machinist", "welder",
    "rn", "nurse", "nursing", "physician", "pharmacist", "therapist", "dental",
    // Imaging and food-service tiers the hospital boards (Hackensack
    // Meridian, NYP) put through "technologist" and "associate" — two thirds of
    // Hackensack's would-alert list on the 2026-12-02 dry run.
    ...CLINICAL_SUPPORT_EXCLUDES,
    ...POSTDOC_EXCLUDES,
  ],
  // ALL US: empty allow-list = accept anything not blocked below (max first-job
  // reach). To re-narrow to Delaware, set this back to
  // ["delaware","wilmington","newark","philadelphia","remote"].
  allowLocations: [],
  // Reject foreign roles even if tagged "remote" (e.g. "Remote, India"). Country/
  // region names only — US-state-ambiguous names (Georgia, Jersey) are omitted.
  blockLocations: [
    "india", "canada", "united kingdom", "ireland", "germany", "france", "spain",
    "italy", "netherlands", "poland", "romania", "ukraine", "portugal", "sweden",
    "switzerland", "belgium", "austria", "denmark", "norway", "finland", "czech",
    "hungary", "greece", "turkey", "israel", "united arab emirates", "dubai", "saudi",
    "qatar", "egypt", "south africa", "nigeria", "kenya", "argentina", "chile",
    "colombia", "peru", "mexico", "brazil", "costa rica", "panama", "south korea",
    "korea", "japan", "china", "taiwan", "hong kong", "malaysia", "indonesia",
    "thailand", "vietnam", "philippines", "singapore", "australia", "new zealand",
    "pakistan", "bangladesh", "sri lanka", "luxembourg", "scotland", "wales", "england",
    "emea", "apac", "latam", "europe", "middle east", "latin america",
    ", uk", "u.k.", ", on", ", bc", // common foreign abbreviations (comma-prefixed = safe)
    // "Remote in UK" slipped through: isUSLocation() treats any "remote" as a US
    // signal, and the comma-prefixed ", uk" above can't see this phrasing. Caught
    // in the community-list dry run — these forms are unambiguous, so block them.
    "in uk", "in the uk", "uk remote", "remote - uk",
    // offshore tech hubs that often appear WITHOUT a country name (unambiguous — no
    // sizeable US city shares these names):
    "hyderabad", "bangalore", "bengaluru", "pune", "chennai", "mumbai", "gurgaon",
    "gurugram", "noida", "telangana", "karnataka", "kolkata", "bucharest", "krakow",
    "wroclaw", "gdansk", "sao paulo", "são paulo", "toronto", "vancouver", "montreal",
    "tel aviv", "sydney", "melbourne", "tokyo", "beijing", "shanghai", "shenzhen",
    "manila", "cebu", "ho chi minh", "hanoi", "jakarta", "kuala lumpur", "bangkok",
    "seoul", "taipei", "guadalajara",
  ],
};

// Roles physically in the target regions — greater NYC first, Delaware/Philly
// as the backup — get a WIDER net (broader role types + senior titles are worth
// seeing there); everywhere else stays strict/entry-level. Selection is by the
// role's LOCATION (see index.filtersFor), not the company — so a NYC-HQ
// company's out-of-state roles still use the strict filter.
export const LOCAL_FILTERS: MatchFilters = {
  includeKeywords: [
    ...ENGINEERING_TITLES,
    "software engineer", "software developer", "developer", "data engineer",
    "data scientist", "machine learning", "analyst", "analytics",
    "business intelligence", "reporting", "insights",
    // Same new-grad vocabulary as FILTERS — these are the target regions, so
    // this must never be the narrower of the two nets.
    "associate", "graduate", "program", "rotational", "early career", "new grad",
    "researcher", "scientist", "technologist",
  ],
  // Exclude executive titles (Senior/Lead/Manager/etc. are allowed here) and
  // clinical roles — the net is wide enough to pull hospital jobs from
  // ChristianaCare/Nemours/Mount Sinai (e.g. "… Analyst (RN Required)"). "clinical" is left
  // out on purpose: "Clinical Data Analyst" is a legit data role.
  excludeKeywords: [
    "director", "vp", "head of", "chief", "president", "svp", "evp",
    "rn", "nurse", "nursing", "physician", "pharmacist", "therapist",
    ...CLINICAL_SUPPORT_EXCLUDES,
    ...POSTDOC_EXCLUDES,
  ],
  allowLocations: FILTERS.allowLocations,
  blockLocations: FILTERS.blockLocations,
};
