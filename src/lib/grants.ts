import { assessEligibility, type Eligibility } from "./eligibility";
import { inferMissions } from "./live-grants";

export const REGIONS = ["Europe", "North America", "Asia", "Africa", "Middle East", "Global"];
export const MISSIONS = [
  "Refugee Support",
  "Education",
  "Digital Literacy",
  "Workforce Development",
  "Women’s Empowerment",
  "AI & Technology",
  "Economic Inclusion",
];
export const TYPES = ["Foundation", "Government", "Corporate", "Multilateral"];
export const STATUSES = ["Open", "Upcoming", "Closed"];
export const STAGES = ["Interested", "Researching", "Applying", "Submitted", "Awarded"];

export const PROFILES: Record<string, { label: string; missions: string[] }> = {
  all: { label: "All Kiron programs", missions: ["Refugee Support", "Education", "Digital Literacy", "Workforce Development"] },
  thrive: { label: "THRIVE", missions: ["Women’s Empowerment", "Workforce Development", "Refugee Support"] },
  digital: { label: "Digital skills & AI", missions: ["Digital Literacy", "AI & Technology", "Education"] },
  refugee: { label: "Refugee integration", missions: ["Refugee Support", "Economic Inclusion", "Workforce Development"] },
};

/** demo = fictional built-in; user = added/imported, unverified; verified = user confirmed against official source */
export type Source = "demo" | "user" | "verified" | "official";

export interface Grant {
  id: string;
  name: string;
  funder: string;
  region: string;
  missions: string[];
  type: string;
  amount: number;
  status: string;
  deadline: string;
  url: string;
  eligibility: string;
  source: Source;
  currency?: "EUR" | "USD" | undefined;
  amountKnown?: boolean | undefined;
  opensOn?: string | undefined;
  openingEstimated?: boolean | undefined;
  fetchedAt?: string | undefined;
  description?: string | undefined;
  /** Funding programme, e.g. "Erasmus+" or "Horizon Europe". */
  programme?: string | undefined;
}

const raw: [string, string, string, string, string, number, string][] = [
  ["Digital Futures Inclusion Grant", "European Opportunity Foundation", "Europe", "Education|Digital Literacy|Refugee Support", "Foundation", 120000, "Open"],
  ["Women in Work Innovation Fund", "Global Opportunity Trust", "Europe", "Women’s Empowerment|Workforce Development|Refugee Support", "Foundation", 90000, "Open"],
  ["AI for Accessible Learning", "Tech for Good Initiative", "Global", "AI & Technology|Education|Digital Literacy", "Corporate", 75000, "Upcoming"],
  ["Migrant Employment Pathways", "Social Integration Fund", "Europe", "Refugee Support|Workforce Development|Economic Inclusion", "Government", 200000, "Open"],
  ["Education Without Borders", "International Learning Partnership", "Global", "Education|Refugee Support", "Multilateral", 50000, "Upcoming"],
  ["Inclusive Skills Accelerator", "Future Workforce Foundation", "North America", "Digital Literacy|Workforce Development|Economic Inclusion", "Foundation", 110000, "Open"],
];

export const DEMO_GRANTS: Grant[] = raw.map((v, i) => ({
  id: "demo" + i,
  name: v[0],
  funder: v[1],
  region: v[2],
  missions: v[3].split("|"),
  type: v[4],
  amount: v[5],
  status: v[6],
  deadline: "Demo only",
  url: "",
  eligibility: "Not verified — fictional example",
  source: "demo",
}));

/**
 * Fit score out of 100. Every weight lives here; the score, the breakdown bars and the explanation
 * text in the app all read from SCORE_RULES, so they cannot disagree.
 */
export const SCORE_RULES = {
  /** Points by number of matching missions, plus a bonus when a matching mission is named in the title. */
  mission: { max: 50, byOverlap: [0, 25, 35, 42] as const, inTitle: 8 },
  eligibility: { max: 20, eligible: 20, check: 10, ineligible: 0 },
  /** Unknown (or non-EUR) amounts are neutral: many EU and foundation calls don't publish a per-grant amount. */
  funding: { max: 15, atLeast: 50000, large: 15, small: 5, unknown: 8 },
  status: { max: 15, open: 15, upcoming: 8 },
  /** A grant matching none of the profile's missions never scores above this. */
  noMissionCap: 25,
  /** A grant Kiron likely can't apply for never scores above this. */
  ineligibleCap: 10,
} as const;

export interface ScorePart { key: "mission" | "eligibility" | "funding" | "status"; label: string; points: number; max: number }
export interface ScoreBreakdown {
  total: number;
  /** Sum of the parts before any cap. */
  subtotal: number;
  parts: ScorePart[];
  /** Why the total is lower than the subtotal, if it is. */
  cap: { limit: number; reason: string } | null;
  overlap: string[];
  /** A matching mission is named in the grant's title. */
  inTitle: boolean;
  eligibility: Eligibility;
  // Kept for existing callers.
  mission: number;
  amount: number;
  status: number;
}

export function scoreGrant(g: Grant, profile: string): ScoreBreakdown {
  const R = SCORE_RULES;
  const pm = (PROFILES[profile] ?? PROFILES["all"])?.missions ?? [];
  const overlap = g.missions.filter((m) => pm.includes(m));
  const eligibility = assessEligibility(g);
  const titleMissions = inferMissions(g.name);
  const inTitle = overlap.some((m) => titleMissions.includes(m));
  const mission = (R.mission.byOverlap[Math.min(3, overlap.length)] ?? 0) + (inTitle ? R.mission.inTitle : 0);
  const elig = R.eligibility[eligibility.level];
  // No exchange rate is assumed, so only known EUR amounts are compared.
  const amount = g.amountKnown === false || g.currency === "USD" || !(g.amount > 0) ? R.funding.unknown : g.amount >= R.funding.atLeast ? R.funding.large : R.funding.small;
  const status = g.status === "Open" ? R.status.open : g.status === "Upcoming" ? R.status.upcoming : 0;
  const parts: ScorePart[] = [
    { key: "mission", label: "Mission fit", points: mission, max: R.mission.max },
    { key: "eligibility", label: "Eligibility for Kiron", points: elig, max: R.eligibility.max },
    { key: "funding", label: "Funding size", points: amount, max: R.funding.max },
    { key: "status", label: "Status", points: status, max: R.status.max },
  ];
  const subtotal = parts.reduce((n, p) => n + p.points, 0);
  const cap = eligibility.level === "ineligible" ? { limit: R.ineligibleCap, reason: "Kiron likely can't apply" }
    : overlap.length === 0 ? { limit: R.noMissionCap, reason: "no mission match for this profile" } : null;
  const total = cap ? Math.min(subtotal, cap.limit) : subtotal;
  return { total, subtotal, parts, cap: cap && subtotal > cap.limit ? cap : null, overlap, inTitle, eligibility, mission, amount, status };
}

export function parseCSV(s: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quote = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') {
      if (quote && s[i + 1] === '"') { cell += '"'; i++; } else quote = !quote;
    } else if (c === "," && !quote) { row.push(cell); cell = ""; }
    else if ((c === "\n" || c === "\r") && !quote) {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((x) => x.trim())) rows.push(row);
      row = []; cell = "";
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

export const CSV_REQUIRED = ["name", "funder", "region", "missions", "type", "amount", "status"];

export function grantsFromCSV(text: string): { grants: Grant[]; error?: string } {
  const rows = parseCSV(text);
  const headers = (rows.shift() || []).map((x) => x.trim().toLowerCase());
  if (CSV_REQUIRED.some((x) => !headers.includes(x)))
    return { grants: [], error: `CSV requires: ${CSV_REQUIRED.join(", ")}. Optional: deadline, eligibility, url. Separate missions with |.` };
  const out: Grant[] = [];
  const stamp = Date.now();
  rows.forEach((row) => {
    const v = Object.fromEntries(headers.map((h, i) => [h, (row[i] || "").trim()]));
    if (!v.name || !v.funder || v.amount === "" || !Number.isFinite(Number(v.amount))) return;
    out.push({
      id: `csv${stamp}_${out.length}`,
      name: v.name, funder: v.funder, region: v.region,
      missions: v.missions.split("|").map((x) => x.trim()).filter(Boolean),
      type: v.type, amount: Number(v.amount), status: v.status,
      deadline: v.deadline || "Unknown", eligibility: v.eligibility || "Unverified",
      opensOn: /^\d{4}-\d{2}-\d{2}$/.test(v.opening || "") && Number.isFinite(Date.parse(v.opening)) ? v.opening : undefined,
      url: /^https?:\/\//i.test(v.url || "") ? v.url : "",
      source: "user",
    });
  });
  return { grants: out };
}

export const fmtEUR = (n: number) => "€" + Number(n).toLocaleString("en-US");

export const fundingAmount = (g: Grant) => g.amountKnown === false ? "Not published" : g.currency === "USD" ? "$" + g.amount.toLocaleString("en-US") + " USD" : fmtEUR(g.amount);
