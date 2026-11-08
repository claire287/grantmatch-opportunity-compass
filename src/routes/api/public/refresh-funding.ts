import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Manual or external-scheduler trigger. Requires `Authorization: Bearer <CRON_SECRET>`.
// The 4-hourly schedule normally runs from GitHub Actions instead (see README).
export const Route = createFileRoute("/api/public/refresh-funding")({
  server: { handlers: { POST: async ({ request }) => {
    const denied = await authenticateCronRequest(request);
    if (denied) return denied;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { refreshAllSources } = await import("@/lib/refresh.server");
    // Grants.gov detail reads are capped lower here to stay within serverless time limits.
    const results = await refreshAllSources(supabaseAdmin, { minIntervalMinutes: 60, grantsGovDetailLimit: 100 });
    return Response.json({ ok: results.some((r) => r.ok), results });
  } } },
});
