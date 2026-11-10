import { describe, expect, it } from "vitest";
import { mapEuResult, pickDeadline, EU_FORTHCOMING, EU_OPEN } from "@/lib/sources/eu-portal";
import { grantsGovChangeKey, grantsGovListing } from "@/lib/sources/grants-gov";
import { inferMissions } from "@/lib/live-grants";
import { fromRow, sourceOf, toRow } from "@/lib/opportunities";
import { refreshStatus } from "@/lib/refresh.server";
import { scoreGrant } from "@/lib/grants";

const fetchedAt = "2026-11-08T12:00:00Z";
const budget = JSON.stringify({ budgetTopicActionMap: { "123": [{ action: "ERASMUS-EDU-2027-PI-01 - Partnerships", maxContribution: 400000, deadlineDates: ["2027-03-05"] }] } });
const euOpen = {
  metadata: {
    identifier: ["ERASMUS-EDU-2027-PI-01"], title: ["Partnerships for inclusion of refugees in higher education"], type: ["1"],
    status: [EU_OPEN], startDate: ["2026-10-01T00:00:00.000+0200"], deadlineDate: ["2027-03-05T17:00:00.000+0100"],
    frameworkProgramme: ["43353764"], descriptionByte: ["<p>Supports <b>digital skills</b> &amp; learning for displaced students.</p>"],
    budgetOverview: [budget], keywords: ["social inclusion"],
  },
};

describe("EU Funding & Tenders Portal mapping", () => {
  const g = mapEuResult(euOpen, fetchedAt)!;
  it("maps an open call to an official European grant", () => {
    expect(g.id).toBe("eu-ERASMUS-EDU-2027-PI-01");
    expect(g.status).toBe("Open"); expect(g.region).toBe("Europe"); expect(g.programme).toBe("Erasmus+");
    expect(g.deadline).toBe("2027-03-05"); expect(g.source).toBe("official"); expect(g.currency).toBe("EUR");
  });
  it("links to the official topic page", () => expect(g.url).toContain("/topic-details/erasmus-edu-2027-pi-01"));
  it("uses the published per-grant ceiling as the amount", () => { expect(g.amount).toBe(400000); expect(g.amountKnown).toBe(true); });
  it("strips HTML from the official summary", () => expect(g.description).toBe("Supports digital skills & learning for displaced students."));
  it("tags missions named in the title", () => expect(g.missions).toEqual(expect.arrayContaining(["Refugee Support", "Education"])));
  it("does not tag from a single passing mention or from the portal's broad keyword labels", () => {
    expect(g.missions).not.toContain("Digital Literacy"); // "digital skills" appears once in the summary
    expect(g.missions).not.toContain("Economic Inclusion"); // only in the portal's keyword list
  });
  it("tags a mission mentioned repeatedly in the summary", () => {
    const x = mapEuResult({ metadata: { ...euOpen.metadata, descriptionByte: ["Builds digital skills. Digital literacy for teachers."] } }, fetchedAt)!;
    expect(x.missions).toContain("Digital Literacy");
  });
  it("treats EU calls as open to German organisations", () => expect(scoreGrant(g, "all").eligibility.level).toBe("eligible"));
  it("keeps unknown budgets unknown", () => {
    const x = mapEuResult({ metadata: { ...euOpen.metadata, budgetOverview: [""] } }, fetchedAt)!;
    expect(x.amountKnown).toBe(false); expect(x.amount).toBe(0);
  });
  it("marks forthcoming calls as upcoming with an estimated opening", () => {
    const x = mapEuResult({ metadata: { ...euOpen.metadata, status: [EU_FORTHCOMING], startDate: ["2027-01-15T00:00:00.000+0100"] } }, fetchedAt)!;
    expect(x.status).toBe("Upcoming"); expect(x.opensOn).toBe("2027-01-15"); expect(x.openingEstimated).toBe(true);
  });
  it("marks Global Europe (NDICI) calls as global", () => {
    expect(mapEuResult({ metadata: { ...euOpen.metadata, frameworkProgramme: ["45876777"] } }, fetchedAt)!.region).toBe("Global");
  });
  it("tags Erasmus+ calls as education even when the text doesn't say so", () => {
    expect(mapEuResult({ metadata: { ...euOpen.metadata, title: ["Cooperation partnerships"], descriptionByte: ["Partnerships."], keywords: [] } }, fetchedAt)!.missions).toContain("Education");
  });
  it("closes calls whose deadline has passed", () => {
    expect(mapEuResult({ metadata: { ...euOpen.metadata, deadlineDate: ["2026-01-01"], budgetOverview: [""] } }, fetchedAt)!.status).toBe("Closed");
  });
  it("drops procurement tenders but keeps grant calls of type 2", () => {
    expect(mapEuResult({ metadata: { identifier: ["EC-2026-OP-1"], title: ["Framework service contract for IT"], type: ["2"], status: [EU_OPEN] } }, fetchedAt)).toBeNull();
    expect(mapEuResult({ metadata: { identifier: ["EuropeAid/1"], title: ["Call for proposals: education in Jordan"], type: ["2"], status: [EU_OPEN] } }, fetchedAt)).not.toBeNull();
  });
  it("ignores records without an identifier or title", () => expect(mapEuResult({ metadata: {} }, fetchedAt)).toBeNull());
  it("picks the next upcoming deadline of a two-stage call", () => expect(pickDeadline(["2026-10-01", "2027-02-01", "2027-06-01"], "2026-11-08")).toBe("2027-02-01"));
});

describe("Grants.gov listings", () => {
  const hit = { id: "355001", title: "Adult education and refugee job training", agencyName: "Department of Labor", oppStatus: "posted", openDate: "10/01/2026", closeDate: "01/15/2027" };
  it("builds a usable record before full details are fetched", () => {
    const g = grantsGovListing(hit, fetchedAt);
    expect(g.funder).toBe("Department of Labor"); expect(g.deadline).toBe("2027-01-15"); expect(g.status).toBe("Open");
    expect(g.missions).toEqual(expect.arrayContaining(["Education", "Refugee Support", "Workforce Development"]));
  });
  it("changes its change key when dates or status change", () => {
    expect(grantsGovChangeKey(hit)).not.toBe(grantsGovChangeKey({ ...hit, closeDate: "02/01/2027" }));
  });
});

describe("database rows", () => {
  const g = mapEuResult(euOpen, fetchedAt)!;
  it("round-trips a grant through a row", () => {
    const back = fromRow(toRow(g, "eu-portal", { seenAt: fetchedAt }));
    expect(back).toMatchObject({ id: g.id, name: g.name, amount: 400000, deadline: "2027-03-05", programme: "Erasmus+", source: "official" });
  });
  it("stores missing deadlines as null, not text", () => expect(toRow({ ...g, deadline: "Not announced" }, "eu-portal", { seenAt: fetchedAt }).deadline).toBeNull());
  it("identifies the source from the id", () => { expect(sourceOf(g)).toBe("eu-portal"); expect(sourceOf({ id: "gov-1" })).toBe("grants.gov"); expect(sourceOf({ id: "csv1" })).toBeNull(); });
  it("closes stored grants once their deadline passes", () => expect(refreshStatus(g, "2027-03-06").status).toBe("Closed"));
  it("opens confirmed upcoming grants on their opening date, but not estimated ones", () => {
    const up = { ...g, status: "Upcoming", opensOn: "2026-11-01" };
    expect(refreshStatus({ ...up, openingEstimated: false }, "2026-11-08").status).toBe("Open");
    expect(refreshStatus({ ...up, openingEstimated: true }, "2026-11-08").status).toBe("Upcoming");
  });
});

describe("mission inference", () => {
  it("recognises migration and integration wording", () => expect(inferMissions("Integration of third-country nationals")).toContain("Refugee Support"));
  it("does not tag 'ai' inside other words", () => expect(inferMissions("Maintaining rail infrastructure")).not.toContain("AI & Technology"));
  it("ignores common false matches in long official texts", () => {
    expect(inferMissions("Strengthening EU cybersecurity capacities", "Supports deployment of secure systems and e-learning platforms. Data migration to the cloud.")).toEqual([]);
    expect(inferMissions("Bioeconomy places", "Integration of the gender dimension (sex and gender analysis) in research content is mandatory.")).toEqual([]);
    expect(inferMissions("Advanced materials", "New technologies developed with universities and industry.")).toEqual([]);
  });
  it("still finds real matches", () => {
    expect(inferMissions("Adult learning for refugees", "Improves employability of women and girls through vocational training.")).toEqual(expect.arrayContaining(["Refugee Support", "Education", "Workforce Development", "Women’s Empowerment"]));
  });
  it("ignores researcher fellowships for education and workforce", () => {
    expect(inferMissions("MSCA Doctoral Networks 2027", "Doctoral education and teaching; employability and employment of researchers.")).toEqual([]);
  });
  it("ignores medical research training awards", () => {
    expect(inferMissions("NIA Summer Research Education Program (R25 Clinical Trial Not Allowed)", "Education for students; careers.")).toEqual([]);
  });
  it("does not treat border security calls as refugee support", () => {
    expect(inferMissions("Effective management of EU external borders", "Migrants and migration flows; migration data.")).not.toContain("Refugee Support");
    expect(inferMissions("Scaling innovations in migration management")).toContain("Refugee Support");
  });
  it("only tags AI when it is about people, learning or skills", () => {
    expect(inferMissions("Autonomous Drive Ambition Cities - Apply AI", "Large-scale pilots of AI for vehicles.")).not.toContain("AI & Technology");
    expect(inferMissions("AI in learning environments", "Teachers and students using AI.")).toContain("AI & Technology");
    expect(inferMissions("Quantum Machine Learning", "Machine learning on quantum hardware.")).not.toContain("AI & Technology");
    expect(inferMissions("Data sharing for AI", "Supports the training and development of AI foundation models.")).not.toContain("AI & Technology");
  });
  it("only reads the opening of long summaries", () => expect(inferMissions("Grid upgrades", `${"x ".repeat(800)} refugees`)).toEqual([]));
});

describe("source fetching (network stubbed)", () => {
  it("pages through all EU results and sends JSON form parts", async () => {
    const { fetchEuGrants } = await import("@/lib/sources/eu-portal");
    const calls: { url: string; parts: string[] }[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      const form = init.body as FormData;
      calls.push({ url: String(url), parts: [...form.keys()] });
      const page = Number(new URL(String(url)).searchParams.get("pageNumber"));
      const results = Array.from({ length: page < 3 ? 100 : 20 }, (_, i) => ({ metadata: { ...euOpen.metadata, identifier: [`CALL-${page}-${i}`] } }));
      return new Response(JSON.stringify({ totalResults: 220, results }));
    }) as typeof fetch;
    try {
      const grants = await fetchEuGrants(fetchedAt);
      expect(grants).toHaveLength(220);
      expect(calls).toHaveLength(3);
      expect(calls[0]!.parts).toEqual(["query", "sort", "languages"]);
      expect(calls[0]!.url).toContain("apiKey=SEDIA");
    } finally { globalThis.fetch = real; }
  });

  it("pages through Grants.gov search until the hit count is reached", async () => {
    const { searchAllGrantsGov } = await import("@/lib/sources/grants-gov");
    const real = globalThis.fetch;
    const bodies: Record<string, unknown>[] = [];
    globalThis.fetch = (async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)); bodies.push(body);
      const n = body.startRecordNum === 0 ? 250 : 10;
      const oppHits = Array.from({ length: n }, (_, i) => ({ id: body.startRecordNum + i, title: "t", oppStatus: "posted" }));
      return new Response(JSON.stringify({ errorcode: 0, data: { hitCount: 260, oppHits } }));
    }) as typeof fetch;
    try {
      const hits = await searchAllGrantsGov();
      expect(hits).toHaveLength(260);
      expect(bodies[0]).toMatchObject({ oppStatuses: "forecasted|posted", fundingInstruments: "G|CA", rows: 250 });
    } finally { globalThis.fetch = real; }
  });
});

describe("Supabase URL clean-up", async () => {
  const { normalizeSupabaseUrl } = await import("@/lib/supabase-url");
  it("reduces pasted variants to the project address", () => {
    for (const v of ["https://abcd.supabase.co", "https://abcd.supabase.co/", "https://abcd.supabase.co/rest/v1/", " 'abcd.supabase.co' ", "\"https://abcd.supabase.co/rest/v1\""])
      expect(normalizeSupabaseUrl(v)).toBe("https://abcd.supabase.co");
  });
  it("returns nothing for empty input", () => expect(normalizeSupabaseUrl("  ")).toBeUndefined());
});
