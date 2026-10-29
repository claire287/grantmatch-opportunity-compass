import { createFileRoute } from "@tanstack/react-router";
import { Dashboard } from "@/components/grantmatch/Dashboard";
import { officialFundingQuery } from "@/lib/live-grants-query";

export const Route = createFileRoute("/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(officialFundingQuery),
  head: () => ({
    meta: [
      { title: "GrantMatch AI — Discover & track grants" },
      { name: "description", content: "Discover official open and upcoming funding, compare fit scores, and track opening reminders in GrantMatch AI." },
      { property: "og:title", content: "GrantMatch AI — Discover & track grants" },
      { property: "og:description", content: "Official open and upcoming funding, transparent fit scores, and calendar opening reminders." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Dashboard,
});
