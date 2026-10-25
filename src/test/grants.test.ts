import { describe, expect, it } from "vitest";
import { DEMO_GRANTS, grantsFromCSV, scoreGrant } from "@/lib/grants";

describe("grant scoring", () => {
  it("scores the Migrant Employment Pathways demo at 85 for refugee profile", () => {
    const g = DEMO_GRANTS.find((x) => x.name === "Migrant Employment Pathways")!;
    expect(scoreGrant(g, "refugee").total).toBe(85);
  });
  it("gives non-Europe/Global regions only 5 geography points", () => {
    const g = DEMO_GRANTS.find((x) => x.region === "North America")!;
    expect(scoreGrant(g, "all").geography).toBe(5);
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
