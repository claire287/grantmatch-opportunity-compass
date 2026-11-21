// "Just opened" and "new" labels, so Kiron can apply early (many funders review on a rolling basis).
import type { Grant } from "./grants";

export const NEW_DAYS = 14;
const INITIAL_IMPORT_UNTIL = "2026-11-09T00:00:00Z";

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 86400000);

/** When the call opened (official date) or was first listed; null if it isn't new. */
export function newness(g: Grant, today = new Date().toISOString().slice(0, 10)): { label: string; days: number; kind: "opened" | "listed" } | null {
  if (g.status !== "Open") return null;
  if (g.opensOn && /^\d{4}-\d{2}-\d{2}$/.test(g.opensOn) && !g.openingEstimated) {
    const d = daysBetween(g.opensOn, today);
    if (d >= 0 && d <= NEW_DAYS) return { label: d === 0 ? "Opened today" : `Opened ${d} day${d === 1 ? "" : "s"} ago`, days: d, kind: "opened" };
    return null;
  }
  if (g.firstSeenAt && g.firstSeenAt > INITIAL_IMPORT_UNTIL && !g.id.startsWith("fd-")) {
    const d = daysBetween(g.firstSeenAt, today);
    if (d >= 0 && d <= NEW_DAYS) return { label: d === 0 ? "New today" : `New ${d} day${d === 1 ? "" : "s"} ago`, days: d, kind: "listed" };
  }
  return null;
}
