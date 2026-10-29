import { createClient } from "@supabase/supabase-js";
import { mapOfficialGrant, type FundingSnapshot, type OfficialHit } from "./live-grants";
import type { Grant } from "./grants";
import type { Database } from "@/integrations/supabase/types";

export async function readFunding(): Promise<FundingSnapshot> {
  const url = process.env['SUPABASE_URL'];
  const key = process.env['SUPABASE_PUBLISHABLE_KEY'];
  if (!url || !key) return { grants: [], refreshedAt: null, error: "Live funding is not configured." };
  const client = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => {
    const h = new Headers(init?.headers);
    if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
    h.set("apikey", key); return fetch(input, { ...init, headers: h });
  } } });
  const { data, error } = await client.from("funding_cache").select("grants,refreshed_at,last_error").eq("source", "grants.gov").maybeSingle();
  if (error) return { grants: [], refreshedAt: null, error: "Could not load official funding. Your saved grants are unchanged." };
  return { grants: (data?.grants ?? []) as unknown as Grant[], refreshedAt: data?.refreshed_at ?? null, error: data?.last_error ?? null };
}

async function officialRequest(path: "search2" | "fetchOpportunity", body: object) {
  const response = await fetch(`https://api.grants.gov/v1/api/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Grants.gov returned ${response.status}.`);
  const result = await response.json();
  if (result.errorcode !== 0 || !result.data) throw new Error("Grants.gov could not provide funding data.");
  return result.data;
}

export async function refreshFunding(): Promise<void> {
  // Fixed official source only: no caller-supplied URLs or data can enter this public cache.
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: acquired, error } = await supabaseAdmin.rpc("acquire_funding_refresh");
  if (error) throw new Error("Could not start the funding refresh.");
  if (!acquired) return;
  try {
    const hits = new Map<string, OfficialHit>();
    // Bounded sample, not an exhaustive database search; include both statuses independently.
    for (const keyword of ["refugee", "education", "workforce"]) {
      for (const status of ["forecasted", "posted"]) {
        const result = await officialRequest("search2", { keyword, rows: 4, startRecordNum: 0, oppStatuses: status, fundingInstruments: "G|CA", sortBy: "openDate|desc" });
        if (!Array.isArray(result.oppHits)) throw new Error("Grants.gov returned an unexpected search response.");
        for (const hit of result.oppHits as OfficialHit[]) hits.set(String(hit.id), hit);
      }
    }
    const fetchedAt = new Date().toISOString();
    const grants: Grant[] = [];
    const list = [...hits.values()].slice(0, 24);
    for (let i = 0; i < list.length; i += 6) {
      const batch = await Promise.all(list.slice(i, i + 6).map(async (hit) => mapOfficialGrant(hit, await officialRequest("fetchOpportunity", { opportunityId: Number(hit.id) }), fetchedAt)));
      grants.push(...batch);
    }
    // Update watched records that have fallen outside the latest sample, with a strict cap.
    const existing = await readFunding();
    const missing = existing.grants.filter((g) => !grants.some((n) => n.id === g.id)).slice(0, 24);
    for (let i = 0; i < missing.length; i += 6) {
      const batch = await Promise.all(missing.slice(i, i + 6).map(async (g) => {
        const detail = await officialRequest("fetchOpportunity", { opportunityId: Number(g.id.replace("gov-", "")) });
        const posted = !!detail.synopsis;
        return mapOfficialGrant({ id: g.id.replace("gov-", ""), title: g.name, agency: g.funder, oppStatus: posted ? "posted" : "forecasted" }, detail, fetchedAt);
      }));
      grants.push(...batch);
    }
    const write = await supabaseAdmin.from("funding_cache").update({ grants: JSON.parse(JSON.stringify(grants)), refreshed_at: fetchedAt, last_error: null, lease_until: null }).eq("source", "grants.gov");
    if (write.error) throw new Error("Could not save official funding.");
  } catch (error) {
    console.error("Official funding refresh failed", error instanceof Error ? error.message : "Unknown error");
    const write = await supabaseAdmin.from("funding_cache").update({ last_error: "Grants.gov refresh failed. Previously fetched opportunities may be out of date; check official sources.", lease_until: new Date().toISOString() }).eq("source", "grants.gov");
    if (write.error) throw new Error("Could not record the funding refresh failure.");
  }
}