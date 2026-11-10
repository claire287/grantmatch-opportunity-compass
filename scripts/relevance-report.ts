// Prints the best-matching live grants per profile, with the words that triggered each mission tag.
// Runs after each refresh so match quality can be checked in the GitHub Actions log.
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/integrations/supabase/types";
import { normalizeSupabaseUrl } from "../src/lib/supabase-url";
import { fromRow, type OpportunityRow } from "../src/lib/opportunities";
import { explainMissions } from "../src/lib/live-grants";
import { PROFILES, scoreGrant } from "../src/lib/grants";
import { assessEligibility } from "../src/lib/eligibility";

const url = normalizeSupabaseUrl(process.env.SUPABASE_URL);
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) { console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY."); process.exit(1); }
const db = createClient<Database>(url, key, { auth: { persistSession: false }, global: { fetch: (i, init) => {
  const h = new Headers(init?.headers); if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization"); h.set("apikey", key); return fetch(i, { ...init, headers: h });
} } });

const rows: OpportunityRow[] = [];
for (let from = 0; ; from += 1000) {
  const { data, error } = await db.from("opportunities").select("*").neq("status", "Closed").range(from, from + 999);
  if (error) { console.error(error.message); process.exit(1); }
  rows.push(...(data as unknown as OpportunityRow[]));
  if (!data || data.length < 1000) break;
}
const grants = rows.map(fromRow);
const tagCounts: Record<string, number> = {};
for (const g of grants) for (const m of g.missions) tagCounts[m] = (tagCounts[m] ?? 0) + 1;
console.log(`${grants.length} open/upcoming grants. Grants per mission tag:`, tagCounts);
const elig: Record<string, Record<string, number>> = {};
for (const g of grants) { const s = g.id.split("-")[0]!; const l = assessEligibility(g).level; (elig[s] ??= {})[l] = (elig[s]![l] ?? 0) + 1; }
console.log("Eligibility for Kiron by source (gov = Grants.gov, eu = EU portal, de = German federal, fn = fundsforNGOs):", elig);

for (const profile of ["all", "refugee", "digital"]) {
  console.log(`\n=== Top 20 for profile "${PROFILES[profile]?.label}" ===`);
  // As the site shows it by default: grants Kiron likely can't apply for are hidden.
  const top = grants.map((g) => ({ g, sc: scoreGrant(g, profile) })).filter((x) => x.sc.eligibility.level !== "ineligible")
    .sort((a, b) => b.sc.total - a.sc.total).slice(0, 20).map(({ g, sc }) => ({ g, s: `${sc.total} ${sc.eligibility.level}` }));
  for (const { g, s } of top) {
    const why = Object.entries(explainMissions(g.name, g.description ?? "")).map(([t, w]) => `${t}: ${[...new Set(w)].slice(0, 4).join("/")}`).join(" | ");
    console.log(`${s} ${g.id.slice(0, 40)} — ${g.name.slice(0, 90)}\n     ${why || "(no tags)"}`);
  }
}
