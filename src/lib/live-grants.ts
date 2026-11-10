import type { Grant } from "./grants";

/** Official sources are refreshed by the scheduled job every 4 hours. */
export const REFRESH_MS = 4 * 60 * 60 * 1000;
export interface OfficialHit { id: string; title: string; agency?: string; agencyName?: string; agencyCode?: string; number?: string; oppStatus: string; openDate?: string; closeDate?: string }
type OfficialDetail = { synopsis?: Record<string, unknown>; forecast?: Record<string, unknown> };

export function plainText(value: unknown): string {
  return String(value ?? "").replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
}

export function officialDate(value: unknown): string | undefined {
  const s = String(value ?? "");
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  const us = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(s);
  const date = iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : us ? `${us[3]}-${us[1]}-${us[2]}` : "";
  if (!date || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) return undefined;
  return date;
}

// Word-boundary patterns, tuned to avoid common false matches in long official texts:
// "deployment" (employ), "machine learning" (learning), "data migration", Horizon Europe's standard
// "gender dimension" paragraph, and generic "technology"/"universities" wording in research calls.
const MISSION_PATTERNS: [string, RegExp][] = [
  ["Refugee Support", /\brefugees?\b|\bdisplaced\b|\basylum\b|(?<!data |cloud |database |workload )\bmigra(nt|nts|tion)\b|third[- ]country nationals?|\bnewcomers?\b|\bresettle|geflüchtet|flüchtling|asylbewerb|asylsuchend|zugewandert|zuwanderung/],
  ["Education", /\beducation(al)?\b|\bschools?\b|\bteach(er|ers|ing)\b|\bstudents?\b|\blearners?\b|\bcurricul|\bscholarships?\b|\badult learning\b|\blifelong learning\b|\bonline learning\b|\blearning (gaps?|outcomes?|environments?|loss|poverty|opportunit\w+|pathways?)\b|(?<!ab)bildung|hochschul|lehrkräfte|lernende|studierende|\bschul(e|en)\b/],
  ["Digital Literacy", /digital skills?|digital literacy|computer literacy|digital inclusion|\be-?skills\b|digital competenc|media literacy|coding skills|digitale[nrms]? (kompetenz|bildung|teilhabe)|medienkompetenz/],
  ["Workforce Development", /\bworkforce\b|\bemploy(ment|ability)\b|\bunemploy|\bjob(s| training| seekers?)\b|\bvocational\b|\bapprentice|\bupskill|\breskill|labou?r market|weiterbildung|beschäftigung|arbeitsmarkt|fachkräfte|qualifizierung/],
  ["Women’s Empowerment", /\bwomen\b|\bgirls?\b|gender equality|gender-based|gender gap|\bfemale (entrepreneurs|founders|students|workers)|\bfrauen|mädchen|gleichstellung/],
  ["AI & Technology", /artificial intelligence|\bai\b|machine learning|\bedtech\b|educational technolog|künstliche intelligenz|\bki\b/],
  ["Economic Inclusion", /economic inclusion|social inclusion|economic empowerment|financial inclusion|\bpoverty\b|\blivelihoods?\b|social entrepreneur|\bmarginali[sz]ed\b|soziale teilhabe|\barmut|benachteiligt/],
];

// Long official texts end in generic boilerplate (budgets, standard conditions), so only the
// opening of the summary is used for tagging.
const TAG_WINDOW = 1200;

// Calls whose title shows a different context, where mission words mean something else:
// researcher fellowships mention "teaching" and "employability" of PhD researchers; border and
// policing calls mention migrants as a security matter, not as people to support.
const CONTEXT_EXCLUSIONS: [RegExp, string[]][] = [
  [/\b(msca|marie sk|doctoral|postdoctoral|fellowships?|erc|research careers?|researchers?)\b/, ["Education", "Workforce Development"]],
  // U.S. medical/scientific research training (NIH "R25"/"K07" awards, graduate STEM research programmes).
  [/\b(research education|research service award|career award|clinical|biomedical|graduate education|postbaccalaureate|[krt]\d\d)\b/, ["Education", "Workforce Development"]],
  [/\b(borders?|policing|police|law enforcement|crime|criminal|smuggling|security|grenz\w*|polizei|sicherheit)\b/, ["Refugee Support"]],
];

const AI_PEOPLE_CONTEXT = /\b(education\w*|learn(ing|ers?)|teach\w*|students?|schools?|skills?|upskill\w*|reskill\w*|literacy|training|curricul\w*|workforce|inclusion|inclusive|citizens?|refugees?|migrants?|women|youth|bildung|lernende|kompetenz\w*|weiterbildung)\b/;

const clean = (text: string) => text.toLowerCase()
  // Horizon Europe's standard paragraph on gender analysis appears in almost every call.
  .replace(/integration of the gender dimension[^.]*\./g, " ");
const hits = (re: RegExp, text: string) => [...text.matchAll(new RegExp(re.source, "g"))].map((m) => m[0]);

/**
 * Which words triggered each mission tag. A mission is tagged when it appears in the title, in the
 * programme's stated purpose (`extra`), or at least twice in the opening of the summary — a single
 * passing mention in a long call text (e.g. "education" in a cybersecurity call) is not enough.
 */
export function explainMissions(title: string, summary = "", extra = ""): Record<string, string[]> {
  const t = clean(title), body = clean(summary.slice(0, TAG_WINDOW)), x = clean(extra);
  const out: Record<string, string[]> = {};
  const excluded = new Set(CONTEXT_EXCLUSIONS.filter(([re]) => re.test(t)).flatMap(([, tags]) => tags));
  for (const [tag, re] of MISSION_PATTERNS) {
    if (excluded.has(tag)) continue;
    const inTitle = hits(re, t), inBody = hits(re, body), inExtra = hits(re, x);
    if (inTitle.length || inExtra.length || inBody.length >= 2) out[tag] = [...inTitle, ...inExtra, ...inBody];
  }
  // For Kiron, "AI & Technology" means AI in learning, skills or society — not AI industry research.
  const aiContext = `${t} ${body} ${x}`.replace(/\b(machine|deep|reinforcement|federated|quantum machine) learning\b|\b(model|ai) training\b|\btrain(ing|ed)?( and (development|deployment|evaluation))? (of )?(the |large |ai |foundation |language )*models?\b|\btraining data\b/g, " ");
  if (out["AI & Technology"] && !AI_PEOPLE_CONTEXT.test(aiContext)) delete out["AI & Technology"];
  return out;
}

/** Mission tags are keyword-inferred from official text; they are hints, not eligibility criteria. */
export function inferMissions(title: string, summary = "", extra = ""): string[] {
  return Object.keys(explainMissions(title, summary, extra));
}

export function mapOfficialGrant(hit: OfficialHit, detail: OfficialDetail, fetchedAt: string): Grant {
  const forecast = hit.oppStatus === "forecasted";
  const info = (forecast ? detail.forecast : detail.synopsis) ?? {};
  // Search openDate is the notice posting date for forecasts, NOT the expected opening.
  const opensOn = forecast ? officialDate(info.estSynopsisPostingDateStr) : officialDate(info.postingDateStr) ?? officialDate(hit.openDate);
  const deadline = (forecast ? officialDate(info.estApplicationResponseDateStr) : officialDate(info.responseDateStr) ?? officialDate(hit.closeDate)) ?? "Not announced";
  const description = plainText(info.synopsisDesc ?? info.forecastDesc);
  const rawAmount = info.awardCeiling;
  const amountKnown = rawAmount !== undefined && rawAmount !== null && rawAmount !== "" && Number.isFinite(Number(rawAmount));
  const today = fetchedAt.slice(0, 10);
  const status = forecast ? "Upcoming" : deadline !== "Not announced" && deadline < today ? "Closed" : opensOn && opensOn > today ? "Upcoming" : "Open";
  return {
    id: `gov-${hit.id}`, name: plainText(hit.title), funder: plainText(hit.agency ?? hit.agencyName ?? hit.agencyCode) || "U.S. federal agency", region: "North America",
    missions: inferMissions(hit.title, description), type: "Government",
    amount: amountKnown ? Number(rawAmount) : 0, amountKnown, currency: "USD", status, deadline,
    url: `https://www.grants.gov/search-results-detail/${encodeURIComponent(hit.id)}`,
    eligibility: plainText(info.applicantEligibilityDesc) || "See official notice for applicant and geographic eligibility.",
    source: "official", opensOn, openingEstimated: forecast, fetchedAt, description,
  };
}

export interface OpeningWatch { status: string; startedAt: string }
export function hasOpened(g: Grant, watch: OpeningWatch): boolean {
  return watch.status === "Upcoming" && g.source !== "demo" && g.status === "Open";
}

export function openingCalendar(g: Grant): string | null {
  if (g.source === "demo" || g.status !== "Upcoming" || !g.opensOn || !officialDate(g.opensOn)) return null;
  const escape = (s: string) => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/;/g, "\\;").replace(/,/g, "\\,");
  const day = g.opensOn.replace(/-/g, "");
  const end = new Date(`${g.opensOn}T00:00:00Z`); end.setUTCDate(end.getUTCDate() + 1);
  const summary = `${g.openingEstimated ? "Expected opening" : "Grant opens"}: ${g.name}`;
  const description = `${g.funder}\n${g.openingEstimated ? "Estimated date; confirm on the official source. Calendar files do not update automatically." : "Confirm opening and eligibility on the official source."}\n${g.url}`;
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//GrantMatch//Opening Reminders//EN", "BEGIN:VEVENT", `UID:${escape(g.id)}-opening@grantmatch`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")}`, `DTSTART;VALUE=DATE:${day}`, `DTEND;VALUE=DATE:${end.toISOString().slice(0, 10).replace(/-/g, "")}`, `SUMMARY:${escape(summary)}`, `DESCRIPTION:${escape(description)}`, `URL:${g.url}`, "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-P1D", `DESCRIPTION:${escape(summary)}`, "END:VALARM", "END:VEVENT", "END:VCALENDAR"];
  // RFC 5545: fold long content lines at 75 UTF-8 octets.
  return lines.map((line) => { let out = "", bytes = 0; for (const char of line) { const size = new TextEncoder().encode(char).length; if (bytes + size > 75) { out += "\r\n "; bytes = 1; } out += char; bytes += size; } return out; }).join("\r\n") + "\r\n";
}