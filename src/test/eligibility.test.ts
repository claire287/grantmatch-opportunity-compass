import { describe, expect, it } from "vitest";
import { assessEligibility } from "@/lib/eligibility";
import { currentStatus } from "@/lib/opportunities";
import type { Grant } from "@/lib/grants";

const base: Grant = { id: "fn-1", name: "", funder: "See listing (via fundsforNGOs)", region: "Global", missions: [], type: "Foundation", amount: 0, amountKnown: false, currency: "EUR", status: "Open", deadline: "2027-01-31", url: "https://example.org", eligibility: "", source: "official" };
const fn = (name: string, description = "") => assessEligibility({ ...base, name, description });
const gov = (eligibility: string, funder = "National Institutes of Health") => assessEligibility({ ...base, id: "gov-1", funder, eligibility });
const eu = (o: Partial<Grant> = {}) => assessEligibility({ ...base, id: "eu-X", funder: "European Commission", region: "Europe", ...o });

describe("eligibility for a Germany-based nonprofit: listings", () => {
  it.each([
    ["Small Grants for Community Impact (United Kingdom)"],
    ["Applications open for London Luton Airport Community Trust Fund (UK)"],
    ["Request for Applications: Go! London X MMC Fund (UK)"],
    ["Open Call for Schools Grant Programme (United States)"],
    ["Guidelines for Brownfield Cleanup Grants (United Statesnited Sta)"],
    ["Submit Applications for Community Grants Program in Canada"],
    ["Open Call for Community Grants Programme (Australia)"],
    ["Call for Applications: Regional Creatives Fund (Ireland)"],
    ["Project Grants for Education Providers in Finland"],
    ["Apply Now: International Linkages Grant Call 1 (United Kingdom)"],
    ["Open Call: Canada Fund for Local Initiatives – Papua New Guinea"],
    ["RFAs: Circular Industry Support Program for Egyptian SMEs"],
    ["Doctoral Personnel Awards for Black Scholars (Canada)"],
    ["Michael Jacobs Travel Writing Grant"],
    ["Top Grants Offering Flexible and Unrestricted Project Funding"],
  ])("not eligible: %s", (name) => expect(fn(name).level).toBe("ineligible"));

  it("names the host country correctly (Papua New Guinea is not Guinea)", () => expect(fn("Open Call: Canada Fund for Local Initiatives – Papua New Guinea").reason).toContain("Asia-Pacific"));
  it("keeps capitals in nationality reasons", () => expect(fn("Support Program for Egyptian SMEs").reason).toBe("For Egyptian SMEs only."));
  it("marks calls that name Germany as eligible", () => expect(fn("Call for NGOs in Germany, Austria and Poland").level).toBe("eligible"));
  it("hides calls for another country's organisations (Kiron is based in Germany)", () => expect(fn("Call for Proposals: Civil Society Organisations in Kyrgyzstan").level).toBe("ineligible"));
  it("still asks to check calls in the Middle East, where Kiron has run programmes", () => expect(fn("Call for Proposals: Education for refugees in Jordan").level).toBe("check"));
  it("asks to check when no country is stated", () => expect(fn("Applications Open for Restack Open Internet Stack Grants").level).toBe("check"));
});

describe("eligibility: Grants.gov", () => {
  it("U.S.-only by default", () => expect(gov("Nonprofits having a 501(c)(3) status with the IRS").level).toBe("ineligible"));
  it("explicit exclusion of foreign organisations", () => {
    expect(gov("Foreign entities are not eligible to compete for, or receive, awards made under this announcement.").level).toBe("ineligible");
    expect(gov("Those not eligible include, but are not limited to, the following entities: Federal Governmental entities Foreign entities Individuals").level).toBe("ineligible");
    expect(gov("Non-domestic (non-U.S.) Entities (Foreign Organizations) are not eligible to apply.").level).toBe("ineligible");
  });
  it("asks to check when foreign organisations are listed as eligible", () => {
    expect(gov("Non-domestic (non-U.S.) Entities (Foreign Organizations) are eligible to apply.").level).toBe("check");
    expect(gov("Eligible applicants may be institutions of higher education, nonprofits, international or foreign organizations or governments").level).toBe("check");
  });
  it("U.S. Embassy programmes are for organisations in that country", () => {
    expect(gov("Albanian not-for-profit organizations", "U.S. Mission to Albania").level).toBe("ineligible");
    expect(gov("applications from both individuals and organizations based in the Netherlands or abroad", "U.S. Mission to the Netherlands").level).toBe("check");
    expect(gov("German organizations", "U.S. Mission to Germany").level).toBe("check");
  });
});

describe("eligibility: EU portal and German federal", () => {
  it("EU calls are open to German organisations", () => expect(eu().level).toBe("eligible"));
  it("external-action calls need checking", () => expect(eu({ region: "Global", programme: "Global Europe (NDICI)" }).level).toBe("check"));
  it("cascade calls by EU projects need checking", () => expect(eu({ funder: "EU-funded project (cascade funding)" }).level).toBe("check"));
  it("EU prizes for individuals are not grants Kiron can apply for", () => expect(eu({ id: "eu-HORIZON-EIC-2026-PRIZE-WIP", name: "The European Prize for Women Innovators" }).level).toBe("ineligible"));
  it("Technical Support Instrument is for public authorities", () => expect(eu({ programme: "Technical Support Instrument" }).level).toBe("ineligible"));
  it("German federal calls are open to German organisations", () => expect(assessEligibility({ ...base, id: "de-1" }).level).toBe("eligible"));
  it("your own grants are never auto-judged", () => expect(assessEligibility({ ...base, id: "u1", source: "user" }).level).toBe("check"));
});

describe("status between refreshes", () => {
  it("closes a grant once its deadline has passed", () => expect(currentStatus({ ...base, deadline: "2026-11-09" }, "2026-11-10").status).toBe("Closed"));
  it("keeps it open on the deadline day", () => expect(currentStatus({ ...base, deadline: "2026-11-10" }, "2026-11-10").status).toBe("Open"));
});
