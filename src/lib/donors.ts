// Turns a donor list (pasted, or text from a PDF/Word file) into clean funder names.

const HEADER = /^(donors?|funders?|partners?|supporters?|list of|our (donors|funders|partners)|name|organi[sz]ation|amount|year|total|page \d+|sum|betrag|förderer|spender|geldgeber|\d+\s*(of|von)\s*\d+)\b/i;

/** One funder name per entry, without bullets, numbering, amounts, years or notes in brackets. */
export function parseDonorList(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/\r?\n|;|\t{2,}| {3,}/)) {
    let line = raw
      .replace(/^\s*([-•*–·▪◦]|\(?\d{1,3}[.)])\s*/, "") // bullets and numbering
      .replace(/\(([^)]*)\)/g, " ") // notes in brackets
      .replace(/(€|eur|usd|\$|£|chf)\s*[\d.,]+\s*(k|m|mio\.?|million)?/gi, " ") // amounts
      .replace(/[\d.,]+\s*(€|eur|usd|\$|£|chf)/gi, " ")
      .replace(/\b(19|20)\d{2}(\s*[-–]\s*(19|20)?\d{2})?\b/g, " ") // years and ranges
      .replace(/\b\d[\d.,]*\b/g, " ")
      .replace(/\s+/g, " ")
      .replace(/^[\s,.:|–-]+|[\s,.:|–-]+$/g, "")
      .trim();
    if (line.length < 3 || line.length > 90) continue;
    if (!/\p{L}{2}/u.test(line) || HEADER.test(line) || /^page\b|\b(donors?|funders?|förderer|spender|seite)\b/i.test(line)) continue;
    if (line.split(" ").length > 10) continue; // a sentence, not a name
    const key = line.toLowerCase();
    if (!seen.has(key)) { seen.add(key); out.push(line); }
  }
  return out;
}
