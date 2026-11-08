// Grants.gov public API (U.S. federal). Free, no key. Search returns listings; details add summary, ceiling and eligibility.
import type { Grant } from "../grants";
import { mapOfficialGrant, type OfficialHit } from "../live-grants";

const API = "https://api.grants.gov/v1/api";

export async function grantsGovRequest<T = Record<string, unknown>>(path: "search2" | "fetchOpportunity", body: object): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`${API}/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`Grants.gov returned ${res.status}`);
      const json = (await res.json()) as { errorcode?: number; data?: T };
      if (json.errorcode !== 0 || !json.data) throw new Error("Grants.gov returned an error response");
      return json.data;
    } catch (error) {
      lastError = error;
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Grants.gov request failed");
}

/** Every posted and forecasted grant / cooperative agreement (typically 2,000–3,000 listings). */
export async function searchAllGrantsGov(pageSize = 250, maxPages = 40): Promise<OfficialHit[]> {
  const hits = new Map<string, OfficialHit>();
  for (let page = 0; page < maxPages; page++) {
    const data = await grantsGovRequest<{ oppHits?: OfficialHit[]; hitCount?: number }>("search2", {
      keyword: "", rows: pageSize, startRecordNum: page * pageSize, oppStatuses: "forecasted|posted", fundingInstruments: "G|CA",
    });
    if (!Array.isArray(data.oppHits)) throw new Error("Grants.gov returned an unexpected search response");
    for (const hit of data.oppHits) hits.set(String(hit.id), { ...hit, id: String(hit.id) });
    if (data.oppHits.length < pageSize || hits.size >= Number(data.hitCount ?? Infinity)) break;
  }
  return [...hits.values()];
}

/** Changes in these fields mean the listing should be re-read in full. */
export const grantsGovChangeKey = (hit: OfficialHit) => `${hit.oppStatus}|${hit.openDate ?? ""}|${hit.closeDate ?? ""}`;

export async function fetchGrantsGovDetail(hit: OfficialHit, fetchedAt: string): Promise<Grant> {
  const detail = await grantsGovRequest<{ synopsis?: Record<string, unknown>; forecast?: Record<string, unknown> }>("fetchOpportunity", { opportunityId: Number(hit.id) });
  return mapOfficialGrant(hit, detail, fetchedAt);
}

/** A listing-only record, used until its full details have been fetched. */
export const grantsGovListing = (hit: OfficialHit, fetchedAt: string): Grant => mapOfficialGrant(hit, {}, fetchedAt);
