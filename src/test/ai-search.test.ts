import { describe, expect, it } from "vitest";
import { AI_THEMES, fetchAiGrants, mapAiItem, parseItems, searchedHosts } from "@/lib/sources/ai-search";
import { sourceOf } from "@/lib/opportunities";

const fetchedAt = "2026-11-08T12:00:00Z";
const hosts = new Set(["bosch-stiftung.de", "daad.de"]);
const good = { name: "Zukunft Bildung: Open call", funder: "Robert Bosch Stiftung", url: "https://www.bosch-stiftung.de/en/call/education", status: "Open", deadline: "2027-01-31", amount: 150000, currency: "EUR", region: "Europe", type: "Foundation", summary: "Funds education projects for refugees in Germany. Supports digital learning for refugees.", eligibility: "Non-profits in Germany." };

describe("AI search safeguards", () => {
  it("keeps a call whose link is on a site the search returned", () => {
    const g = mapAiItem(good, hosts, fetchedAt)!;
    expect(g).toMatchObject({ funder: "Robert Bosch Stiftung", status: "Open", deadline: "2027-01-31", amount: 150000, amountKnown: true, currency: "EUR" });
    expect(sourceOf(g)).toBe("ai-search");
    expect(g.missions).toEqual(expect.arrayContaining(["Education", "Refugee Support"]));
  });
  it("drops links to sites the search never returned (possible invention)", () => expect(mapAiItem({ ...good, url: "https://made-up-fund.org/call" }, hosts, fetchedAt)).toBeNull());
  it("drops calls whose deadline has passed", () => expect(mapAiItem({ ...good, deadline: "2026-10-01" }, hosts, fetchedAt)).toBeNull());
  it("drops items without a name, funder or proper link", () => {
    expect(mapAiItem({ ...good, name: "" }, hosts, fetchedAt)).toBeNull();
    expect(mapAiItem({ ...good, url: "javascript:alert(1)" }, hosts, fetchedAt)).toBeNull();
  });
  it("keeps unknown values unknown and does not convert other currencies", () => {
    const g = mapAiItem({ ...good, amount: 5000, currency: "GBP", deadline: null }, hosts, fetchedAt)!;
    expect(g.amountKnown).toBe(false); expect(g.amount).toBe(0); expect(g.deadline).toBe("Not announced");
  });
  it("gives the same id to the same page", () => {
    expect(mapAiItem(good, hosts, fetchedAt)!.id).toBe(mapAiItem({ ...good, url: good.url + "/" }, hosts, fetchedAt)!.id);
  });
  it("reads the JSON list with or without a code fence", () => {
    expect(parseItems('```json\n[{"name":"a"}]\n```')).toHaveLength(1);
    expect(parseItems('Here you go: [{"name":"a"},{"name":"b"}]')).toHaveLength(2);
    expect(parseItems("no results")).toEqual([]);
  });
  it("collects hostnames from search results", () => {
    expect([...searchedHosts([{ type: "web_search_tool_result", content: [{ url: "https://www.daad.de/x" }] }, { type: "text", text: "" }])]).toEqual(["daad.de"]);
  });
});

describe("AI search requests (network stubbed)", () => {
  it("runs one request per theme, follows pause_turn, and keeps only verifiable results", async () => {
    const real = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async (_url: string, init: RequestInit) => {
      calls++;
      const body = JSON.parse(String(init.body));
      expect(body.tools[0]).toMatchObject({ type: "web_search_20250305", max_uses: 3 });
      expect((init.headers as Record<string, string>)["x-api-key"]).toBe("test-key");
      // First call pauses; every later call answers.
      if (calls === 1) return new Response(JSON.stringify({ stop_reason: "pause_turn", content: [{ type: "web_search_tool_result", content: [{ url: "https://www.bosch-stiftung.de/en" }] }] }));
      return new Response(JSON.stringify({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify([good, { ...good, name: "Fake", url: "https://invented.example/x" }]) }] }));
    }) as typeof fetch;
    try {
      const grants = await fetchAiGrants(fetchedAt, { apiKey: "test-key" });
      expect(calls).toBe(AI_THEMES.length + 1);
      expect(grants).toHaveLength(1); // the theme with search results keeps Bosch; the invented one is dropped everywhere
      expect(grants[0]!.name).toBe(good.name);
    } finally { globalThis.fetch = real; }
  });
  it("fails loudly only if every theme fails", async () => {
    const real = globalThis.fetch;
    globalThis.fetch = (async () => new Response("bad key", { status: 401 })) as typeof fetch;
    try { await expect(fetchAiGrants(fetchedAt, { apiKey: "x" })).rejects.toThrow(); }
    finally { globalThis.fetch = real; }
  });
});
