// Converts between the app's Grant shape and rows in the `opportunities` table.
import type { Grant } from "./grants";
import { officialDate } from "./live-grants";
import { assessEligibility, type EligibilityLevel } from "./eligibility";

export type SourceId = "grants.gov" | "eu-portal" | "de-bund" | "fundsforngos" | "foundations" | "ai-search";
export const SOURCE_IDS: SourceId[] = ["eu-portal", "de-bund", "foundations", "fundsforngos", "grants.gov", "ai-search"];
export const SOURCE_LABELS: Record<SourceId, string> = {
  "grants.gov": "Grants.gov", "eu-portal": "EU Funding & Tenders Portal", "de-bund": "Förderinfo Bund (German federal)",
  fundsforngos: "fundsforNGOs", foundations: "Foundations directory", "ai-search": "AI web search",
};
const PREFIXES: [string, SourceId][] = [["gov-", "grants.gov"], ["eu-", "eu-portal"], ["de-", "de-bund"], ["fn-", "fundsforngos"], ["fd-", "foundations"], ["ai-", "ai-search"]];

export interface OpportunityRow {
  id: string;
  source: SourceId;
  name: string;
  funder: string;
  programme: string | null;
  region: string;
  missions: string[];
  type: string;
  amount: number;
  amount_known: boolean;
  currency: string;
  status: string;
  opens_on: string | null;
  opening_estimated: boolean;
  deadline: string | null;
  url: string;
  eligibility: string;
  description: string;
  change_key: string | null;
  detail_fetched_at: string | null;
  /** Can a Germany-based nonprofit apply? Stored so search can filter on it. */
  kiron_eligibility?: EligibilityLevel | null;
  kiron_eligibility_reason?: string | null;
  last_seen_at: string;
  first_seen_at?: string;
  updated_at?: string;
}

export function toRow(g: Grant, source: SourceId, extra: { changeKey?: string | null; detailFetchedAt?: string | null; seenAt: string }): OpportunityRow {
  const eligibility = assessEligibility(g);
  return {
    id: g.id, source, name: g.name, funder: g.funder, programme: g.programme ?? null, region: g.region, missions: g.missions,
    type: g.type, amount: g.amount, amount_known: g.amountKnown !== false && g.amount > 0, currency: g.currency ?? "EUR",
    status: g.status, opens_on: g.opensOn ?? null, opening_estimated: !!g.openingEstimated, deadline: officialDate(g.deadline) ?? null,
    url: g.url, eligibility: g.eligibility, description: g.description ?? "", change_key: extra.changeKey ?? null,
    detail_fetched_at: extra.detailFetchedAt ?? null, last_seen_at: extra.seenAt, updated_at: extra.seenAt,
    kiron_eligibility: eligibility.level, kiron_eligibility_reason: eligibility.reason,
  };
}

/** Grants.gov uses far-future close dates (e.g. 2076) for programmes that are always open. */
export function displayDeadline(id: string, deadline: string | null | undefined): string {
  if (id.startsWith("fd-")) return "Rolling";
  if (!deadline) return "Not announced";
  if (/^\d{4}/.test(deadline) && Number(deadline.slice(0, 4)) > new Date().getFullYear() + 8) return "Ongoing";
  return deadline;
}

/** Status as of `today`: deadlines pass and confirmed openings arrive between refreshes. */
export function currentStatus(g: Grant, today = new Date().toISOString().slice(0, 10)): Grant {
  const deadline = /^\d{4}-\d{2}-\d{2}$/.test(g.deadline) ? g.deadline : undefined;
  if (deadline && deadline < today) return g.status === "Closed" ? g : { ...g, status: "Closed" };
  if (g.status === "Upcoming" && !g.openingEstimated && g.opensOn && g.opensOn <= today) return { ...g, status: "Open" };
  return g;
}

export function fromRow(r: Partial<OpportunityRow> & Pick<OpportunityRow, "id" | "name">): Grant {
  return currentStatus({
    id: r.id, name: r.name, funder: r.funder ?? "", region: r.region ?? "Global", missions: r.missions ?? [], type: r.type ?? "Government",
    amount: Number(r.amount ?? 0), amountKnown: !!r.amount_known, currency: r.currency === "USD" ? "USD" : "EUR",
    status: r.status ?? "Open", deadline: displayDeadline(r.id, r.deadline), opensOn: r.opens_on ?? undefined,
    openingEstimated: !!r.opening_estimated, url: r.url ?? "", eligibility: r.eligibility || "See the official notice for eligibility.",
    description: r.description || undefined, programme: r.programme ?? undefined, source: "official",
    fetchedAt: r.updated_at ?? r.last_seen_at ?? undefined,
    firstSeenAt: r.first_seen_at ?? undefined,
  });
}

/** The official source a grant came from, based on its id prefix. */
export const sourceOf = (g: Pick<Grant, "id">): SourceId | null => PREFIXES.find(([p]) => g.id.startsWith(p))?.[1] ?? null;
