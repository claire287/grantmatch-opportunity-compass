import { createFileRoute } from "@tanstack/react-router";
import { Dashboard, INITIAL_SEARCH } from "@/components/grantmatch/Dashboard";
import { fundingSourcesQuery, officialSearchQuery } from "@/lib/live-grants-query";

export const Route = createFileRoute("/")({
  // Start the first live search on the server so results arrive with the page.
  loader: ({ context }) => Promise.all([
    context.queryClient.ensureQueryData(officialSearchQuery(INITIAL_SEARCH)),
    context.queryClient.ensureQueryData(fundingSourcesQuery),
  ]),
  head: () => ({
    meta: [
      { title: "GrantMatch AI — Discover & track grants" },
      { name: "description", content: "Search live EU and U.S. official funding, compare fit scores, and track opening reminders in GrantMatch AI." },
      { property: "og:title", content: "GrantMatch AI — Discover & track grants" },
      { property: "og:description", content: "Official open and upcoming funding, transparent fit scores, and calendar opening reminders." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Dashboard,
});
