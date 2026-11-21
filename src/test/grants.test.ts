import { describe, expect, it } from "vitest";
import { DEMO_GRANTS, PROFILES, SCORE_RULES, grantsFromCSV, scoreGrant, type Grant } from "@/lib/grants";

const demo = DEMO_GRANTS[0]!;
const official = (o: Partial<Grant>): Grant => ({ ...demo, id: "eu-TEST-01", source: "official", region: "Europe", currency: "EUR", amountKnown: true, ...o });

describe("grant scoring", () => {
  it("has maximums that add up to 100", () => {
    const R = SCORE_RULES;
    expect(R.mission.max + R.funding.max).toBe(100);
  });
  it("never shows a part above its maximum, and the parts add up to the subtotal (any grant, any profile)", () => {
    const variants: Partial<Grant>[] = [{}, { missions: [] }, { amount: 10_000_000 }, { status: "Upcoming" }, { id: "gov-1", currency: "USD", region: "North America" }, { id: "fn-1", name: "Community Grant (United Kingdom)" }];
    for (const g of [...DEMO_GRANTS, ...variants.map(official)]) for (const profile of Object.keys(PROFILES)) {
      const s = scoreGrant(g, profile);
      for (const p of s.parts) { expect(p.points).toBeLessThanOrEqual(p.max); expect(p.points).toBeGreaterThanOrEqual(0); }
      expect(s.parts.reduce((n, p) => n + p.points, 0)).toBe(s.subtotal);
      expect(s.total).toBeLessThanOrEqual(100);
      expect(s.total).toBe(s.cap ? Math.min(s.subtotal, s.cap.limit) : s.subtotal);
    }
  });
  it("gives mission fit 63 for three matching missions, and the full 75 when one is in the title", () => {
    const three = ["Refugee Support", "Education", "Digital Literacy"];
    expect(scoreGrant(official({ name: "Partnership call 2027", missions: three }), "all").mission).toBe(SCORE_RULES.mission.byOverlap[3]);
    expect(scoreGrant(official({ name: "Higher education for refugees", missions: three }), "all").mission).toBe(SCORE_RULES.mission.max);
  });
  it("ranks a call about the mission above one that only mentions it in the summary", () => {
    const about = official({ name: "Refugee education partnerships", missions: ["Refugee Support"] });
    const mentions = official({ name: "Forest research cooperation", missions: ["Refugee Support"] });
    expect(scoreGrant(about, "refugee").total).toBeGreaterThan(scoreGrant(mentions, "refugee").total);
  });
  it("gives 25 funding points at the EUR 50000 threshold, 8 below, a neutral 13 when unknown or USD", () => {
    expect(scoreGrant(official({ amount: 50000 }), "all").amount).toBe(25);
    expect(scoreGrant(official({ amount: 49999 }), "all").amount).toBe(8);
    expect(scoreGrant(official({ amountKnown: false }), "all").amount).toBe(13);
    expect(scoreGrant(official({ currency: "USD" }), "all").amount).toBe(13);
  });
  it("gives the same fit score whether a grant is open, upcoming or closed", () => {
    const scores = (["Open", "Upcoming", "Closed"] as const).map((status) => scoreGrant(official({ status }), "all"));
    expect(new Set(scores.map((s) => s.total)).size).toBe(1);
    expect(scores[0]!.parts.map((p) => p.key)).not.toContain("status");
  });
  it("scores a strong, eligible EU grant at 100", () => {
    expect(scoreGrant(official({ name: "Digital skills and higher education for refugees", missions: ["Refugee Support", "Education", "Digital Literacy"], amount: 400000, status: "Open" }), "all").total).toBe(100);
  });
  it("never ranks a grant with no mission match above one with a match", () => {
    const off = official({ missions: ["AI & Technology"], amount: 5_000_000, status: "Open" });
    const on = official({ name: "Partnership call", missions: ["Refugee Support"], amount: 1000, status: "Upcoming" });
    expect(scoreGrant(off, "refugee").total).toBe(25);
    expect(scoreGrant(on, "refugee").total).toBeGreaterThan(scoreGrant(off, "refugee").total);
  });
  it("keeps eligibility out of the score (ineligible grants are hidden, not scored down)", () => {
    const missions = ["Refugee Support", "Education", "Digital Literacy"];
    const uk = scoreGrant(official({ id: "fn-x", name: "Refugee education grants for charities (United Kingdom)", missions, amount: 100000 }), "all");
    const de = scoreGrant(official({ id: "fn-y", name: "Refugee education grants for charities (Germany)", missions, amount: 100000 }), "all");
    expect(uk.eligibility.level).toBe("ineligible");
    expect(de.eligibility.level).toBe("eligible");
    expect(uk.total).toBe(de.total);
    expect(uk.parts.map((p) => p.key)).toEqual(["mission", "funding"]);
  });
  it("leaves out the donor and document parts until the team adds them, so scores stay out of 100", () => {
    const s = scoreGrant(official({ funder: "Avery Dennison Foundation" }), "all", { donors: ["Avery Dennison Foundation"], kironTerms: [{ term: "refugees", weight: 1 }] });
    expect(s.parts.map((p) => p.key)).toEqual(["mission", "funding", "relationship", "similarity"]);
    expect(s.parts.reduce((n, p) => n + p.max, 0)).toBe(100);
    expect(s.knownFunder).toBe("Avery Dennison Foundation");
    expect(s.parts.find((p) => p.key === "relationship")!.points).toBe(10);
    const other = scoreGrant(official({ funder: "Someone Else" }), "all", { donors: ["Avery Dennison Foundation"] });
    expect(other.knownFunder).toBeNull();
    expect(other.parts.find((p) => p.key === "relationship")!.points).toBe(0);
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
