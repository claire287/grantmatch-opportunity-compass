import { describe, expect, it } from "vitest";
import { DEFAULT_WEIGHTS, normalizeWeights, scoreGrant, type Grant, type MatchProfile } from "@/lib/grants";
import { extractKeyTerms, relevantPassages } from "@/lib/kiron-terms";
import { grantsFromRows, suggestAmount, suggestGrantFields } from "@/lib/document-import";
import { buildPrompt, checkDraft, detectLimits, detectQuestions, requirementsChecklist, type HelperInput } from "@/lib/application-helper";

const g: Grant = { id: "eu-X", name: "Digital skills for refugee learners", funder: "European Commission", region: "Europe", missions: ["Refugee Support", "Digital Literacy"], type: "Multilateral", amount: 200000, amountKnown: true, currency: "EUR", status: "Open", deadline: "2027-03-01", url: "https://ec.europa.eu/x", eligibility: "Organisations in EU Member States.", description: "Supports online learning pathways into higher education for refugees in Germany.", source: "official" };

describe("adjustable weights", () => {
  it("normalises any weights to integers adding up to 100", () => {
    for (const w of [{ mission: 1, relationship: 1, funding: 1, similarity: 0 }, { mission: 70, relationship: 70, funding: 0, similarity: 10 }, { mission: 3, relationship: 3, funding: 3, similarity: 3 }]) {
      const n = normalizeWeights(w);
      expect(Object.values(n).reduce((a, b) => a + b, 0)).toBe(100);
      expect(Object.values(n).every((v) => Number.isInteger(v) && v >= 0)).toBe(true);
    }
  });
  it("falls back to the defaults when everything is zero", () => expect(normalizeWeights({ mission: 0, relationship: 0, funding: 0, similarity: 0 })).toEqual(DEFAULT_WEIGHTS));
  it("changes the score when the team changes the weights, and the parts still add up", () => {
    const missionOnly = scoreGrant(g, "all", { weights: { mission: 100, relationship: 0, funding: 0, similarity: 0 } });
    expect(missionOnly.parts.map((p) => p.key)).toEqual(["mission"]);
    expect(missionOnly.parts[0]!.max).toBe(100);
    expect(missionOnly.total).toBe(missionOnly.subtotal);
    const fundingHeavy = scoreGrant({ ...g, amount: 1000 }, "all", { weights: { mission: 30, relationship: 0, funding: 70, similarity: 0 } });
    expect(fundingHeavy.parts.find((p) => p.key === "funding")!.points).toBe(Math.round(70 / 3));
  });
  it("can switch off the score caps", () => {
    const off = { ...g, missions: [], name: "Grid upgrades", description: "" };
    expect(scoreGrant(off, "all").total).toBeLessThanOrEqual(25);
    const w = { mission: 50, funding: 50, relationship: 0, similarity: 0 };
    expect(scoreGrant(off, "all", { weights: w }).total).toBe(25);
    expect(scoreGrant(off, "all", { weights: w, caps: { noMission: false } }).total).toBeGreaterThan(25);
  });
});

describe("custom profiles", () => {
  const p: MatchProfile = { id: "team:1", label: "Higher education access", missions: ["Education"], keywords: ["higher education", "online learning", "MENA"] };
  it("counts profile keywords found in the title or summary as matches", () => {
    const s = scoreGrant(g, p);
    expect(s.overlap).toEqual(expect.arrayContaining(["higher education", "online learning"]));
    expect(s.overlap).not.toContain("MENA");
  });
  it("matches whole words only", () => expect(scoreGrant({ ...g, description: "menace" }, { ...p, keywords: ["MENA"] }).overlap).toEqual([]));
  it("gives the title bonus when a keyword is in the title", () => expect(scoreGrant(g, { ...p, keywords: ["refugee learners"] }).inTitle).toBe(true));
});

describe("similarity to Kiron's documents", () => {
  const docs = ["Kiron offers online learning and digital skills to refugees. Online learning pathways lead to higher education. Refugees in Germany and Jordan.", "Kiron's online learning platform supports refugees with digital skills and higher education access in Germany."];
  it("extracts repeated terms and phrases, not stop words or generic grant words", () => {
    const terms = extractKeyTerms(docs).map((t) => t.term);
    expect(terms).toEqual(expect.arrayContaining(["online learning", "refugees", "digital skills"]));
    expect(terms).not.toContain("the");
    expect(terms).not.toContain("kiron");
  });
  it("adds similarity points only when there are Kiron documents and the part has a weight", () => {
    const kironTerms = extractKeyTerms(docs);
    expect(scoreGrant(g, "all").parts.some((p) => p.key === "similarity")).toBe(false);
    expect(scoreGrant(g, "all", { kironTerms, weights: { ...DEFAULT_WEIGHTS, similarity: 0 } }).parts.some((p) => p.key === "similarity")).toBe(false);
    const s = scoreGrant(g, "all", { kironTerms, weights: { ...DEFAULT_WEIGHTS, similarity: 20 } });
    expect(s.parts.find((p) => p.key === "similarity")!.points).toBeGreaterThan(0);
    expect(s.sharedTerms).toEqual(expect.arrayContaining(["online learning"]));
  });
  it("finds the most relevant passages for a grant", () => {
    const p = relevantPassages([{ title: "Strategy", text: "Our finance team handles accounting and payroll for staff members every month.\n\nKiron provides online learning for refugees and digital skills training that leads to higher education." }], g.description!, 1);
    expect(p[0]!.text).toContain("online learning");
  });
});

describe("reading funding calls", () => {
  const call = `Call for Proposals 2027: Inclusive Digital Education
Robert Bosch Stiftung

The programme supports organisations that improve access to education for refugees and migrants through digital learning.

Funding: grants of up to EUR 150,000 per project. Total budget € 2 million.

Who can apply: non-profit organisations based in Germany.

Deadline: 31 March 2027. More at https://www.bosch-stiftung.de/call.`;
  const s = suggestGrantFields(call, "call.pdf");
  it("suggests the title, funder, deadline and per-project amount", () => {
    expect(s.name).toBe("Call for Proposals 2027: Inclusive Digital Education");
    expect(s.funder).toBe("Robert Bosch Stiftung");
    expect(s.deadline).toBe("2027-03-31");
    expect(s.amount).toBe(150000); expect(s.amountKnown).toBe(true);
    expect(s.url).toBe("https://www.bosch-stiftung.de/call");
    expect(s.eligibility).toContain("based in Germany");
    expect(s.missions).toEqual(expect.arrayContaining(["Education", "Refugee Support"]));
  });
  it("reads German amounts and dates", () => {
    expect(suggestAmount("Gefördert werden Vorhaben mit bis zu 250.000 Euro.")).toEqual({ amount: 250000, currency: "EUR" });
    expect(suggestGrantFields("Förderaufruf Bildung\nBundesministerium für Bildung\n\nEinreichungsfrist: 15.02.2027", "x.docx").deadline).toBe("2027-02-15");
  });
  it("says what it could not find", () => expect(suggestGrantFields("Some text without details at all here.", "notes.txt").notes.length).toBeGreaterThan(0));
});

describe("spreadsheets of grants", () => {
  it("accepts flexible column names and only requires name and funder", () => {
    const r = grantsFromRows([["Title", "Donor", "Deadline", "Budget", "Link", "Notes", "Owner"], ["Refugee learning fund", "Example Foundation", "30.04.2027", "€80.000", "https://example.org", "Education for refugees", "Anna"], ["", "", "", "", "", "", ""], ["No funder", "", "", "", "", "", ""]], "t");
    expect(r.grants).toHaveLength(1);
    expect(r.grants[0]).toMatchObject({ name: "Refugee learning fund", funder: "Example Foundation", deadline: "2027-04-30", amount: 80000, amountKnown: true, url: "https://example.org", source: "team" });
    expect(r.grants[0]!.missions).toEqual(expect.arrayContaining(["Refugee Support", "Education"]));
    expect(r.skipped).toEqual([{ row: 4, reason: "missing name or funder" }]);
    expect(r.unknownColumns).toEqual(["owner"]);
  });
  it("explains what's missing when the columns aren't recognised", () => expect(grantsFromRows([["a", "b"], ["1", "2"]], "t").error).toMatch(/name.*funder/));
});

describe("application helper", () => {
  const instructions = `Please answer in max. 500 words:
1. Describe the problem your project addresses.
2. Who are your target groups?
3. How will you measure success?`;
  const input: HelperInput = { grant: g, docType: "answer", instructions, draft: "", context: "Requesting €120,000 over 24 months.", language: "English", tone: "clear and warm", limits: detectLimits(instructions), passages: [{ title: "Annual report", text: "Kiron reached many learners." }] };
  it("finds word, character and page limits in English and German", () => {
    expect(detectLimits(instructions).words).toBe(500);
    expect(detectLimits("Maximal 3.000 Zeichen inkl. Leerzeichen").characters).toBe(3000);
    expect(detectLimits("no more than 2 pages").pages).toBe(2);
  });
  it("finds the funder's questions", () => expect(detectQuestions(instructions)).toEqual(["Describe the problem your project addresses.", "Who are your target groups?", "How will you measure success?"]));
  it("builds a prompt with the grant, questions, limit, Kiron's facts and background, and no-invention rule", () => {
    const p = buildPrompt(input);
    for (const part of [g.name, "European Commission", "How will you measure success?", "no more than 500 words", "€120,000", "Annual report", "Do not invent statistics"]) expect(p).toContain(part);
    expect(p).not.toContain("draft to improve");
    expect(buildPrompt({ ...input, draft: "Our draft text." })).toContain("Kiron's draft to improve");
  });
  it("lists the requirements", () => expect(requirementsChecklist(input)).toEqual(expect.arrayContaining(["Deadline: 1 Mar 2027", "Length: at most 500 words", "Answer: Who are your target groups?"])));
  it("checks a pasted result against the limit and questions", () => {
    const c = checkDraft("Problem: refugees lack access. Target groups: refugee learners in Germany. [number of learners]", input.limits, detectQuestions(instructions));
    expect(c.overWords).toBe(false); expect(c.placeholders).toBe(1);
    expect(c.unaddressed).toEqual(["How will you measure success?"]);
    expect(checkDraft("word ".repeat(501), input.limits, []).overWords).toBe(true);
  });
});

import { forMinors, needsConsortium, assessEligibility } from "@/lib/eligibility";
import { newness } from "@/lib/newness";
import { diversify } from "@/lib/diversify";
import { parseWeightsText, suggestWeights } from "@/lib/weight-suggestion";
import { foundationGrants } from "@/lib/sources/foundations";
import { displayDeadline } from "@/lib/opportunities";

describe("Frankie's feedback", () => {
  it("hides calls for children and schools (Kiron works with adults)", () => {
    const kids = { ...g, name: "The effective use of artificial intelligence in learning environments in pre-primary and primary education" };
    expect(forMinors(kids)).toBe(true);
    expect(assessEligibility(kids).level).toBe("ineligible");
    expect(forMinors({ ...g, description: "Support for refugee women and children" })).toBe(false);
    expect(forMinors(g)).toBe(false);
  });
  it("flags calls that need a consortium", () => {
    expect(needsConsortium({ ...g, id: "eu-HORIZON-CL2-2026-01-TRANSFO-08-RIA" })).toBeTruthy();
    expect(needsConsortium({ ...g, description: "Proposals must be submitted by a consortium of at least three legal entities." })).toBeTruthy();
    expect(needsConsortium(g)).toBeNull();
  });
  it("adds foundations that a Berlin nonprofit can apply to, with rolling deadlines", () => {
    const f = foundationGrants("2026-11-21T00:00:00Z");
    expect(f.length).toBeGreaterThanOrEqual(6);
    for (const x of f) { expect(x.type).toBe("Foundation"); expect(x.url).toMatch(/^https:\/\//); expect(assessEligibility(x).level).toBe("eligible"); }
    expect(displayDeadline("fd-x", null)).toBe("Rolling");
    expect(displayDeadline("gov-1", "2076-10-15")).toBe("Ongoing");
    expect(displayDeadline("gov-1", "2027-01-15")).toBe("2027-01-15");
  });
  it("mixes funder types in the ranking without changing scores", () => {
    const mk = (id: string, type: string, s: number) => ({ g: { ...g, id, type }, s });
    const out = diversify([mk("eu-1", "Multilateral", 90), mk("eu-2", "Multilateral", 89), mk("eu-3", "Multilateral", 88), mk("fn-1", "Foundation", 85), mk("eu-4", "Multilateral", 60)]);
    expect(out.map((x) => x.g.id)).toEqual(["eu-1", "eu-2", "fn-1", "eu-3", "eu-4"]);
  });
  it("labels calls that opened recently", () => {
    expect(newness({ ...g, opensOn: "2026-11-18", openingEstimated: false }, "2026-11-21")?.label).toBe("Opened 3 days ago");
    expect(newness({ ...g, opensOn: "2026-09-01", openingEstimated: false }, "2026-11-21")).toBeNull();
    expect(newness({ ...g, id: "fn-1", firstSeenAt: "2026-11-20T10:00:00Z" }, "2026-11-21")?.label).toBe("New 1 day ago");
    expect(newness({ ...g, id: "fn-1", firstSeenAt: "2026-11-08T10:00:00Z" }, "2026-11-21")).toBeNull();
  });
  it("suggests weights and reads Claude's answer back", () => {
    const s = suggestWeights("larger", { terms: false, donors: false });
    expect(Object.values(s.weights).reduce((a, b) => a + b, 0)).toBe(100);
    expect(s.used.similarity).toBe(0);
    expect(parseWeightsText("Some advice…\nWEIGHTS: mission=55, funding=25, relationship=10, similarity=10")).toEqual({ mission: 55, funding: 25, relationship: 10, similarity: 10 });
    expect(parseWeightsText("no numbers here")).toBeNull();
  });
});

import { parseDonorList } from "@/lib/donors";
describe("donor list import", () => {
  it("reads funder names from a pasted or PDF list", () => {
    const text = "Kiron Donors 2024\n1. Avery Dennison Foundation (2023–2025)  €100,000\n• Robert Bosch Stiftung\n- European Commission – Erasmus+\nTotal  €1,200,000\nPage 1 of 2\nRobert Bosch Stiftung";
    expect(parseDonorList(text)).toEqual(["Avery Dennison Foundation", "Robert Bosch Stiftung", "European Commission – Erasmus+"]);
  });
});

import { isArticle, grantsGov } from "@/lib/eligibility";
import { groupRounds } from "@/lib/rounds";
describe("duplicates and calls Kiron can't apply to", () => {
  it("treats fundsforNGOs articles as not calls", () => {
    for (const t of ["10 Questions to Ask Past Grantees Before You Apply to the Same Fund", "The WASH Grant Budget Cheat Sheet for Spare Parts, Repairs, and Local Technicians", "Can a South African Community Group Apply for a Grant Through a Registered Nonprofit?", "7 Philippine Foundations That Fund NGOs Outside Metro Manila", "Meet the Disability Rights Advocate Seeking Seed Funding to Map Inaccessible Places", "MSCA Staff Exchanges Call Opening Online Event in Germany"]) expect(isArticle(t)).toBe(true);
    for (const t of ["Call for Applications: Young Leaders Programme", "Apply Now: Digital Inclusion Fund", "FARM360TECH Open Call for Financial Support to Third Parties", "Applications open for Kim Wall Memorial Fund 2026-27"]) expect(isArticle(t)).toBe(false);
  });
  it("hides U.S.-citizen-only calls and U.S. research grants", () => {
    expect(assessEligibility({ ...g, source: "official", id: "fn-1", name: "Community Fund", description: "Applicants must be U.S. citizens or permanent residents." }).level).toBe("ineligible");
    expect(grantsGov({ ...g, id: "gov-1", funder: "National Institutes of Health", eligibility: "Non-domestic (non-U.S.) Entities (Foreign Institutions) are eligible to apply." }).level).toBe("ineligible");
    expect(grantsGov({ ...g, id: "gov-2", funder: "U.S. Department of State", eligibility: "Applications from NASA provides funding only to U.S. institutions." }).level).toBe("ineligible");
    expect(grantsGov({ ...g, id: "gov-3", funder: "U.S. Department of State", eligibility: "Nonprofit organizations, foreign organizations and public international organizations are eligible." }).level).toBe("check");
  });
  it("shows rounds of the same call as one card", () => {
    const a = { ...g, id: "eu-A", name: "Specialised education programmes", funder: "European Commission", deadline: "2027-07-07", status: "Open" as const };
    const b = { ...a, id: "eu-B", deadline: "2027-01-03" };
    const c = { ...a, id: "eu-C", name: "Other call" };
    const { shown, others } = groupRounds([a, c, b]);
    expect(shown.map((x) => x.id)).toEqual(["eu-B", "eu-C"]);
    expect(others.get("eu-B")!.map((x) => x.id)).toEqual(["eu-A"]);
  });
});
