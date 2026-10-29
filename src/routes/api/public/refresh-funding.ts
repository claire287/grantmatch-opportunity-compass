import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/refresh-funding")({
  server: { handlers: { POST: async ({ request }) => {
    const denied = await authenticateCronRequest(request);
    if (denied) return denied;
    const { refreshFunding } = await import("@/lib/live-grants.server");
    await refreshFunding();
    return Response.json({ ok: true });
  } } },
});