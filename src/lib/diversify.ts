// Keeps a ranked list from being one kind of funder end to end (e.g. only EU calls, which often need
// consortia): a grant of a different funder type moves up when it scores almost as well.
import type { Grant } from "./grants";

export const funderKind = (g: Grant) => (g.type === "Foundation" || g.type === "Corporate" ? "private" : g.id.startsWith("eu-") ? "eu" : g.type === "Government" ? "government" : "other");

/**
 * Re-orders `ranked` (best first) so that no more than `run` grants of the same funder kind follow
 * each other while another kind within `slack` points is waiting. Scores are not changed.
 */
export function diversify<T extends { g: Grant; s: number }>(ranked: T[], run = 2, slack = 12): T[] {
  const rest = [...ranked];
  const out: T[] = [];
  while (rest.length) {
    const tail = out.slice(-run).map((x) => funderKind(x.g));
    const same = tail.length === run && tail.every((k) => k === tail[0]);
    let i = 0;
    if (same) {
      const j = rest.findIndex((x) => funderKind(x.g) !== tail[0] && x.s >= rest[0]!.s - slack);
      if (j > 0) i = j;
    }
    out.push(rest.splice(i, 1)[0]!);
  }
  return out;
}
