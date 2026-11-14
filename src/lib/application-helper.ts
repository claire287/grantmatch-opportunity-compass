// Application helper: turns a grant, the funder's instructions, Kiron's notes or draft and relevant
// passages from Kiron's documents into (1) a requirements checklist, (2) an outline and (3) a ready
// prompt to paste into Claude.ai. No AI runs here; it also checks a pasted draft against the limits.
import { fundingAmount, type Grant } from "./grants";
import { niceDateText } from "./dates";

export const DOC_TYPES = {
  loi: { label: "Letter of interest / inquiry", outline: ["Opening: who Kiron is and what you are asking for (amount, timeframe)", "The need: the problem and who is affected, with evidence", "The project: what Kiron will do, for whom, and how", "Fit with the funder: why this matches their priorities", "Results: expected outcomes and how they will be measured", "Kiron's track record and capacity", "Close: next steps and contact"] },
  concept: { label: "Concept note", outline: ["Title and summary", "Problem and context", "Objectives", "Target group and reach", "Activities and approach", "Expected results and indicators", "Partners and roles", "Budget overview and duration", "Sustainability"] },
  cover: { label: "Cover letter", outline: ["Reference to the call and what is enclosed", "One-paragraph summary of the proposal", "Why Kiron is well placed", "Contact person and sign-off"] },
  answer: { label: "Answer to application questions", outline: ["One section per question, in the funder's order, under the question's own wording"] },
  summary: { label: "Project summary / abstract", outline: ["Problem", "Approach", "Target group", "Expected results", "Duration and budget"] },
  budget: { label: "Budget justification", outline: ["Overview of total cost and requested amount", "Staff costs and roles", "Other direct costs", "Indirect costs / overheads as allowed by the funder", "Co-funding and value for money"] },
  essay: { label: "Essay / narrative section", outline: ["Hook: a concrete learner story or figure", "Argument in 2–4 points, each with evidence", "Link to the funder's priorities", "Conclusion"] },
} as const;
export type DocType = keyof typeof DOC_TYPES;

export interface Limits { words?: number | undefined; characters?: number | undefined; pages?: number | undefined }

/** Word, character and page limits written in the instructions, in English or German. */
export function detectLimits(instructions: string): Limits {
  const t = instructions.toLowerCase().replace(/(\d)[.,](\d{3})\b/g, "$1$2");
  const num = (re: RegExp) => { const m = re.exec(t); return m ? Number(m[1]) : undefined; };
  return {
    words: num(/(?:max(?:imum)?\.?|up to|no more than|not exceed(?:ing)?|limit(?:ed)? to|höchstens|maximal|bis zu)?\s*(\d{2,5})\s*(?:words|wörter|worte)\b/),
    characters: num(/(\d{3,6})\s*(?:characters|chars|zeichen)\b/),
    pages: num(/(\d{1,3})\s*(?:pages?|seiten?)\b/),
  };
}

/** Questions or numbered items the funder asks to be addressed. */
export function detectQuestions(instructions: string): string[] {
  const out: string[] = [];
  for (const raw of instructions.split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, " ").trim();
    if (line.length < 8) continue;
    if (/\?\s*$/.test(line) || /^(\d+[.)]|[a-z][.)]|[-•*–])\s+\S/i.test(line)) out.push(line.replace(/^(\d+[.)]|[a-z][.)]|[-•*–])\s+/i, ""));
  }
  if (!out.length) {
    for (const m of instructions.matchAll(/[^.?!\n]{12,}\?/g)) out.push(m[0].trim());
  }
  return [...new Set(out)].slice(0, 25);
}

export function countWords(text: string): number {
  return (text.trim().match(/\S+/g) ?? []).length;
}

export interface DraftCheck { words: number; characters: number; overWords: boolean; overCharacters: boolean; estimatedPages: number; overPages: boolean; unaddressed: string[]; placeholders: number }

/** Checks a draft against the limits, and whether each question seems to be addressed (by its key words). */
export function checkDraft(draft: string, limits: Limits, questions: string[]): DraftCheck {
  const words = countWords(draft);
  const characters = draft.length;
  const estimatedPages = Math.ceil(words / 450);
  const lower = draft.toLowerCase();
  const keyWords = (q: string) => (q.toLowerCase().match(/[\p{L}]{6,}/gu) ?? []).filter((w) => !/^(please|describe|explain|provide|organisation|organization|project|briefly|beschreiben|erläutern)$/.test(w));
  const unaddressed = questions.filter((q) => { const k = keyWords(q); return k.length > 0 && k.filter((w) => lower.includes(w)).length / k.length < 0.34; });
  return {
    words, characters, estimatedPages,
    overWords: !!limits.words && words > limits.words,
    overCharacters: !!limits.characters && characters > limits.characters,
    overPages: !!limits.pages && estimatedPages > limits.pages,
    unaddressed,
    placeholders: (draft.match(/\[[^\]]{2,80}\]/g) ?? []).length,
  };
}

export interface HelperInput {
  grant: Grant;
  docType: DocType;
  instructions: string;
  /** Kiron's own draft or notes; empty to write from scratch. */
  draft: string;
  /** Facts to use: project name, amount requested, partners, numbers. */
  context: string;
  language: "English" | "German" | string;
  tone: string;
  limits: Limits;
  passages: { title: string; text: string }[];
}

export function requirementsChecklist(i: HelperInput): string[] {
  const g = i.grant;
  const items = [
    g.deadline && g.deadline !== "Not announced" ? `Deadline: ${niceDateText(g.deadline)}` : "Deadline: not stated — check the call",
    i.limits.words ? `Length: at most ${i.limits.words} words` : "",
    i.limits.characters ? `Length: at most ${i.limits.characters} characters (including spaces)` : "",
    i.limits.pages ? `Length: at most ${i.limits.pages} page${i.limits.pages > 1 ? "s" : ""}` : "",
    !i.limits.words && !i.limits.characters && !i.limits.pages ? "Length: no limit found in the instructions — check the call" : "",
    `Language: ${i.language}`,
    g.amountKnown !== false && g.amount > 0 ? `Funding: up to ${fundingAmount(g)}` : "",
    g.eligibility ? `Eligibility: confirm on the official page` : "",
    ...detectQuestions(i.instructions).map((q) => `Answer: ${q}`),
  ];
  return items.filter(Boolean);
}

/** The prompt to paste into Claude.ai. */
export function buildPrompt(i: HelperInput): string {
  const g = i.grant;
  const doc = DOC_TYPES[i.docType];
  const questions = detectQuestions(i.instructions);
  const limit = i.limits.words ? `no more than ${i.limits.words} words` : i.limits.characters ? `no more than ${i.limits.characters} characters including spaces` : i.limits.pages ? `no more than about ${i.limits.pages * 450} words (${i.limits.pages} page${i.limits.pages > 1 ? "s" : ""})` : "";
  const section = (title: string, body: string) => (body.trim() ? `## ${title}\n${body.trim()}` : null);
  return [
    `You are an experienced grant writer helping Kiron Open Higher Education, a Berlin-based nonprofit that provides free online learning, digital skills and pathways into higher education and work for refugees and underserved learners.`,
    `Task: ${i.draft.trim() ? `revise and improve Kiron's draft below into a strong ${doc.label.toLowerCase()}` : `write a ${doc.label.toLowerCase()}`} for the grant described below.`,
    section("The grant", [
      `Name: ${g.name}`,
      `Funder: ${g.funder}${g.programme ? ` (${g.programme})` : ""}`,
      g.deadline && g.deadline !== "Not announced" ? `Deadline: ${niceDateText(g.deadline)}` : "",
      g.amountKnown !== false && g.amount > 0 ? `Funding available: up to ${fundingAmount(g)}` : "",
      g.url ? `Official page: ${g.url}` : "",
      g.description ? `Summary: ${g.description.slice(0, 1500)}` : "",
      g.eligibility ? `Eligibility: ${g.eligibility.slice(0, 1000)}` : "",
    ].filter(Boolean).join("\n")),
    section("The funder's instructions and questions", i.instructions),
    section("Facts to use (from Kiron)", i.context),
    i.draft.trim() ? section("Kiron's draft to improve", i.draft) : null,
    i.passages.length ? section("Background from Kiron's own documents (use where relevant; do not copy wholesale)", i.passages.map((p, n) => `[${n + 1}] From “${p.title}”:\n${p.text}`).join("\n\n")) : null,
    `## Requirements\n` + [
      questions.length ? `- Answer every question above, in the funder's order, using each question as a heading.` : `- Structure it as: ${doc.outline.join("; ")}.`,
      limit ? `- Length: ${limit}. Count carefully; stay under the limit.` : `- Keep it concise; if the call sets a length, follow it.`,
      `- Write in ${i.language}${i.tone ? `, in a ${i.tone} tone` : ""}.`,
      `- Mirror the funder's own priorities and wording where it is honest to do so, and make the fit with this specific call explicit.`,
      `- Use only facts given here. Do not invent statistics, partners, results or budgets; where a fact is needed but missing, write a placeholder in square brackets, e.g. [number of learners in 2025].`,
      i.draft.trim() ? `- Keep Kiron's facts and voice from the draft; improve structure, clarity and persuasiveness.` : "",
      `- After the text, list the placeholders that Kiron needs to fill in, and any requirement from the call you could not meet.`,
    ].filter(Boolean).join("\n"),
  ].filter((x): x is string => x !== null).join("\n\n").replace(/\n{3,}/g, "\n\n");
}
