// Read-only access to the live funding tables, using the public (publishable/anon) key.
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { Grant } from "./grants";
import { fromRow, type OpportunityRow, type SourceId } from "./opportunities";
import { normalizeSupabaseUrl } from "./supabase-url";
import { assessEligibility, type EligibilityLevel } from "./eligibility";

export interface SearchParams {
  q?: string | undefined;
  regions?: string[] | undefined;
  missions?: string[] | undefined;
  types?: string[] | undefined;
  statuses?: string[] | undefined;
  sources?: SourceId[] | undefined;
  minEur?: number | undefined;
  preferMissions?: string[] | undefined;
  limit?: number | undefined;
  /** Which eligibility levels to include ("eligible", "check", "ineligible"); all when empty. */
  eligibility?: EligibilityLevel[] | undefined;
}
export interface SearchResult { grants: Grant[]; total: number; error: string | null }
export interface SourceStatus { source: SourceId; label: string; refreshedAt: string | null; count: number; error: string | null }

function publicClient() {
  const url = normalizeSupabaseUrl(process.env["SUPABASE_URL"] ?? process.env["VITE_SUPABASE_URL"]);
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) return null;
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        // New-style sb_ keys are not JWTs and must not be sent as a bearer token.
        if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
}

const NOT_CONFIGURED = "Live funding is not configured yet. Add your Supabase settings to the environment.";

export async function searchFunding(p: SearchParams): Promise<SearchResult> {
  const client = publicClient();
  if (!client) return { grants: [], total: 0, error: NOT_CONFIGURED };
  const args = {
    q: (p.q ?? "").slice(0, 200), regions: p.regions ?? null, missions: p.missions ?? null, types: p.types ?? null,
    statuses: p.statuses ?? null, sources: p.sources ?? null, min_eur: p.minEur ?? 0,
    prefer_missions: p.preferMissions ?? [], max_rows: p.limit ?? 300,
  };
  const levels = p.eligibility?.length ? p.eligibility : null;
  let { data, error } = await client.rpc("search_opportunities", { ...args, eligibility_levels: levels });
  let filterHere = false;
  if (error && /eligibility_levels|function|schema cache/i.test(error.message)) {
    // Database not updated yet (supabase/schema.sql): search without the filter and apply it here.
    ({ data, error } = await client.rpc("search_opportunities", { ...args, max_rows: 500 } as never));
    filterHere = !!levels;
  }
  if (error) {
    console.error("Funding search failed", error.message);
    return { grants: [], total: 0, error: "Could not search official funding right now. Your saved grants are unchanged." };
  }
  const result = (data ?? {}) as { total?: number; rows?: OpportunityRow[] };
  // Status and eligibility are recomputed with today's date and the current rules.
  let grants = (result.rows ?? []).map(fromRow).filter((g) => !p.statuses?.length || p.statuses.includes(g.status));
  let total = Number(result.total ?? 0);
  if (filterHere) {
    const before = grants.length;
    grants = grants.filter((g) => levels!.includes(assessEligibility(g).level));
    // Exact only when the database returned every match.
    total = total <= before ? grants.length : Math.max(grants.length, total - (before - grants.length));
  }
  return { grants: grants.slice(0, p.limit ?? 300), total, error: null };
}

/** Current versions of specific official grants (saved, watched or in the pipeline). */
export async function fundingByIds(ids: string[]): Promise<Grant[]> {
  const client = publicClient();
  const wanted = [...new Set(ids)].filter((id) => /^(gov|eu|de|fn|ai)-/.test(id)).slice(0, 500);
  if (!client || !wanted.length) return [];
  const { data, error } = await client.from("opportunities").select("*").in("id", wanted);
  if (error) return [];
  return (data ?? []).map((r) => fromRow(r as unknown as OpportunityRow));
}

export async function sourceStatuses(): Promise<{ sources: SourceStatus[]; error: string | null }> {
  const client = publicClient();
  if (!client) return { sources: [], error: NOT_CONFIGURED };
  const { data, error } = await client.from("source_status").select("source,label,refreshed_at,item_count,last_error").order("source");
  if (error) return { sources: [], error: "Could not load source status." };
  return {
    sources: (data ?? []).map((s) => ({ source: s.source as SourceId, label: s.label, refreshedAt: s.refreshed_at, count: s.item_count, error: s.last_error })),
    error: null,
  };
}
