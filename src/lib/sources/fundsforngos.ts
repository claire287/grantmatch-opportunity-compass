// fundsforNGOs: a free listing of open grant calls for NGOs worldwide (foundations, UN agencies,
// embassies, governments). Read through its public RSS feeds. It is an aggregator, so results are
// labelled "via fundsforNGOs · verify" and link to the listing, which names and links the funder.
import { createHash } from "node:crypto";
import type { Grant } from "../grants";
import { inferMissions, plainText } from "../live-grants";
import { fetchRss, writtenDate, type RssItem } from "./rss";

/** Topic feeds most relevant to Kiron, plus the general latest-calls feed. Each returns the newest listings. */
export const FUNDSFORNGOS_FEEDS = [
  "https://www2.fundsforngos.org/category/refugee-asylum-seekers/feed/",
  "https://www2.fundsforngos.org/category/education/feed/",
  "https://www2.fundsforngos.org/category/women/feed/",
  "https://www2.fundsforngos.org/category/youth-adolescents/feed/",
  "https://www2.fundsforngos.org/category/information-technology/feed/",
  "https://www2.fundsforngos.org/category/employment-labour/feed/",
  "https://www2.fundsforngos.org/category/europe/feed/",
  "https://www2.fundsforngos.org/feed/",
];
const PAGES_PER_FEED = 3;

const COUNTRY_REGIONS: [RegExp, string][] = [
  [/\b(europe|eu|germany|france|italy|spain|greece|poland|ukraine|moldova|romania|bulgaria|netherlands|belgium|austria|sweden|portugal|ireland|uk|united kingdom|balkans|serbia|bosnia|albania|kosovo|north macedonia|montenegro|georgia|armenia|türkiye|turkey)\b/, "Europe"],
  [/\b(africa|nigeria|kenya|uganda|ethiopia|sudan|south sudan|somalia|ghana|senegal|mali|niger|chad|cameroon|tanzania|rwanda|burundi|drc|congo|mozambique|malawi|zambia|zimbabwe|south africa|mauritania|burkina faso|sierra leone|liberia|libya|tunisia|morocco|egypt|algeria)\b/, "Africa"],
  [/\b(middle east|jordan|lebanon|syria|iraq|yemen|palestine|gaza|west bank|iran)\b/, "Middle East"],
  [/\b(pacific|papua new guinea|solomon islands|vanuatu|fiji|samoa|tonga|timor-leste)\b/, "Asia"],
  [/\b(asia|india|pakistan|bangladesh|afghanistan|nepal|sri lanka|myanmar|thailand|indonesia|philippines|vietnam|cambodia|malaysia|china|mongolia|central asia|kazakhstan|kyrgyzstan|tajikistan|uzbekistan)\b/, "Asia"],
  [/\b(united states|usa|u\.s\.|mexico|latin america|colombia|peru|ecuador|venezuela|brazil|guatemala|honduras|el salvador|haiti)\b/, "North America"],
];

/** Listings state the deadline in their text, e.g. "Deadline: 31-Aug-2027". */
export function listingDeadline(text: string): string | undefined {
  const m = /deadline\s*[:\-–]?\s*([^\n<.]{4,40})/i.exec(text);
  return m ? writtenDate(m[1]!) : undefined;
}

export function mapFundsForNgos(item: RssItem, fetchedAt: string): Grant | null {
  const today = fetchedAt.slice(0, 10);
  const title = plainText(item.title);
  const text = plainText(`${item.description} ${item.content}`);
  const deadline = listingDeadline(text);
  if (deadline && deadline < today) return null;
  // Listings without a readable deadline are kept only while recent.
  const published = item.pubDate ? new Date(item.pubDate) : null;
  if (!deadline && (!published || Number.isNaN(published.getTime()) || Date.now() - published.getTime() > 45 * 86400000)) return null;
  // Skip roundups and articles that are not a single call ("Top 10 donors…", "How to write…").
  if (/^(top \d+|how to|\d+ (ways|tips)|tips for|guide to)/i.test(title)) return null;

  // Short excerpt only; the full listing is one click away.
  const excerpt = text.replace(/deadline\s*[:\-–]?\s*[^\n.]{4,40}/i, "").replace(/\s*\[?(read more|continue reading)[^\]]*\]?.*$/i, "").trim();
  const summary = excerpt.length > 300 ? `${excerpt.slice(0, 300).replace(/\s+\S*$/, "")}…` : excerpt;
  // The place is usually after the last dash or in brackets ("… – Papua New Guinea", "… (Mali)");
  // reading that first avoids funder names like "Canada Fund" deciding the region.
  const place = (/\(([^)]+)\)\s*$/.exec(title)?.[1] ?? /[–-]\s*([^–-]+)$/.exec(title)?.[1] ?? "").toLowerCase();
  const region = COUNTRY_REGIONS.find(([re]) => re.test(place))?.[1]
    ?? COUNTRY_REGIONS.find(([re]) => re.test(`${title} ${item.categories.join(" ")}`.toLowerCase()))?.[1] ?? "Global";
  return {
    id: `fn-${createHash("sha1").update(item.link.replace(/\/$/, "")).digest("hex").slice(0, 16)}`,
    name: title, funder: "See listing (via fundsforNGOs)",
    region, missions: inferMissions(title, summary, `${summary} ${item.categories.join(" ")}`),
    type: "Foundation", amount: 0, amountKnown: false, currency: "EUR",
    status: "Open", deadline: deadline ?? "Not announced", openingEstimated: false,
    url: item.link,
    eligibility: "See the listing for eligible countries and applicant types, then confirm on the funder's own website.",
    description: summary || undefined, source: "official", fetchedAt,
  };
}

export async function fetchFundsForNgos(fetchedAt: string, log: (m: string) => void = () => {}): Promise<Grant[]> {
  const byId = new Map<string, Grant>();
  let okFeeds = 0;
  for (const feed of FUNDSFORNGOS_FEEDS) {
    let items = 0, kept = 0;
    for (let page = 1; page <= PAGES_PER_FEED; page++) {
      try {
        // Be polite: the site blocks rapid bursts of requests.
        await new Promise((r) => setTimeout(r, 4000));
        const list = await fetchRss(page === 1 ? feed : `${feed}?paged=${page}`);
        if (!list.length) break;
        items += list.length;
        for (const i of list) { const g = mapFundsForNgos(i, fetchedAt); if (g) { byId.set(g.id, g); kept++; } }
        if (page === 1) okFeeds++;
      } catch (error) {
        if (page === 1) log(`fundsforNGOs ${feed.replace(/^https:\/\/www2\.fundsforngos\.org/, "")}: failed — ${error instanceof Error ? error.message : "error"}`);
        break;
      }
    }
    if (items) log(`fundsforNGOs ${feed.replace(/^https:\/\/www2\.fundsforngos\.org/, "")}: ${items} listings, ${kept} open`);
  }
  if (!okFeeds) throw new Error("No fundsforNGOs feed could be read");
  const grants = [...byId.values()];
  for (const g of grants.slice(0, 3)) log(`  e.g. ${g.name.slice(0, 80)} · ${g.region} · deadline ${g.deadline}`);
  return grants;
}
