// Distinctive terms from Kiron's own documents (proposals, strategy, programme descriptions).
// Used for the optional "similarity to Kiron's documents" part of the fit score, and to pick
// relevant passages for the application helper. Simple word counting — no AI, nothing leaves the browser.
import type { KironTerm } from "./grants";

const STOP = new Set(`a about above after again against all also am an and any are as at be because been before being below between both but by can
could did do does doing down during each few for from further had has have having he her here hers herself him himself his how i if in into is it
its itself just let me more most my myself no nor not now of off on once only or other our ours ourselves out over own same she should so some such
than that the their theirs them themselves then there these they this those through to too under until up very was we were what when where which
while who whom why will with would you your yours yourself yourselves via per etc eg ie using use used within across among without upon yet whether
may might must shall one two three four five first second new well many much every including include includes based towards toward around however
aber alle allem allen aller alles als also am an ander andere anderem anderen anderer anderes anderm andern anderr anders auch auf aus bei bin bis bist
da damit dann der den des dem die das dass daß du durch ein eine einem einen einer eines er es für hatte haben hat ich ihr ihre im in ist ja jede
jedem jeden jeder jedes kann kein keine mit muss nach nicht noch nur oder ohne sehr sein seine sich sie sind so über um und uns unser unter vom von
vor war waren was weil wenn werden wie wir wird zu zum zur zwischen sowie bzw z.b. dabei sowohl wurde wurden können sollen soll durch beim`.split(/\s+/));

// Words common to almost any funding text, which say nothing about Kiron specifically.
const GENERIC = new Set(`project projects programme programmes program programs funding fund funds grant grants support supports supported proposal
proposals application applications apply applicant applicants organisation organisations organization organizations partner partners activities
activity results impact year years budget call calls page pages section annex document total eur euro euros million costs cost period time
work aim aims objective objectives goal goals including include key also local national european international global specific particular
general overall main relevant different various part number level levels area areas field fields approach approaches example process
https www com org pdf kiron gmbh ggmbh e.v projekt projekte förderung antrag partner ziel ziele jahr jahre`.split(/\s+/));

const tokenize = (text: string) => (text.toLowerCase().match(/[\p{L}][\p{L}\p{N}'’-]*[\p{L}\p{N}]|[\p{L}]/gu) ?? []).map((w) => w.replace(/['’]s$/, ""));
const useful = (w: string) => w.length >= 4 && !STOP.has(w) && !GENERIC.has(w) && !/^\d/.test(w);

/**
 * Top terms (single words and two-word phrases) by frequency across the documents, favouring terms
 * that appear in several documents. Phrases that occur at least twice are preferred over their parts.
 */
export function extractKeyTerms(texts: string[], limit = 40): KironTerm[] {
  const count = new Map<string, number>();
  const docs = new Map<string, number>();
  for (const text of texts) {
    const words = tokenize(text);
    const seen = new Set<string>();
    for (let i = 0; i < words.length; i++) {
      const w = words[i]!;
      if (useful(w)) { count.set(w, (count.get(w) ?? 0) + 1); seen.add(w); }
      const next = words[i + 1];
      if (next && useful(w) && useful(next)) { const bi = `${w} ${next}`; count.set(bi, (count.get(bi) ?? 0) + 1); seen.add(bi); }
    }
    for (const t of seen) docs.set(t, (docs.get(t) ?? 0) + 1);
  }
  const n = Math.max(1, texts.length);
  const scored = [...count.entries()]
    .filter(([t, c]) => (t.includes(" ") ? c >= 2 : c >= 2))
    .map(([term, c]) => ({ term, weight: Math.round(100 * Math.log1p(c) * (1 + (docs.get(term)! - 1) / n) * (term.includes(" ") ? 1.3 : 1)) / 100 }))
    .sort((a, b) => b.weight - a.weight);
  // Drop single words that mostly occur inside an already-chosen phrase.
  const out: KironTerm[] = [];
  for (const t of scored) {
    if (!t.term.includes(" ") && out.some((o) => o.term.includes(" ") && o.term.split(" ").includes(t.term) && o.weight >= t.weight * 0.8)) continue;
    out.push(t);
    if (out.length >= limit) break;
  }
  return out;
}

/** Splits documents into paragraph-sized passages for the application helper. */
export function passages(text: string, maxChars = 900): string[] {
  const paras = text.split(/\n\s*\n|\r\n\s*\r\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter((p) => p.length > 60);
  const out: string[] = [];
  let cur = "";
  for (const p of paras) {
    if ((cur + " " + p).length > maxChars && cur) { out.push(cur); cur = ""; }
    cur = cur ? `${cur} ${p}` : p;
    while (cur.length > maxChars * 1.5) { out.push(cur.slice(0, maxChars)); cur = cur.slice(maxChars); }
  }
  if (cur) out.push(cur);
  return out;
}

/** Passages most related to a query text (e.g. a grant's description and the funder's questions). */
export function relevantPassages(docs: { title: string; text: string }[], query: string, limit = 3): { title: string; text: string; score: number }[] {
  const q = new Set(tokenize(query).filter(useful));
  if (!q.size) return [];
  const all = docs.flatMap((d) => passages(d.text).map((text) => {
    const words = tokenize(text).filter(useful);
    const hits = new Set(words.filter((w) => q.has(w)));
    return { title: d.title, text, score: hits.size / Math.sqrt(Math.max(20, words.length)) };
  }));
  return all.filter((p) => p.score > 0).sort((a, b) => b.score - a.score).slice(0, limit);
}
