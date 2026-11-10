import { describe, expect, it } from "vitest";
import { hasOpened, mapOfficialGrant, officialDate, openingCalendar, REFRESH_MS } from "@/lib/live-grants";
import { DEMO_GRANTS, SCORE_RULES, fundingAmount, scoreGrant } from "@/lib/grants";

const hit = { id: "123", title: "Education and refugee workforce", agency: "Example test agency", oppStatus: "forecasted", openDate: "01/01/2025" };
const fetchedAt = "2026-10-29T14:00:00Z";
const forecast = mapOfficialGrant(hit, { forecast: { estSynopsisPostingDateStr: "2026-11-20-00-00-00", estApplicationResponseDateStr: "2027-01-15-00-00-00" } }, fetchedAt);

describe("official funding rules", () => {
  it("refreshes source data every 4 hours", () => expect(REFRESH_MS).toBe(4 * 60 * 60 * 1000));
  it("uses forecast opening, not the older notice posting date", () => {
    expect(forecast.opensOn).toBe("2026-11-20"); expect(forecast.status).toBe("Upcoming"); expect(forecast.openingEstimated).toBe(true);
  });
  it("does not invent an opening when the forecast lacks one", () => {
    const g = mapOfficialGrant(hit, {}, fetchedAt); expect(g.opensOn).toBeUndefined(); expect(openingCalendar(g)).toBeNull();
  });
  it("does not mark a forecast open just because its estimated opening passed", () => {
    expect(mapOfficialGrant(hit, { forecast: { estSynopsisPostingDateStr: "2026-01-01" } }, fetchedAt).status).toBe("Upcoming");
  });
  it("labels official-source data separately from user verification", () => expect(forecast.source).toBe("official"));
  it("keeps unknown budgets unknown instead of zero funding", () => {
    expect(forecast.amountKnown).toBe(false); expect(fundingAmount(forecast)).toBe("Not published"); expect(scoreGrant(forecast, "all").amount).toBe(SCORE_RULES.funding.unknown);
  });
  it("keeps USD budgets without implying a EUR conversion", () => {
    const g = mapOfficialGrant({ ...hit, oppStatus: "posted" }, { synopsis: { awardCeiling: "75000" } }, fetchedAt);
    expect(g.currency).toBe("USD"); expect(g.amount).toBe(75000); expect(scoreGrant(g, "all").amount).toBe(SCORE_RULES.funding.unknown); // not treated as €75,000
  });
  it("derives closed status from official deadlines", () => {
    expect(mapOfficialGrant({ ...hit, oppStatus: "posted", closeDate: "10/28/2026" }, {}, fetchedAt).status).toBe("Closed");
  });
  it("rejects impossible calendar dates", () => expect(officialDate("2026-02-30")).toBeUndefined());
});

describe("opening reminders", () => {
  const watch = { status: "Upcoming", startedAt: fetchedAt };
  it("alerts when a watched upcoming grant becomes open", () => expect(hasOpened({ ...forecast, status: "Open" }, watch)).toBe(true));
  it("does not alert on an unconfirmed forecast date", () => expect(hasOpened(forecast, watch)).toBe(false));
  it("never creates opening alerts or calendar exports for fictional demos", () => {
    expect(hasOpened({ ...DEMO_GRANTS[0], status: "Open" }, watch)).toBe(false);
    expect(openingCalendar({ ...DEMO_GRANTS[0], status: "Upcoming", opensOn: "2026-11-20" })).toBeNull();
  });
  it("exports the announced date with a one-day-before calendar alarm", () => {
    const calendar = openingCalendar(forecast);
    expect(calendar).toContain("DTSTART;VALUE=DATE:20261120"); expect(calendar).toContain("DTEND;VALUE=DATE:20261121"); expect(calendar).toContain("TRIGGER:-P1D");
  });
});