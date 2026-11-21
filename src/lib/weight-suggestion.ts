// Suggested fit-score weights. Two free options: a rule-based suggestion from what the team says it
// needs right now, or a prompt the team pastes into Claude.ai, whose answer can be pasted back.
import { DEFAULT_WEIGHTS, WEIGHT_LABELS, effectiveWeights, normalizeWeights, type KironTerm, type WeightKey, type Weights } from "./grants";

export const GOALS = {
  closest: { label: "Find calls closest to our programmes", weights: { mission: 70, funding: 10, relationship: 10, similarity: 10 },
    why: "Mission fit carries most of the score, so calls about refugee education, digital skills and work rise to the top regardless of size." },
  larger: { label: "Prioritise larger grants", weights: { mission: 50, funding: 35, relationship: 5, similarity: 10 },
    why: "Funding size counts for a third, so €50,000+ calls outrank small grants with a similar mission match. Unknown amounts stay neutral." },
  relationships: { label: "Build on funders we already know", weights: { mission: 50, funding: 10, relationship: 30, similarity: 10 },
    why: "Calls from past or current Kiron funders get a strong boost; renewals and repeat funders usually convert better than cold applications." },
  pastWins: { label: "Find calls like our successful applications", weights: { mission: 45, funding: 10, relationship: 10, similarity: 35 },
    why: "Similarity to Kiron’s own documents counts for about a third, so calls that use the language of your successful applications and concept notes rise." },
} as const satisfies Record<string, { label: string; weights: Weights; why: string }>;
export type Goal = keyof typeof GOALS;

export interface Suggestion { weights: Weights; used: Weights; why: string[] }

export function suggestWeights(goal: Goal, has: { terms: boolean; donors: boolean }): Suggestion {
  const g = GOALS[goal];
  const why: string[] = [g.why];
  if (!has.terms) why.push("Similarity to Kiron’s documents won’t count until Kiron’s materials (e.g. successful applications, concept notes) are uploaded on the Documents page; until then its share goes to the other parts.");
  if (!has.donors) why.push("The donor-list part won’t count until you add Kiron’s past and current funders below.");
  why.push("Eligibility and whether a call is open are not in the score: grants Kiron can’t apply for are hidden, and status is shown separately.");
  return { weights: normalizeWeights(g.weights), used: effectiveWeights(g.weights, has), why };
}

/** A prompt for Claude.ai that asks for weights in a format the app can read back. */
export function weightPrompt(i: { goalNote: string; current: Weights; terms: KironTerm[]; donors: string[]; profile: string }): string {
  const keys = Object.keys(DEFAULT_WEIGHTS) as WeightKey[];
  return [
    "You are advising Kiron Open Higher Education, a Berlin-based nonprofit providing free online learning, digital skills and pathways into higher education and work for refugees and underserved adult learners (18+).",
    "Kiron uses a grant-search tool that ranks funding calls with a fit score out of 100, made of these weighted parts:",
    `- mission: how well the call matches the selected programme profile's missions/keywords (currently "${i.profile}")`,
    "- funding: grant size (€50,000+ scores highest; unknown amounts are neutral)",
    "- relationship: the funder is on Kiron's list of past and current donors",
    "- similarity: the call shares key terms with Kiron's own documents (successful applications, concept notes)",
    "Eligibility and whether a call is open are NOT part of the score (ineligible calls are hidden; status is shown separately).",
    "",
    `Current weights: ${keys.map((k) => `${k} ${i.current[k]}`).join(", ")}.`,
    i.donors.length ? `Kiron's donor list (${i.donors.length}): ${i.donors.slice(0, 40).join("; ")}.` : "Kiron has not added a donor list yet (so 'relationship' currently has no effect).",
    i.terms.length ? `Key terms from Kiron's documents: ${i.terms.slice(0, 25).map((t) => t.term).join(", ")}.` : "No Kiron documents uploaded yet (so 'similarity' currently has no effect).",
    i.goalNote.trim() ? `What the fundraising team wants right now: ${i.goalNote.trim()}` : "",
    "",
    "Suggest weights for these four parts that add up to 100, and explain the trade-offs in 3–5 short bullet points. End with exactly one line in this format so it can be pasted back into the tool:",
    "WEIGHTS: mission=NN, funding=NN, relationship=NN, similarity=NN",
  ].filter((l) => l !== "").join("\n");
}

/** Reads "WEIGHTS: mission=60, funding=20, …" (or "Mission fit: 60" lines) from pasted text. */
export function parseWeightsText(text: string): Weights | null {
  const keys = Object.keys(DEFAULT_WEIGHTS) as WeightKey[];
  const aliases: Record<WeightKey, string[]> = {
    mission: ["mission", WEIGHT_LABELS.mission.toLowerCase()], funding: ["funding", "funding size", WEIGHT_LABELS.funding.toLowerCase()],
    relationship: ["relationship", "donor", "donors", "known funder"], similarity: ["similarity", "documents"],
  };
  const lower = text.toLowerCase();
  const found: Partial<Weights> = {};
  for (const k of keys) {
    for (const a of aliases[k]) {
      const m = new RegExp(`${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[^\\d\\n]{0,12}?(\\d{1,3})`).exec(lower);
      if (m) { found[k] = Number(m[1]); break; }
    }
  }
  const n = Object.keys(found).length;
  if (n < 2) return null;
  return normalizeWeights({ mission: 0, funding: 0, relationship: 0, similarity: 0, ...found });
}
