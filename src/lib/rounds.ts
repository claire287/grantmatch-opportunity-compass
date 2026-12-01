// The same call can appear more than once: the EU portal lists each round (e.g. 2026 and 2027
// deadlines) as its own call, and aggregators sometimes repeat a listing. On screen these are shown
// as one card with the other rounds noted on it.
import type { Grant } from "./grants";

export const callKey = (g: Pick<Grant, "name" | "funder">) => `${g.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()}|${g.funder.toLowerCase().trim()}`;

const dl = (g: Grant) => (/^\d{4}-\d{2}-\d{2}$/.test(g.deadline) ? g.deadline : "9999");
const statusRank = (g: Grant) => (g.status === "Open" ? 0 : g.status === "Upcoming" ? 1 : 2);

/** One grant per call (open before upcoming, then the soonest deadline), in the list's order; `others` holds the rest of each group. */
export function groupRounds(list: Grant[]): { shown: Grant[]; others: Map<string, Grant[]> } {
  const groups = new Map<string, Grant[]>();
  for (const g of list) { const k = callKey(g); const arr = groups.get(k); if (arr) arr.push(g); else groups.set(k, [g]); }
  const shown: Grant[] = [];
  const others = new Map<string, Grant[]>();
  const done = new Set<string>();
  for (const g of list) {
    const k = callKey(g);
    if (done.has(k)) continue;
    done.add(k);
    const group = [...groups.get(k)!].sort((a, b) => statusRank(a) - statusRank(b) || dl(a).localeCompare(dl(b)));
    shown.push(group[0]!);
    if (group.length > 1) others.set(group[0]!.id, group.slice(1));
  }
  return { shown, others };
}
