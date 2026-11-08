// AI web search for funding that the official databases don't cover: German and international
// foundations, Erasmus+ national agencies, national AMIF/ESF+ calls and corporate funders.
// Uses the Claude API with its web search tool. Needs ANTHROPIC_API_KEY; does nothing without it.
//
// Safeguards against invented results:
//  - every opportunity must link to a page on a website the search actually returned;
//  - closed calls (deadline in the past) are dropped;
//  - results are labelled "Found by AI search · verify" in the app.
import { createHash } from "node:crypto";
import type { Grant } from "../grants";
import { REGIONS, TYPES } from "../grants";
import { inferMissions, officialDate, plainText } from "../live-grants";

const API = "https://api.anthropic.com/v1/messages";
export const AI_MODEL_DEFAULT = "claude-haiku-5-5";

/** One request per theme; each may run a few searches. ~8 themes × 3 searches ≈ 24 searches per run. */
export const AI_THEMES: { label: string; brief: string }[] = [
  { label: "German foundations: refugees & education", brief: "German foundations (Stiftungen) with currently open calls for proposals (Ausschreibungen, Förderaufrufe) funding education, higher education access, or integration of refugees and migrants in Germany. Examples of funders to check: Robert Bosch Stiftung, Stiftung Mercator, VolkswagenStiftung, Joachim Herz Stiftung, Stifterverband, Deutsche Telekom Stiftung, Vodafone Stiftung, Körber-Stiftung." },
  { label: "Germany: digital education & skills", brief: "Open funding calls in Germany for digital education, digital skills, online learning or AI in education run by federal ministries (BMBF/BMFTR, BMAS), Länder, or foundations." },
  { label: "Erasmus+ national agencies & EU-funded national calls", brief: "Currently open Erasmus+ calls managed by German national agencies (NA DAAD, NA beim BIBB, JUGEND für Europa) and open national calls under AMIF or ESF+ in Germany (e.g. BAMF, BMAS ESF Plus programmes) relevant to adult education, higher education or integration of migrants." },
  { label: "International foundations: refugee education", brief: "International foundations and organisations with open grant calls for refugee education, displaced learners, or higher education access for refugees (e.g. Open Society Foundations, Mastercard Foundation, Porticus, IKEA Foundation, Education Cannot Wait, UNHCR partnerships)." },
  { label: "Corporate funders: digital skills & AI for good", brief: "Corporate foundations and tech companies with open grant programmes for nonprofits working on digital skills, AI literacy or edtech for underserved learners in Europe or globally (e.g. Google.org, Microsoft, SAP, Siemens Stiftung, Salesforce, Amazon)." },
  { label: "Women & migrant employment", brief: "Open grant calls in Europe funding employment, entrepreneurship or empowerment of women, especially refugee and migrant women." },
  { label: "Workforce integration of refugees", brief: "Open calls for proposals in Europe funding labour-market integration, vocational training, upskilling or employability programmes for refugees and migrants." },
  { label: "European foundations & networks", brief: "European philanthropic funders and networks with open calls on social inclusion, education or migration (e.g. European Cultural Foundation, King Baudouin Foundation, Fondation de France, EPIM, Network of European Foundations, Calouste Gulbenkian Foundation)." },
];

const INSTRUCTIONS = `You research grant funding for Kiron Open Higher Education, a Berlin-based nonprofit providing free online learning, digital skills and higher-education pathways to refugees and underserved learners (programmes include THRIVE for women's employment).

Use web search to find funding calls that are CURRENTLY OPEN or announced as UPCOMING for the theme below. Only include an opportunity if you saw its own web page in your search results.

Reply with ONLY a JSON array (no prose), at most 8 items, each:
{"name": string, "funder": string, "url": "the funder's own page for this call, exactly as found", "status": "Open"|"Upcoming", "deadline": "YYYY-MM-DD" or null, "opens_on": "YYYY-MM-DD" or null, "amount": number or null (maximum per grant), "currency": "EUR"|"USD"|"GBP"|"CHF" or null, "region": "Europe"|"Global"|"Africa"|"Middle East"|"Asia"|"North America", "type": "Foundation"|"Government"|"Corporate"|"Multilateral", "summary": "at most 2 short sentences", "eligibility": "at most 2 short sentences on who can apply"}

Rules: never invent calls, URLs, dates or amounts — use null when unknown. Skip closed calls, general "about us" pages, news articles, and calls clearly irrelevant to education, digital skills, employment or refugees. Return [] if nothing qualifies.`;

interface AiItem {
  name?: unknown; funder?: unknown; url?: unknown; status?: unknown; deadline?: unknown; opens_on?: unknown;
  amount?: unknown; currency?: unknown; region?: unknown; type?: unknown; summary?: unknown; eligibility?: unknown;
}
type Block = { type: string; text?: string; content?: unknown };

/** Pulls the JSON array out of the model's reply, tolerating a ```json fence or stray text. */
export function parseItems(text: string): AiItem[] {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1];
  const raw = fenced ?? text.slice(text.indexOf("["), text.lastIndexOf("]") + 1);
  try { const v = JSON.parse(raw); return Array.isArray(v) ? v : []; } catch { return []; }
}

/** Hostnames of every page the web search returned (results the model actually saw). */
export function searchedHosts(blocks: Block[]): Set<string> {
  const hosts = new Set<string>();
  for (const b of blocks) {
    if (b.type !== "web_search_tool_result" || !Array.isArray(b.content)) continue;
    for (const r of b.content as { url?: string }[]) {
      try { if (r.url) hosts.add(new URL(r.url).hostname.replace(/^www\./, "")); } catch { /* ignore */ }
    }
  }
  return hosts;
}

const str = (v: unknown, n = 400) => (typeof v === "string" ? plainText(v).slice(0, n) : "");

/** Validates one AI result. Returns null if it has no verifiable link, is closed, or lacks basics. */
export function mapAiItem(item: AiItem, hosts: Set<string>, fetchedAt: string): Grant | null {
  const name = str(item.name, 200), funder = str(item.funder, 120), rawUrl = str(item.url, 500);
  if (!name || !funder || !/^https?:\/\//i.test(rawUrl)) return null;
  let url: URL;
  try { url = new URL(rawUrl); } catch { return null; }
  // The link must be on a site that appeared in this search's results.
  if (!hosts.has(url.hostname.replace(/^www\./, ""))) return null;

  const today = fetchedAt.slice(0, 10);
  const deadline = officialDate(item.deadline);
  if (deadline && deadline < today) return null;
  const opensOn = officialDate(item.opens_on);
  const upcoming = item.status === "Upcoming" || (!!opensOn && opensOn > today);
  const amount = typeof item.amount === "number" && Number.isFinite(item.amount) && item.amount > 0 ? item.amount : 0;
  // Only EUR and USD amounts are shown; other currencies are kept as "not published" rather than converted.
  const currency = item.currency === "USD" ? "USD" : "EUR";
  const amountKnown = amount > 0 && (item.currency === "EUR" || item.currency === "USD");
  const summary = str(item.summary, 500), eligibility = str(item.eligibility, 400);
  const region = REGIONS.includes(String(item.region)) ? String(item.region) : "Europe";
  const type = TYPES.includes(String(item.type)) ? String(item.type) : "Foundation";

  return {
    id: `ai-${createHash("sha1").update(url.href.replace(/\/$/, "").toLowerCase()).digest("hex").slice(0, 16)}`,
    name, funder, region, type,
    missions: inferMissions(name, summary, summary), // short summaries: one mention is meaningful here
    amount: amountKnown ? amount : 0, amountKnown, currency,
    status: upcoming ? "Upcoming" : "Open", deadline: deadline ?? "Not announced", opensOn, openingEstimated: upcoming,
    url: url.href,
    eligibility: eligibility || "Not stated in the search result — check the funder's page.",
    description: summary || undefined, source: "official", fetchedAt,
  };
}

async function ask(apiKey: string, model: string, brief: string, maxSearches: number): Promise<Block[]> {
  const messages: { role: "user" | "assistant"; content: unknown }[] = [
    { role: "user", content: `Today is ${new Date().toISOString().slice(0, 10)}.\n\nTheme: ${brief}` },
  ];
  const blocks: Block[] = [];
  // The API may pause a long search turn; continue it a couple of times at most.
  for (let turn = 0; turn < 3; turn++) {
    const res = await fetch(API, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model, max_tokens: 4096, system: INSTRUCTIONS, messages,
        tools: [{ type: "web_search_20250305", name: "web_search", max_uses: maxSearches }],
      }),
      signal: AbortSignal.timeout(180000),
    });
    if (!res.ok) throw new Error(`Claude API returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { content: Block[]; stop_reason: string };
    blocks.push(...data.content);
    if (data.stop_reason !== "pause_turn") break;
    messages.push({ role: "assistant", content: data.content });
  }
  return blocks;
}

export interface AiSearchOptions { apiKey: string; model?: string | undefined; searchesPerTheme?: number | undefined; log?: ((m: string) => void) | undefined }

export async function fetchAiGrants(fetchedAt: string, o: AiSearchOptions): Promise<Grant[]> {
  const log = o.log ?? (() => {});
  const byId = new Map<string, Grant>();
  let failures = 0;
  for (const theme of AI_THEMES) {
    try {
      const blocks = await ask(o.apiKey, o.model ?? AI_MODEL_DEFAULT, theme.brief, o.searchesPerTheme ?? 3);
      const hosts = searchedHosts(blocks);
      const text = blocks.filter((b) => b.type === "text").map((b) => b.text ?? "").join("\n");
      const items = parseItems(text);
      const kept = items.map((i) => mapAiItem(i, hosts, fetchedAt)).filter((g): g is Grant => !!g);
      kept.forEach((g) => byId.set(g.id, g));
      log(`AI search · ${theme.label}: ${items.length} suggested, ${kept.length} kept after link/date checks`);
    } catch (error) {
      failures++;
      log(`AI search · ${theme.label}: failed — ${error instanceof Error ? error.message : "unknown error"}`);
    }
  }
  if (failures === AI_THEMES.length) throw new Error("Every AI search request failed");
  return [...byId.values()];
}
