import { describe, expect, it } from "vitest";
import { parseRss, writtenDate } from "@/lib/sources/rss";
import { applicationWindow, mapFoerderinfo } from "@/lib/sources/german-federal";
import { listingDeadline, mapFundsForNgos } from "@/lib/sources/fundsforngos";
import { inferMissions } from "@/lib/live-grants";
import { sourceOf } from "@/lib/opportunities";

const fetchedAt = "2026-11-08T12:00:00Z";
const recent = "Sat, 01 Nov 2026 09:00:00 +0100";
const feed = `<?xml version="1.0"?><rss><channel><title>t</title>
<item><title><![CDATA[Soziale Innovationen und Künstliche Intelligenz zusammen denken (30.10.2026 - 29.01.2027)]]></title>
<link>https://www.bmftr.bund.de/SharedDocs/Bekanntmachungen/DE/2026/10/123.html</link><pubDate>Fri, 30 Oct 2026 10:00:00 +0100</pubDate>
<description>Gefördert werden Vorhaben zur digitalen Bildung und Teilhabe von Geflüchteten &amp; Zugewanderten.</description></item>
<item><title>Alte Bekanntmachung (01.01.2026 - 31.03.2026)</title><link>https://www.bmftr.bund.de/old.html</link><description>x</description></item>
</channel></rss>`;

describe("RSS reading", () => {
  it("reads items, CDATA and entities", () => {
    const items = parseRss(feed);
    expect(items).toHaveLength(2);
    expect(items[0]!.title).toContain("Künstliche Intelligenz");
    expect(items[0]!.description).toContain("Geflüchteten & Zugewanderten");
  });
  it("reads common written dates", () => {
    expect(writtenDate("29.01.2027")).toBe("2027-01-29");
    expect(writtenDate("31-Aug-2027")).toBe("2027-08-31");
    expect(writtenDate("31 August 2027")).toBe("2027-08-31");
    expect(writtenDate("August 31, 2027")).toBe("2027-08-31");
    expect(writtenDate("31. März 2027")).toBe("2027-03-31");
    expect(writtenDate("rolling")).toBeUndefined();
  });
});

describe("German federal announcements (Förderinfo Bund)", () => {
  const [open, old] = parseRss(feed);
  it("reads the application window from the title", () => expect(applicationWindow(open!.title)).toEqual({ opens: "2026-10-30", closes: "2027-01-29" }));
  it("maps an open announcement with German mission terms", () => {
    const g = mapFoerderinfo(open!, fetchedAt)!;
    expect(g.name).toBe("Soziale Innovationen und Künstliche Intelligenz zusammen denken");
    expect(g.deadline).toBe("2027-01-29"); expect(g.status).toBe("Open"); expect(g.region).toBe("Europe");
    expect(g.funder).toContain("BMFTR"); expect(sourceOf(g)).toBe("de-bund");
    expect(g.missions).toEqual(expect.arrayContaining(["Refugee Support", "Education", "Digital Literacy", "AI & Technology"]));
  });
  it("drops announcements whose window has closed", () => expect(mapFoerderinfo(old!, fetchedAt)).toBeNull());
});

describe("fundsforNGOs listings", () => {
  const item = (o: Partial<{ title: string; link: string; pubDate: string; description: string; categories: string[] }>) =>
    ({ title: "Call for Proposals: Digital skills for refugee women (Greece)", link: "https://www2.fundsforngos.org/latest-funds-for-ngos/digital-skills-refugee-women/", pubDate: recent, description: "Deadline: 15-Jan-2027 The foundation invites NGOs to support digital skills training for refugee women. [Read more…]", content: "", categories: ["Refugee & Asylum Seekers", "Women"], ...o });
  it("maps an open listing with its deadline, region and missions", () => {
    const g = mapFundsForNgos(item({}), fetchedAt)!;
    expect(g.deadline).toBe("2027-01-15"); expect(g.region).toBe("Europe"); expect(sourceOf(g)).toBe("fundsforngos");
    expect(g.missions).toEqual(expect.arrayContaining(["Refugee Support", "Digital Literacy", "Women’s Empowerment"]));
    expect(g.description).not.toMatch(/deadline|read more/i);
  });
  it("drops listings whose deadline passed", () => expect(mapFundsForNgos(item({ description: "Deadline: 31-Aug-2025 text" }), fetchedAt)).toBeNull());
  it("drops old listings without a readable deadline", () => expect(mapFundsForNgos(item({ description: "Rolling.", pubDate: "Mon, 01 Jan 2024 00:00:00 +0000" }), fetchedAt)).toBeNull());
  it("skips roundup articles", () => expect(mapFundsForNgos(item({ title: "Top 10 Donors for Refugee Education" }), fetchedAt)).toBeNull());
  it("finds deadlines in several formats", () => {
    expect(listingDeadline("Deadline: 4 February 2027")).toBe("2027-02-04");
    expect(listingDeadline("Application deadline – March 3, 2027.")).toBe("2027-03-03");
  });
  it("reads the region from the place, not the funder's name", () => {
    expect(mapFundsForNgos(item({ title: "Canada Fund for Local Initiatives – Papua New Guinea", categories: [] }), fetchedAt)!.region).toBe("Asia");
  });
  it("tags African country calls to Africa", () => expect(mapFundsForNgos(item({ title: "Call for Proposals: Education in Mali" }), fetchedAt)!.region).toBe("Africa"));
});

describe("German mission terms", () => {
  it("does not read 'Abbildung' (illustration) as education", () => expect(inferMissions("Abbildung der Daten")).not.toContain("Education"));
  it("treats German border-security calls as not refugee support", () => expect(inferMissions("Grenzsicherheit und Migration")).not.toContain("Refugee Support"));
});

describe("feeds that redirect to set a cookie", () => {
  it("keeps the cookie and stops looping", async () => {
    const { fetchWithCookies } = await import("@/lib/sources/rss");
    const real = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async (_url: string, init: RequestInit) => {
      calls++;
      const cookie = new Headers(init.headers).get("cookie");
      if (cookie?.includes("seen=1")) return new Response("<rss><channel></channel></rss>", { status: 200 });
      return new Response("", { status: 302, headers: { location: "/feed/", "set-cookie": "seen=1; Path=/" } });
    }) as typeof fetch;
    try {
      const res = await fetchWithCookies("https://example.org/feed/");
      expect(res.status).toBe(200);
      expect(calls).toBe(2);
    } finally { globalThis.fetch = real; }
  });
});
