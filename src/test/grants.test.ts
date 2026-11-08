import { describe, expect, it } from "vitest";
import { DEMO_GRANTS, grantsFromCSV, scoreGrant } from "@/lib/grants";

describe("grant scoring", () => {
  it("scores the Migrant Employment Pathways demo at 90 for refugee profile", () => {
    const g = DEMO_GRANTS.find((x) => x.name === "Migrant Employment Pathways");
    if (!g) throw new Error("Missing demo fixture");
    expect(scoreGrant(g, "refugee").total).toBe(90);
  });
  it("gives non-Europe/Global regions only 5 geography points", () => {
    const g = DEMO_GRANTS.find((x) => x.region === "North America");
    if (!g) throw new Error("Missing demo fixture");
    expect(scoreGrant(g, "all").geography).toBe(5);
  });
  it("gives mission fit 55 points with three overlapping missions", () => expect(scoreGrant(DEMO_GRANTS[0], "all").mission).toBe(55));
  it("gives funding 10 points at the EUR 50000 threshold", () => expect(scoreGrant({ ...DEMO_GRANTS[0], amount: 50000 }, "all").amount).toBe(10));
  it("never ranks a grant with no mission match above one with a match", () => {
    const off = { ...DEMO_GRANTS[0], missions: ["AI & Technology"], amount: 5_000_000, status: "Open" };
    const on = { ...DEMO_GRANTS[0], missions: ["Refugee Support"], region: "North America", amount: 1000, status: "Upcoming" };
    expect(scoreGrant(off, "refugee").total).toBe(25);
    expect(scoreGrant(on, "refugee").total).toBeGreaterThan(scoreGrant(off, "refugee").total);
  });
  it("preserves status weight of 10 when open and 5 when upcoming", () => {
    expect(scoreGrant({ ...DEMO_GRANTS[0], status: "Open" }, "all").status).toBe(10);
    expect(scoreGrant({ ...DEMO_GRANTS[0], status: "Upcoming" }, "all").status).toBe(5);
  });
});

describe("CSV import", () => {
  it("imports rows as unverified user grants and drops bad urls", () => {
    const csv = 'name,funder,region,missions,type,amount,status,url\n"A, B",F,Europe,Education|AI & Technology,Foundation,1000,Open,javascript:x';
    const { grants } = grantsFromCSV(csv);
    expect(grants).toHaveLength(1);
    expect(grants[0].name).toBe("A, B");
    expect(grants[0].source).toBe("user");
    expect(grants[0].url).toBe("");
  });
  it("rejects CSV missing required columns", () => {
    expect(grantsFromCSV("name,funder\nx,y").error).toBeTruthy();
  });
});
