import { createFileRoute } from "@tanstack/react-router";
import { Dashboard } from "@/components/grantmatch/Dashboard";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "GrantMatch AI — Discover & track grants" },
      { name: "description", content: "Discover, score, save, and track grant opportunities with clear demo vs verified labels." },
      { property: "og:title", content: "GrantMatch AI — Discover & track grants" },
      { property: "og:description", content: "Discover, score, save, and track grant opportunities." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Dashboard,
});
