// Förderinfo Bund: the German federal government's official feed of funding announcements
// (Förderbekanntmachungen), run by the Federal Ministry of Research (BMFTR). Free, public RSS.
import { createHash } from "node:crypto";
import type { Grant } from "../grants";
import { inferMissions, plainText } from "../live-grants";
import { fetchRss, writtenDate, type RssItem } from "./rss";

export const FOERDERINFO_FEED = "https://www.foerderinfo.bund.de/foerderinfo/de/services/rss/bekanntmachungen-alle/rssnewsfeed.xml";

const FUNDERS: [RegExp, string][] = [
  [/bmftr|bmbf/, "Federal Ministry of Research, Technology and Space (BMFTR)"],
  [/bmwk|bmwe|zim\.de/, "Federal Ministry for Economic Affairs (BMWE)"],
  [/bmas/, "Federal Ministry of Labour and Social Affairs (BMAS)"],
  [/bmfsfj|bmbfsfj/, "Federal Ministry for Education, Family, Seniors, Women and Youth"],
  [/bundesanzeiger/, "German federal government (Bundesanzeiger)"],
];

/** Announcements carry their application window, e.g. "(30.10.2026 - 29.01.2027)". */
export function applicationWindow(text: string): { opens?: string | undefined; closes?: string | undefined } {
  const m = /(\d{1,2}\.\d{1,2}\.\d{4})\s*[-–bis]+\s*(\d{1,2}\.\d{1,2}\.\d{4})/.exec(text);
  if (m) return { opens: writtenDate(m[1]!), closes: writtenDate(m[2]!) };
  const until = /(?:bis|frist|einreichung)[^0-9]{0,40}(\d{1,2}\.\d{1,2}\.\d{4})/i.exec(text);
  return { closes: until ? writtenDate(until[1]!) : undefined };
}

export function mapFoerderinfo(item: RssItem, fetchedAt: string): Grant | null {
  const today = fetchedAt.slice(0, 10);
  const title = plainText(item.title);
  const summary = plainText(item.description || item.content).slice(0, 600);
  const { opens, closes } = applicationWindow(`${item.title} ${summary}`);
  if (closes && closes < today) return null;
  // Without a stated deadline, keep only announcements from the last four months.
  const published = item.pubDate ? new Date(item.pubDate) : null;
  if (!closes && (!published || Number.isNaN(published.getTime()) || Date.now() - published.getTime() > 120 * 86400000)) return null;
  const host = (() => { try { return new URL(item.link).hostname; } catch { return ""; } })();
  return {
    id: `de-${createHash("sha1").update(item.link).digest("hex").slice(0, 16)}`,
    name: title.replace(/\s*\(\d{1,2}\.\d{1,2}\.\d{4}\s*[-–]\s*\d{1,2}\.\d{1,2}\.\d{4}\)\s*$/, ""),
    funder: FUNDERS.find(([re]) => re.test(host))?.[1] ?? "German federal government",
    programme: "Förderbekanntmachung (Förderinfo Bund)",
    region: "Europe",
    missions: inferMissions(title, summary, summary),
    type: "Government", amount: 0, amountKnown: false, currency: "EUR",
    status: opens && opens > today ? "Upcoming" : "Open",
    deadline: closes ?? "Not announced", opensOn: opens, openingEstimated: false,
    url: item.link,
    eligibility: "See the announcement (in German). German federal calls are generally open to organisations based in Germany; some require research or business partners.",
    description: summary || undefined, source: "official", fetchedAt,
  };
}

export async function fetchGermanFederal(fetchedAt: string, log: (m: string) => void = () => {}): Promise<Grant[]> {
  const items = await fetchRss(FOERDERINFO_FEED);
  const grants = items.map((i) => mapFoerderinfo(i, fetchedAt)).filter((g): g is Grant => !!g);
  log(`Förderinfo Bund: ${items.length} announcements in feed, ${grants.length} still open or upcoming`);
  for (const g of grants.slice(0, 3)) log(`  e.g. ${g.name.slice(0, 80)} · deadline ${g.deadline}`);
  return [...new Map(grants.map((g) => [g.id, g])).values()];
}
