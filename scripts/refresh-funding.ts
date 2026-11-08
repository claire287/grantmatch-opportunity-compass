// Refreshes live funding from every official source into Supabase.
// Runs every 4 hours from .github/workflows/refresh-funding.yml; you can also run it yourself:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... bun run refresh
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/integrations/supabase/types";
import { refreshAllSources } from "../src/lib/refresh.server";
import { normalizeSupabaseUrl } from "../src/lib/supabase-url";

const url = normalizeSupabaseUrl(process.env.SUPABASE_URL);
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}
// The project host is not secret; logging it makes a mistyped URL easy to spot.
console.log(`Supabase project: ${new URL(url).host}`);

const admin = createClient<Database>(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: {
    fetch: (input, init) => {
      const h = new Headers(init?.headers);
      if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
      h.set("apikey", key);
      return fetch(input, { ...init, headers: h });
    },
  },
});

const results = await refreshAllSources(admin, {
  minIntervalMinutes: Number(process.env.MIN_INTERVAL_MINUTES ?? 0),
  grantsGovDetailLimit: Number(process.env.GRANTS_GOV_DETAIL_LIMIT ?? 400),
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || undefined,
  aiModel: process.env.AI_SEARCH_MODEL || undefined,
  aiMinIntervalMinutes: process.env.AI_SEARCH_MIN_INTERVAL_MINUTES ? Number(process.env.AI_SEARCH_MIN_INTERVAL_MINUTES) : undefined,
  log: (m) => console.log(m),
});

console.table(results);
if (results.every((r) => !r.ok)) process.exit(1);
