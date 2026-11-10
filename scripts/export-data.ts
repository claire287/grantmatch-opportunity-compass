// Writes every stored opportunity to audit/opportunities.json, for checking data quality.
// Used by .github/workflows/audit-export.yml (manual run only).
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, writeFileSync } from "node:fs";
import type { Database } from "../src/integrations/supabase/types";
import { normalizeSupabaseUrl } from "../src/lib/supabase-url";

const url = normalizeSupabaseUrl(process.env.SUPABASE_URL);
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) { console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY."); process.exit(1); }
const db = createClient<Database>(url, key, { auth: { persistSession: false }, global: { fetch: (i, init) => {
  const h = new Headers(init?.headers); if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization"); h.set("apikey", key); return fetch(i, { ...init, headers: h });
} } });

const rows: unknown[] = [];
for (let from = 0; ; from += 1000) {
  const { data, error } = await db.from("opportunities").select("*").range(from, from + 999);
  if (error) { console.error(error.message); process.exit(1); }
  rows.push(...(data ?? []).map(({ fts: _fts, ...r }) => r));
  if (!data || data.length < 1000) break;
}
mkdirSync("audit", { recursive: true });
writeFileSync("audit/opportunities.json", JSON.stringify(rows));
console.log(`Exported ${rows.length} opportunities`);
