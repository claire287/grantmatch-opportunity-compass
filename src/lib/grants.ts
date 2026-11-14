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

/** demo = fictional built-in; user = added/imported in this browser, unverified; verified = user confirmed against official source;
 *  official = from a live source; team = added to the shared team database by a signed-in Kiron team member (upload or form) */
export type Source = "demo" | "user" | "verified" | "official" | "team";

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
 * Fit score out of 100. Each part earns a fraction of its weight; the default weights below give the
 * score as originally defined (mission 50, eligibility 20, funding 15, status 15). Kiron's team can
 * change the weights (normalised to add up to 100). The score, the breakdown bars and the
 * explanation in the app are all generated from these rules, so they cannot disagree.
 */
export type WeightKey = "mission" | "eligibility" | "funding" | "status" | "similarity";
export type Weights = Record<WeightKey, number>;
export const DEFAULT_WEIGHTS: Weights = { mission: 50, eligibility: 20, funding: 15, status: 15, similarity: 0 };
export const WEIGHT_LABELS: Record<WeightKey, string> = {
  mission: "Mission fit", eligibility: "Eligibility for Kiron", funding: "Funding size", status: "Status (open now)", similarity: "Similarity to Kiron’s documents",
};
export interface Caps { noMission: boolean; ineligible: boolean }
export const DEFAULT_CAPS: Caps = { noMission: true, ineligible: true };

/** Fractions of each part's weight. */
export const SCORE_FRACTIONS = {
  /** By number of matches (missions + profile keywords), plus a bonus when one is named in the title. */
  mission: { byMatches: [0, 0.5, 0.7, 0.84] as const, inTitle: 0.16 },
  eligibility: { eligible: 1, check: 0.5, ineligible: 0 },
  /** Unknown (or non-EUR) amounts are neutral: many EU and foundation calls don't publish a per-grant amount. */
  funding: { atLeast: 50000, large: 1, small: 1 / 3, unknown: 8 / 15 },
  status: { open: 1, upcoming: 8 / 15 },
  /** Score caps on the 0–100 scale. */
  noMissionCap: 25,
  ineligibleCap: 10,
} as const;

/** Weights as integers adding up to exactly 100 (largest-remainder rounding). */
export function normalizeWeights(w: Partial<Weights> | null | undefined): Weights {
  const keys = Object.keys(DEFAULT_WEIGHTS) as WeightKey[];
  const raw = keys.map((k) => Math.max(0, Number(w?.[k] ?? 0)) || 0);
  const sum = raw.reduce((a, b) => a + b, 0);
  if (!sum) return { ...DEFAULT_WEIGHTS };
  const exact = raw.map((v) => (v / sum) * 100);
  const out = exact.map(Math.floor);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  exact.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { out[i]! += 1; left--; } });
  return Object.fromEntries(keys.map((k, i) => [k, out[i]])) as Weights;
}

/** The default rules in points (weights at their defaults). */
export const SCORE_RULES = {
  mission: { max: 50, byOverlap: [0, 25, 35, 42] as const, inTitle: 8 },
  eligibility: { max: 20, eligible: 20, check: 10, ineligible: 0 },
  funding: { max: 15, atLeast: 50000, large: 15, small: 5, unknown: 8 },
  status: { max: 15, open: 15, upcoming: 8 },
  noMissionCap: 25,
  ineligibleCap: 10,
} as const;

/** A matching profile: built in, or created by Kiron's team. Keywords match words or phrases in a grant's title or summary. */
export interface MatchProfile { id: string; label: string; missions: string[]; keywords: string[]; team?: boolean }
export const BUILT_IN_PROFILES: MatchProfile[] = Object.entries(PROFILES).map(([id, p]) => ({ id, label: p.label, missions: p.missions, keywords: [] }));

/** Distinctive terms from Kiron's own documents, with weights (see kiron-terms.ts). */
export interface KironTerm { term: string; weight: number }
export interface ScoringOptions { weights?: Partial<Weights> | undefined; caps?: Partial<Caps> | undefined; kironTerms?: KironTerm[] | undefined }

export interface ScorePart { key: WeightKey; label: string; points: number; max: number }
export interface ScoreBreakdown {
  total: number;
  /** Sum of the parts before any cap. */
  subtotal: number;
  parts: ScorePart[];
  /** Why the total is lower than the subtotal, if it is. */
  cap: { limit: number; reason: string } | null;
  /** Matching missions and profile keywords. */
  overlap: string[];
  /** A match is named in the grant's title. */
  inTitle: boolean;
  eligibility: Eligibility;
  /** Kiron document terms found in this grant. */
  sharedTerms: string[];
  // Kept for existing callers.
  mission: number;
  amount: number;
  status: number;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Whole-word, case-insensitive phrase match. */
export function hasPhrase(text: string, phrase: string): boolean {
  const p = phrase.trim().toLowerCase();
  return !!p && new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(p)}($|[^\\p{L}\\p{N}])`, "u").test(text);
}

export function resolveProfile(profile: string | MatchProfile): MatchProfile {
  if (typeof profile !== "string") return profile;
  return BUILT_IN_PROFILES.find((p) => p.id === profile) ?? BUILT_IN_PROFILES[0]!;
}

export function scoreGrant(g: Grant, profileIn: string | MatchProfile, opts: ScoringOptions = {}): ScoreBreakdown {
  const F = SCORE_FRACTIONS;
  const W = normalizeWeights(opts.weights ?? DEFAULT_WEIGHTS);
  const caps = { ...DEFAULT_CAPS, ...opts.caps };
  const profile = resolveProfile(profileIn);
  const title = g.name.toLowerCase();
  const body = `${g.name} ${(g.description ?? "").slice(0, 1500)}`.toLowerCase();

  const missionHits = g.missions.filter((m) => profile.missions.includes(m));
  const keywordHits = profile.keywords.filter((k) => hasPhrase(body, k));
  const overlap = [...missionHits, ...keywordHits];
  const titleMissions = inferMissions(g.name);
  const inTitle = missionHits.some((m) => titleMissions.includes(m)) || keywordHits.some((k) => hasPhrase(title, k));
  const eligibility = assessEligibility(g);

  const missionFrac = (F.mission.byMatches[Math.min(3, overlap.length)] ?? 0) + (inTitle && overlap.length ? F.mission.inTitle : 0);
  // No exchange rate is assumed, so only known EUR amounts are compared.
  const fundingFrac = g.amountKnown === false || g.currency === "USD" || !(g.amount > 0) ? F.funding.unknown : g.amount >= F.funding.atLeast ? F.funding.large : F.funding.small;
  const statusFrac = g.status === "Open" ? F.status.open : g.status === "Upcoming" ? F.status.upcoming : 0;
  const terms = opts.kironTerms ?? [];
  const sharedTerms = W.similarity && terms.length ? terms.filter((t) => hasPhrase(body, t.term)).map((t) => t.term) : [];
  const similarityFrac = similarityFraction(terms, sharedTerms);

  const part = (key: WeightKey, frac: number): ScorePart => ({ key, label: WEIGHT_LABELS[key], points: Math.min(W[key], Math.round(frac * W[key])), max: W[key] });
  const parts = [
    part("mission", missionFrac),
    part("eligibility", F.eligibility[eligibility.level]),
    part("funding", fundingFrac),
    part("status", statusFrac),
    part("similarity", similarityFrac),
  ].filter((p) => p.max > 0);
  const subtotal = parts.reduce((n, p) => n + p.points, 0);
  const cap = caps.ineligible && eligibility.level === "ineligible" ? { limit: F.ineligibleCap, reason: "Kiron likely can't apply" }
    : caps.noMission && W.mission > 0 && overlap.length === 0 ? { limit: F.noMissionCap, reason: "no mission match for this profile" } : null;
  const total = cap ? Math.min(subtotal, cap.limit) : subtotal;
  const pts = (k: WeightKey) => parts.find((p) => p.key === k)?.points ?? 0;
  return { total, subtotal, parts, cap: cap && subtotal > cap.limit ? cap : null, overlap, inTitle, eligibility, sharedTerms, mission: pts("mission"), amount: pts("funding"), status: pts("status") };
}

/** Share of Kiron's key terms found, weighted; reaching half the weight of the top 10 terms counts as full similarity. */
export function similarityFraction(terms: KironTerm[], shared: string[]): number {
  if (!terms.length || !shared.length) return 0;
  const target = 0.5 * [...terms].sort((a, b) => b.weight - a.weight).slice(0, 10).reduce((n, t) => n + t.weight, 0);
  const got = terms.filter((t) => shared.includes(t.term)).reduce((n, t) => n + t.weight, 0);
  return target > 0 ? Math.min(1, got / target) : 0;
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
