// Pulls every connected official source into the `opportunities` table.
// Run by the scheduled GitHub Action every 4 hours (scripts/refresh-funding.ts) and by POST /api/public/refresh-funding.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { Grant } from "./grants";
import { fetchEuGrants } from "./sources/eu-portal";
import { fetchAiGrants } from "./sources/ai-search";
import { fetchGermanFederal } from "./sources/german-federal";
import { fetchFundsForNgos } from "./sources/fundsforngos";
import { foundationGrants } from "./sources/foundations";
import { assessEligibility } from "./eligibility";
import { fetchGrantsGovDetail, grantsGovChangeKey, grantsGovListing, searchAllGrantsGov } from "./sources/grants-gov";
import { inferMissions } from "./live-grants";
import { currentStatus, fromRow, toRow, type OpportunityRow, type SourceId } from "./opportunities";

type Admin = SupabaseClient<Database>;
export interface SourceResult { source: SourceId; ok: boolean; count: number; skipped?: boolean; detailsFetched?: number; error?: string }
export interface RefreshOptions {
  /** Skip a source refreshed more recently than this. Default 0 (always refresh). */
  minIntervalMinutes?: number;
  /** How many Grants.gov listings to read in full per run; the rest are filled in on later runs. */
  grantsGovDetailLimit?: number;
  sources?: SourceId[];
  /** Claude API key for the AI web search source; without it that source is skipped. */
  anthropicApiKey?: string | undefined;
  aiModel?: string | undefined;
  /** AI search runs at most this often (it costs money per search). Default 20 hours ≈ daily. */
  aiMinIntervalMinutes?: number | undefined;
  log?: (message: string) => void;
}

const DETAIL_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const REMOVE_AFTER_DAYS = 30;

// Set to false if the database hasn't been updated with the eligibility columns yet.
let eligibilityColumns = true;

async function upsertRows(admin: Admin, rows: OpportunityRow[]) {
  for (let i = 0; i < rows.length; i += 500) {
    let batch = rows.slice(i, i + 500);
    if (!eligibilityColumns) batch = batch.map(({ kiron_eligibility: _e, kiron_eligibility_reason: _r, ...rest }) => rest);
    let { error } = await admin.from("opportunities").upsert(batch, { onConflict: "id" });
    if (error && eligibilityColumns && /kiron_eligibility/.test(error.message)) {
      eligibilityColumns = false;
      console.warn("Eligibility columns are missing: re-run supabase/schema.sql in the Supabase SQL Editor to enable eligibility filtering.");
      ({ error } = await admin.from("opportunities").upsert(batch.map(({ kiron_eligibility: _e, kiron_eligibility_reason: _r, ...rest }) => rest), { onConflict: "id" }));
    }
    if (error) throw new Error(`Could not save opportunities: ${error.message}`);
  }
}

async function existingRows(admin: Admin, source: SourceId): Promise<Map<string, OpportunityRow>> {
  const out = new Map<string, OpportunityRow>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from("opportunities").select("*").eq("source", source).range(from, from + 999);
    if (error) throw new Error(`Could not read existing opportunities: ${error.message}`);
    for (const row of data ?? []) out.set(row.id, row as unknown as OpportunityRow);
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Recomputes date-driven status on a stored record without refetching it. */
/** Re-applies the current mission rules to a stored record, so rule changes reach existing data. */
export const retag = (g: Grant): Grant => ({ ...g, missions: inferMissions(g.name, g.description ?? "") });

export function refreshStatus(g: Grant, today: string): Grant {
  return currentStatus(g, today);
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i] as T); }
  }));
  return out;
}

async function refreshGrantsGov(admin: Admin, seenAt: string, detailLimit: number, log: (m: string) => void) {
  const today = seenAt.slice(0, 10);
  const hits = await searchAllGrantsGov();
  log(`Grants.gov: ${hits.length} posted/forecasted listings`);
  const existing = await existingRows(admin, "grants.gov");
  const rows: OpportunityRow[] = [];
  const needDetail: typeof hits = [];

  for (const hit of hits) {
    const key = grantsGovChangeKey(hit);
    const prev = existing.get(`gov-${hit.id}`);
    const fresh = prev?.detail_fetched_at && prev.change_key === key && Date.now() - Date.parse(prev.detail_fetched_at) < DETAIL_MAX_AGE_MS;
    if (prev && fresh) rows.push(toRow(refreshStatus(retag(fromRow(prev)), today), "grants.gov", { changeKey: key, detailFetchedAt: prev.detail_fetched_at, seenAt }));
    else needDetail.push(hit);
  }

  // Cap per run keeps each refresh short; remaining listings are read in full on the following runs.
  const queue = needDetail.slice(0, detailLimit);
  const deferred = needDetail.slice(detailLimit);
  let fetched = 0;
  const detailed = await mapLimit(queue, 6, async (hit) => {
    try { const g = await fetchGrantsGovDetail(hit, seenAt); fetched++; return toRow(g, "grants.gov", { changeKey: grantsGovChangeKey(hit), detailFetchedAt: seenAt, seenAt }); }
    catch { return null; }
  });
  rows.push(...detailed.filter((r): r is OpportunityRow => !!r));
  for (const hit of [...deferred, ...queue.filter((_, i) => !detailed[i])]) {
    const prev = existing.get(`gov-${hit.id}`);
    // Keep earlier details if we have them; the stale change key makes the next run re-read this listing.
    const g = prev?.detail_fetched_at ? refreshStatus(retag(fromRow(prev)), today) : grantsGovListing(hit, seenAt);
    rows.push(toRow(g, "grants.gov", { changeKey: prev?.change_key ?? null, detailFetchedAt: prev?.detail_fetched_at ?? null, seenAt }));
  }
  log(`Grants.gov: read ${fetched} listings in full, ${deferred.length} queued for later runs`);
  await upsertRows(admin, rows);
  return { count: rows.length, detailsFetched: fetched };
}

async function refreshEu(admin: Admin, seenAt: string, log: (m: string) => void) {
  const grants = await fetchEuGrants(seenAt);
  log(`EU portal: ${grants.length} open and forthcoming calls`);
  await upsertRows(admin, grants.map((g) => toRow(g, "eu-portal", { detailFetchedAt: seenAt, seenAt })));
  return { count: grants.length };
}

async function refreshAi(admin: Admin, seenAt: string, options: RefreshOptions, log: (m: string) => void) {
  const grants = await fetchAiGrants(seenAt, { apiKey: options.anthropicApiKey!, model: options.aiModel, log });
  await upsertRows(admin, grants.map((g) => toRow(g, "ai-search", { detailFetchedAt: seenAt, seenAt })));
  // AI results accumulate across runs, so report everything still active, not just today's finds.
  const { count } = await admin.from("opportunities").select("id", { count: "exact", head: true }).eq("source", "ai-search").neq("status", "Closed");
  log(`AI search: ${grants.length} opportunities found this run, ${count ?? grants.length} active in total`);
  return { count: count ?? grants.length };
}

/** Feed-style sources only list their newest items, so a listing dropping out of the feed does not mean it closed. */
const ACCUMULATING: SourceId[] = ["ai-search", "fundsforngos", "de-bund"];
const STATUS_LABELS: Partial<Record<SourceId, string>> = {
  "de-bund": "Förderinfo Bund (German federal calls)",
  fundsforngos: "fundsforNGOs (foundations & agencies worldwide)",
  foundations: "Foundations directory (rolling applications, checked by hand)",
  "ai-search": "AI web search (foundations & national calls)",
};

async function refreshFeed(admin: Admin, source: SourceId, seenAt: string, log: (m: string) => void) {
  const grants = source === "de-bund" ? await fetchGermanFederal(seenAt, log) : await fetchFundsForNgos(seenAt, log);
  await upsertRows(admin, grants.map((g) => toRow(g, source, { detailFetchedAt: seenAt, seenAt })));
  const { count } = await admin.from("opportunities").select("id", { count: "exact", head: true }).eq("source", source).neq("status", "Closed");
  return { count: count ?? grants.length };
}

async function refreshFoundations(admin: Admin, seenAt: string, log: (m: string) => void) {
  const grants = foundationGrants(seenAt);
  await upsertRows(admin, grants.map((g) => toRow(g, "foundations", { detailFetchedAt: seenAt, seenAt })));
  log(`Foundations directory: ${grants.length} foundations`);
  return { count: grants.length };
}

const REASSESS_COLUMNS = "id,source,name,funder,programme,region,missions,type,amount,amount_known,currency,status,opens_on,opening_estimated,deadline,url,eligibility,description,kiron_eligibility,kiron_eligibility_reason,last_seen_at";

/**
 * Re-applies the current eligibility rules to every stored listing, so a rule change (or rows saved
 * before the eligibility columns existed) reaches listings a source no longer returns.
 */
export async function reassessStored(admin: Admin, log: (m: string) => void = () => {}): Promise<number> {
  const changes = new Map<string, { level: string; reason: string; ids: string[] }>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from("opportunities").select(REASSESS_COLUMNS).range(from, from + 999);
    if (error) { log(`Reassess skipped: ${error.message}`); return 0; }
    for (const row of (data ?? []) as unknown as OpportunityRow[]) {
      const e = assessEligibility(fromRow(row));
      if (row.kiron_eligibility === e.level && row.kiron_eligibility_reason === e.reason) continue;
      const key = `${e.level}|${e.reason}`;
      const c = changes.get(key) ?? { level: e.level, reason: e.reason, ids: [] };
      c.ids.push(row.id); changes.set(key, c);
    }
    if (!data || data.length < 1000) break;
  }
  let n = 0;
  for (const c of changes.values()) {
    for (let i = 0; i < c.ids.length; i += 200) {
      const ids = c.ids.slice(i, i + 200);
      const { error } = await admin.from("opportunities").update({ kiron_eligibility: c.level, kiron_eligibility_reason: c.reason } as never).in("id", ids);
      if (!error) n += ids.length;
    }
  }
  log(`Eligibility re-checked: ${n} stored listings updated to the current rules`);
  return n;
}

/** "Call for Proposals: X (Kenya)" and "Call for proposals – X – Kenya" are the same listing. */
export const sameCallKey = (name: string, funder: string) => `${name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()}|${funder.toLowerCase().trim()}`;

/**
 * fundsforNGOs sometimes publishes the same call twice under different links. Keeps the most
 * recently seen copy and deletes the others. Official sources are left alone: their calls with the
 * same title are separate rounds with their own deadlines (the app groups them on screen).
 */
export async function removeDuplicateListings(admin: Admin, log: (m: string) => void = () => {}): Promise<number> {
  const { data, error } = await admin.from("opportunities").select("id,name,funder,last_seen_at").eq("source", "fundsforngos").limit(5000);
  if (error || !data) return 0;
  const keep = new Map<string, { id: string; seen: string }>();
  const drop: string[] = [];
  for (const r of data as { id: string; name: string; funder: string; last_seen_at: string }[]) {
    const k = sameCallKey(r.name, r.funder);
    const prev = keep.get(k);
    if (!prev) { keep.set(k, { id: r.id, seen: r.last_seen_at }); continue; }
    if (r.last_seen_at > prev.seen) { drop.push(prev.id); keep.set(k, { id: r.id, seen: r.last_seen_at }); } else drop.push(r.id);
  }
  for (let i = 0; i < drop.length; i += 200) await admin.from("opportunities").delete().in("id", drop.slice(i, i + 200));
  if (drop.length) log(`Removed ${drop.length} duplicate fundsforNGOs listings`);
  return drop.length;
}

async function tidy(admin: Admin, source: SourceId, seenAt: string) {
  const today = seenAt.slice(0, 10);
  // Listings no longer returned by an official source have closed or been withdrawn. AI search
  // results vary from run to run, so for that source only deadlines and age retire a listing.
  if (!ACCUMULATING.includes(source)) await admin.from("opportunities").update({ status: "Closed" }).eq("source", source).lt("last_seen_at", seenAt).neq("status", "Closed");
  await admin.from("opportunities").update({ status: "Closed" }).eq("source", source).lt("deadline", today).neq("status", "Closed");
  const cutoff = new Date(Date.parse(seenAt) - (ACCUMULATING.includes(source) ? 21 : REMOVE_AFTER_DAYS) * 86400000).toISOString();
  await admin.from("opportunities").delete().eq("source", source).lt("last_seen_at", cutoff);
}

export async function refreshAllSources(admin: Admin, options: RefreshOptions = {}): Promise<SourceResult[]> {
  const log = options.log ?? (() => {});
  const sources = options.sources ?? (["eu-portal", "de-bund", "foundations", "fundsforngos", "grants.gov", "ai-search"] as SourceId[]);
  const results: SourceResult[] = [];
  for (const source of sources) {
    if (source === "ai-search" && !options.anthropicApiKey) { log("ai-search: skipped (no ANTHROPIC_API_KEY set; optional)"); continue; }
    // Status rows for newer sources are created on first use, so the database setup script doesn't need re-running.
    const label = STATUS_LABELS[source];
    if (label) await admin.from("source_status").upsert({ source, label }, { onConflict: "source", ignoreDuplicates: true });
    const minInterval = source === "ai-search" ? options.aiMinIntervalMinutes ?? 20 * 60 : options.minIntervalMinutes ?? 0;
    const { data: acquired, error: leaseError } = await admin.rpc("acquire_source_refresh", { source_name: source, min_interval_minutes: minInterval });
    if (leaseError) { results.push({ source, ok: false, count: 0, error: `Could not start refresh: ${leaseError.message}` }); continue; }
    if (!acquired) { log(`${source}: skipped (refreshed recently or already running)`); results.push({ source, ok: true, count: 0, skipped: true }); continue; }
    const seenAt = new Date().toISOString();
    try {
      const r = source === "eu-portal" ? await refreshEu(admin, seenAt, log)
        : source === "ai-search" ? await refreshAi(admin, seenAt, options, log)
        : source === "foundations" ? await refreshFoundations(admin, seenAt, log)
        : source === "de-bund" || source === "fundsforngos" ? await refreshFeed(admin, source, seenAt, log)
        : await refreshGrantsGov(admin, seenAt, options.grantsGovDetailLimit ?? 400, log);
      await tidy(admin, source, seenAt);
      await admin.from("source_status").update({ refreshed_at: seenAt, item_count: r.count, last_error: null, lease_until: null }).eq("source", source);
      results.push({ source, ok: true, ...r });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      log(`${source}: FAILED — ${message}`);
      await admin.from("source_status").update({ last_error: `Refresh failed: ${message}. Earlier results are still shown.`, lease_until: null }).eq("source", source);
      results.push({ source, ok: false, count: 0, error: message });
    }
  }
  if (!options.sources) { await reassessStored(admin, log); await removeDuplicateListings(admin, log); }
  return results;
}
