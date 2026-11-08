// EU Funding & Tenders Portal (SEDIA search API). Free and public; the "SEDIA" key is the portal's own public key.
// Covers Horizon Europe, Erasmus+, AMIF, ESF+, CERV, Digital Europe, Global Europe (NDICI) and more.
// Organisations in Germany and other EU Member States are eligible for most of these calls.
import type { Grant } from "../grants";
import { inferMissions, officialDate, plainText } from "../live-grants";

export const EU_API = "https://api.tech.ec.europa.eu/search-api/prod/rest/search";
const PORTAL = "https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities";

// Status facet codes used by the portal.
export const EU_FORTHCOMING = "31094501";
export const EU_OPEN = "31094502";

// 1 = calls for proposals (grant topics), 2 = tenders and external-action calls, 8 = cascade funding.
// Type 2 also holds procurement tenders, which are filtered out in mapEuResult.
const QUERY = { bool: { must: [{ terms: { type: ["1", "2", "8"] } }, { terms: { status: [EU_FORTHCOMING, EU_OPEN] } }] } };

const PROGRAMMES: Record<string, string> = {
  "43108390": "Horizon Europe", "43152860": "Digital Europe", "43353764": "Erasmus+", "43251814": "Creative Europe",
  "43251589": "Citizens, Equality, Rights and Values (CERV)", "43252405": "LIFE", "43332642": "EU4Health",
  "43254019": "European Social Fund+ (ESF+)", "43254037": "European Solidarity Corps",
  "43251447": "Asylum, Migration and Integration Fund (AMIF)", "43252386": "Justice", "45876777": "Global Europe (NDICI)",
  "111111": "Global Europe (NDICI)", "43252476": "Single Market Programme", "43251567": "Connecting Europe Facility",
  "43089234": "Innovation Fund", "44416173": "Interregional Innovation Investments", "43253706": "Technical Support Instrument",
  "43298203": "Union Civil Protection Mechanism", "43252368": "Internal Security Fund", "43637601": "Pilot Projects & Preparatory Actions",
};
const GLOBAL_PROGRAMMES = new Set(["45876777", "111111"]);
// Programme purpose, added to the text used for mission tags (a call's own wording may not repeat it).
const PROGRAMME_HINTS: Record<string, string> = {
  "Erasmus+": "education", "European Social Fund+ (ESF+)": "employment social inclusion",
  "Asylum, Migration and Integration Fund (AMIF)": "migration", "European Solidarity Corps": "social inclusion",
};

type Meta = Record<string, unknown[] | undefined>;
export interface EuResult { metadata?: Meta; content?: string; url?: string; reference?: string }
export interface EuPage { results?: EuResult[]; totalResults?: number }

const first = (m: Meta, key: string): string => {
  const v = m[key];
  return Array.isArray(v) && v.length ? String(v[0] ?? "") : "";
};
const all = (m: Meta, key: string): string[] => (Array.isArray(m[key]) ? (m[key] as unknown[]).map(String) : []);
const parseJson = <T,>(s: string): T | undefined => { try { return s ? (JSON.parse(s) as T) : undefined; } catch { return undefined; } };
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

interface EuAction { types?: { typeOfAction?: string }[]; deadlineDates?: string[]; plannedOpeningDate?: string }
interface EuBudgetEntry { action?: string; maxContribution?: number | string; minContribution?: number | string; plannedOpeningDate?: string; deadlineDates?: string[] }

/** The next deadline on or after today; otherwise the latest one. Two-stage calls list several. */
export function pickDeadline(dates: string[], today: string): string | undefined {
  const valid = dates.map(officialDate).filter((d): d is string => !!d).sort();
  return valid.find((d) => d >= today) ?? valid[valid.length - 1];
}

export function mapEuResult(r: EuResult, fetchedAt: string): Grant | null {
  const m = r.metadata ?? {};
  const identifier = first(m, "identifier") || first(m, "reference") || r.reference || "";
  const title = plainText(first(m, "title") || r.content || "");
  if (!identifier || !title) return null;

  const type = first(m, "type");
  const description = plainText(first(m, "descriptionByte") || first(m, "description"));
  const actions = parseJson<EuAction[]>(first(m, "actions")) ?? [];
  const typesOfAction = [...all(m, "typesOfAction"), ...actions.flatMap((a) => (a.types ?? []).map((t) => t.typeOfAction ?? ""))].join(" ");
  // Type 2 mixes grants with procurement; keep only records that read as grant calls.
  if (type === "2" && !/call for proposals|grant|subvention|financial support to third parties/i.test(`${title} ${typesOfAction} ${description.slice(0, 600)}`)) return null;

  const today = fetchedAt.slice(0, 10);
  const budget = parseJson<{ budgetTopicActionMap?: Record<string, EuBudgetEntry[]> }>(first(m, "budgetOverview"));
  const budgetEntries = Object.values(budget?.budgetTopicActionMap ?? {}).flat()
    .filter((b) => !b.action || b.action.toUpperCase().startsWith(identifier.toUpperCase()));
  const ceilings = budgetEntries.map((b) => Number(b.maxContribution)).filter((n) => Number.isFinite(n) && n > 0);
  const amount = ceilings.length ? Math.max(...ceilings) : 0;

  const deadlines = [...actions.flatMap((a) => a.deadlineDates ?? []), ...budgetEntries.flatMap((b) => b.deadlineDates ?? []), ...all(m, "deadlineDate")];
  const deadline = pickDeadline(deadlines, today);
  const opensOn = officialDate(first(m, "startDate")) ?? officialDate(actions[0]?.plannedOpeningDate) ?? officialDate(budgetEntries[0]?.plannedOpeningDate);

  const statusCode = first(m, "status");
  const forthcoming = statusCode === EU_FORTHCOMING || (!!opensOn && opensOn > today);
  const status = deadline && deadline < today ? "Closed" : forthcoming ? "Upcoming" : "Open";

  const programmeIds = all(m, "frameworkProgramme");
  const programmeId = programmeIds.find((id) => PROGRAMMES[id]) ?? programmeIds[0];
  const programme = programmeId ? PROGRAMMES[programmeId] ?? "EU programme" : "EU programme";
  const region = programmeIds.some((id) => GLOBAL_PROGRAMMES.has(id)) ? "Global" : "Europe";

  const externalUrl = first(m, "url") || r.url || "";
  const url = type === "1" || !/^https?:\/\//.test(externalUrl) ? `${PORTAL}/topic-details/${encodeURIComponent(identifier.toLowerCase())}` : externalUrl;
  const conditions = plainText(first(m, "topicConditions"));

  return {
    id: `eu-${identifier}`,
    name: title,
    funder: type === "8" ? "EU-funded project (cascade funding)" : "European Commission",
    programme,
    region,
    // The portal's own keyword labels are broad ("Education", "Employment" on unrelated calls), so only the
    // title, summary and programme purpose are used.
    missions: inferMissions(title, description, PROGRAMME_HINTS[programme] ?? ""),
    type: "Multilateral",
    amount,
    amountKnown: amount > 0,
    currency: "EUR",
    status,
    deadline: deadline ?? "Not announced",
    opensOn,
    openingEstimated: status === "Upcoming",
    url,
    eligibility: clip(conditions, 1500) || "Eligibility is set in the call conditions on the EU Funding & Tenders Portal. Organisations in EU Member States, including Germany, are eligible for most calls; confirm before applying.",
    description: clip(description, 2000),
    source: "official",
    fetchedAt,
  };
}

/** Builds the multipart body the SEDIA API expects: every part is a JSON blob. */
function euForm(): FormData {
  const form = new FormData();
  form.append("query", new Blob([JSON.stringify(QUERY)], { type: "application/json" }));
  form.append("sort", new Blob([JSON.stringify({ field: "startDate", order: "DESC" })], { type: "application/json" }));
  form.append("languages", new Blob([JSON.stringify(["en"])], { type: "application/json" }));
  return form;
}

export async function fetchEuPage(pageNumber: number, pageSize = 100): Promise<EuPage> {
  const params = new URLSearchParams({ apiKey: "SEDIA", text: "***", pageSize: String(pageSize), pageNumber: String(pageNumber) });
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`${EU_API}?${params}`, { method: "POST", body: euForm(), signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`EU portal returned ${res.status}`);
      return (await res.json()) as EuPage;
    } catch (error) {
      lastError = error;
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("EU portal request failed");
}

/** All open and forthcoming EU calls (typically ~1,000 records, about 10 requests). */
export async function fetchEuGrants(fetchedAt: string, maxPages = 30): Promise<Grant[]> {
  const firstPage = await fetchEuPage(1);
  const total = Number(firstPage.totalResults ?? 0);
  const pages = Math.min(maxPages, Math.max(1, Math.ceil(total / 100)));
  const results = [...(firstPage.results ?? [])];
  for (let page = 2; page <= pages; page++) {
    const next = await fetchEuPage(page);
    if (!next.results?.length) break;
    results.push(...next.results);
  }
  const byId = new Map<string, Grant>();
  for (const r of results) {
    const g = mapEuResult(r, fetchedAt);
    if (g && g.status !== "Closed") byId.set(g.id, g);
  }
  return [...byId.values()];
}
