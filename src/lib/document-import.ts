// Reading uploaded documents and turning them into grants. Everything runs in the browser, without AI:
// text is extracted with open-source readers, and grant details are suggested by pattern matching
// for the team to review before saving.
import { MISSIONS, REGIONS, STATUSES, TYPES, type Grant } from "./grants";
import { inferMissions, plainText } from "./live-grants";
import { writtenDate } from "./sources/rss";

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
export const DOCUMENT_ACCEPT = ".pdf,.docx,.txt,.md";
export const SPREADSHEET_ACCEPT = ".xlsx,.csv";

/** Plain text from a PDF, Word (.docx), text or Markdown file. */
export async function extractText(file: File): Promise<string> {
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("File is larger than 15 MB.");
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf")) {
    const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
    const { text } = await pdfText(pdf, { mergePages: false });
    const joined = (Array.isArray(text) ? text : [text]).join("\n\n").trim();
    if (!joined) throw new Error("No text found in this PDF. It may be a scanned image; try a text-based PDF or Word file.");
    return joined;
  }
  if (name.endsWith(".docx")) {
    const mammoth = await import("mammoth");
    const arrayBuffer = await file.arrayBuffer();
    // The browser build reads arrayBuffer; the Node build (used in tests) reads buffer.
    const input = typeof window === "undefined" && typeof Buffer !== "undefined" ? { buffer: Buffer.from(arrayBuffer) } : { arrayBuffer };
    const { value } = await mammoth.extractRawText(input as { arrayBuffer: ArrayBuffer });
    return value.trim();
  }
  if (name.endsWith(".txt") || name.endsWith(".md")) return (await file.text()).trim();
  if (name.endsWith(".doc")) throw new Error("Old .doc files can't be read. Save it as .docx or PDF first.");
  throw new Error("Unsupported file type. Use PDF, Word (.docx), .txt or .md.");
}

/** Rows (first row = headers) from an Excel (.xlsx) or CSV file. */
export async function readSpreadsheet(file: File): Promise<string[][]> {
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("File is larger than 15 MB.");
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv")) {
    const { parseCSV } = await import("./grants");
    return parseCSV(await file.text());
  }
  if (name.endsWith(".xlsx")) {
    const { readSheet } = await import("read-excel-file/universal");
    const rows = (await readSheet(await file.arrayBuffer())) as unknown[][];
    return rows.map((r) => r.map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : c == null ? "" : String(c))));
  }
  if (name.endsWith(".xls")) throw new Error("Old .xls files can't be read. Save it as .xlsx or CSV first.");
  throw new Error("Unsupported file type. Use Excel (.xlsx) or CSV.");
}

// ---- Suggested grant details from a funding call document ------------------------------------

const lines = (text: string) => text.split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);

/** A date written near one of the given words, e.g. "Deadline: 31 March 2027". */
function dateNear(text: string, words: RegExp): string | undefined {
  for (const m of text.matchAll(new RegExp(`(${words.source})[^\\n]{0,80}`, "gi"))) {
    const d = writtenDate(m[0]);
    if (d) return d;
  }
  return undefined;
}

const AMOUNT = /(€|eur|euro|usd|us\$|\$|£|gbp)?\s?(\d{1,3}(?:[.,\s]\d{3})+|\d+(?:[.,]\d+)?)\s?(million|mio\.?|mill\.?|k|thousand|tsd\.?)?\s?(€|eur|euros?|usd|dollars?|£|gbp)?/gi;

/** The largest money amount near "up to / maximum / bis zu", else the largest amount stated. */
export function suggestAmount(text: string): { amount: number; currency: "EUR" | "USD" | "GBP" } | null {
  const found: { amount: number; currency: "EUR" | "USD" | "GBP"; near: boolean; total: boolean }[] = [];
  for (const m of text.matchAll(AMOUNT)) {
    const cur = (m[1] ?? m[4] ?? "").toLowerCase();
    if (!cur) continue;
    let n = Number(m[2]!.replace(/[\s]/g, "").replace(/[.,](?=\d{3}(\D|$))/g, "").replace(",", "."));
    const unit = (m[3] ?? "").toLowerCase();
    if (/^(million|mio|mill)/.test(unit)) n *= 1_000_000; else if (/^(k|thousand|tsd)/.test(unit)) n *= 1000;
    if (!Number.isFinite(n) || n < 500) continue;
    // Context within the same sentence only.
    const before = text.slice(Math.max(0, (m.index ?? 0) - 60), m.index).toLowerCase().split(/[.;:\n](?=\s|$)/).pop() ?? "";
    const after = text.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 30).toLowerCase().split(/[.;\n]/)[0] ?? "";
    const currency = /\$|usd|dollar/.test(cur) ? "USD" : /£|gbp/.test(cur) ? "GBP" : "EUR";
    const total = /total|overall|in all|gesamt|insgesamt|budget of the (call|programme|program)|available budget|fördervolumen/.test(before);
    found.push({ amount: Math.round(n), currency, total, near: !total && (/up to|maximum|max\.|ceiling|not exceed|bis zu|höchstens|maximal/.test(before) || /per (project|grant|award)|pro (projekt|vorhaben)/.test(after)) });
  }
  // Prefer a per-grant maximum; ignore the call's total budget unless nothing else is stated.
  const pool = found.some((f) => f.near) ? found.filter((f) => f.near) : found.some((f) => !f.total) ? found.filter((f) => !f.total) : found;
  const best = pool.sort((a, b) => b.amount - a.amount)[0];
  return best ? { amount: best.amount, currency: best.currency } : null;
}

const FUNDER_WORDS = /\b(foundation|stiftung|fondation|fundación|ministry|ministerium|bundesministerium|commission|kommission|fund|fonds|agency|agentur|council|trust|embassy|botschaft|bank|programme|institute|gesellschaft|e\.v\.|ggmbh|unhcr|unicef|undp|giz|daad)\b/i;

/** Sentences of a text, robust to PDFs where line breaks don't mark paragraphs. */
function sentences(text: string): string[] {
  return text.replace(/\s+/g, " ").split(/(?<=[.!?])\s+(?=[A-ZÄÖÜ0-9„"(])/).map((x) => x.trim()).filter(Boolean);
}

/** The sentence containing a match, plus the following ones, up to about `max` characters. */
function passageAround(text: string, re: RegExp, max = 500): string {
  const ss = sentences(text);
  const i = ss.findIndex((x) => re.test(x));
  if (i < 0) return "";
  let out = "";
  for (const x of ss.slice(i)) { if (out && (out + " " + x).length > max) break; out = out ? `${out} ${x}` : x; }
  // A sentence that runs into the next heading (PDF text) is cut at the next label like "Deadline:".
  return out.replace(/\s(application deadline|deadline|frist|einreichungsfrist|contact|kontakt|budget|funding)\s*:.*$/i, "").slice(0, max * 1.5);
}

/** Title lines: a heading broken over several lines (common in PDFs) is joined back together. */
function findTitle(ls: string[], fileName: string): { title: string; used: number } {
  const i = ls.slice(0, 40).findIndex((l) => l.length >= 12 && l.length <= 160 && l.split(" ").length >= 3 && !/^(page|seite)\b|^\d+$|@|https?:/i.test(l));
  if (i < 0) return { title: fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "), used: -1 };
  let title = ls[i]!, j = i;
  while (j + 1 < ls.length) {
    const next = ls[j + 1]!;
    const continues = !/[.:;!?]$/.test(title) && next.length <= 90 && !/[.!?]$/.test(next) && !FUNDER_WORDS.test(next) && !/\d{1,2}[./]\d{1,2}[./]\d{2,4}|https?:/.test(next) && (title + " " + next).length <= 160;
    if (!continues) break;
    title = `${title} ${next}`; j++;
  }
  return { title, used: j };
}

/** Suggested fields for a grant from a funding call's text. Everything is meant to be reviewed. */
export function suggestGrantFields(text: string, fileName: string): Partial<Grant> & { notes: string[] } {
  const ls = lines(text);
  const notes: string[] = [];
  const { title, used } = findTitle(ls, fileName);
  const funder = ls.slice(0, 40).find((l, k) => k > used && l.length <= 120 && FUNDER_WORDS.test(l) && !title.includes(l)) ?? "";
  const deadline = dateNear(text, /deadline|closing date|submission|submit(ted)? by|apply by|due date|until|frist|einreichungsfrist|bewerbungsschluss|bis zum|bis spätestens|antragsfrist/);
  const opensOn = dateNear(text, /opens?|opening date|open from|start date|ab dem|beginnt|veröffentlicht/);
  const amount = suggestAmount(text);
  const url = /https?:\/\/[^\s)>\]]+/.exec(text)?.[0]?.replace(/[.,;]$/, "") ?? "";
  const eligibility = passageAround(text, /eligib|who can apply|applicants must|antragsberechtigt|zuwendungsempfänger|teilnahmeberechtigt|wer kann/i, 450);
  // Summary: the text after the title and funder lines, first few sentences.
  const afterHead = ls.slice(Math.max(used + 1, 0)).filter((l) => l !== funder).join(" ");
  const description = plainText(sentences(afterHead).reduce((acc, x) => (acc.length > 600 ? acc : acc ? `${acc} ${x}` : x), "")).slice(0, 1200);
  const today = new Date().toISOString().slice(0, 10);

  if (!funder) notes.push("Funder not found; please add it.");
  if (!deadline) notes.push("No deadline found; add it if there is one.");
  if (!amount) notes.push("No grant amount found.");
  if (amount?.currency === "GBP") notes.push("Amount is in GBP; it is not converted and won't count towards EUR filters.");
  if (!eligibility) notes.push("No eligibility section found; add who can apply.");

  return {
    name: title.slice(0, 200),
    funder: funder.slice(0, 120),
    region: /\b(germany|deutschland|bund|berlin)\b/i.test(text) ? "Europe" : "Global",
    missions: inferMissions(title, text, ""),
    type: /stiftung|foundation|fondation/i.test(funder) ? "Foundation" : /ministry|ministerium|commission|embassy|government|bundes/i.test(funder) ? "Government" : "Foundation",
    amount: amount && amount.currency !== "GBP" ? amount.amount : 0,
    amountKnown: !!amount && amount.currency !== "GBP",
    currency: amount?.currency === "USD" ? "USD" : "EUR",
    deadline: deadline ?? "Not announced",
    opensOn,
    status: opensOn && opensOn > today ? "Upcoming" : deadline && deadline < today ? "Closed" : "Open",
    url,
    eligibility: plainText(eligibility),
    description,
    notes,
  };
}

// ---- Spreadsheets of grants ------------------------------------------------------------------

/** Accepted column names (lower-case) → field. Several spellings are allowed, in English and German. */
type Field = "name" | "funder" | "region" | "missions" | "type" | "amount" | "status" | "deadline" | "opening" | "eligibility" | "url" | "description";
const COLUMNS: Record<string, Field> = {
  name: "name", title: "name", grant: "name", "grant name": "name", opportunity: "name", titel: "name", programm: "name",
  funder: "funder", donor: "funder", foundation: "funder", "funding organisation": "funder", "funding organization": "funder", geber: "funder", fördergeber: "funder", stiftung: "funder",
  region: "region", country: "region", land: "region",
  missions: "missions", mission: "missions", themes: "missions", topics: "missions", themen: "missions",
  type: "type", "funder type": "type", typ: "type",
  amount: "amount", "amount (eur)": "amount", budget: "amount", "max amount": "amount", betrag: "amount", fördersumme: "amount",
  status: "status",
  deadline: "deadline", "closing date": "deadline", frist: "deadline", "due date": "deadline",
  opening: "opening", "opens on": "opening", "opening date": "opening", start: "opening",
  eligibility: "eligibility", "who can apply": "eligibility", "eligible applicants": "eligibility",
  url: "url", link: "url", website: "url",
  description: "description", summary: "description", notes: "description", beschreibung: "description",
};

export interface SheetImport { grants: Grant[]; skipped: { row: number; reason: string }[]; unknownColumns: string[]; error?: string }

/** Grants from spreadsheet rows. Only name and funder are required; everything else is optional. */
export function grantsFromRows(rows: string[][], idPrefix: string): SheetImport {
  const header = (rows[0] ?? []).map((h) => String(h).trim().toLowerCase());
  const fields = header.map((h) => COLUMNS[h]);
  if (!fields.includes("name") || !fields.includes("funder")) {
    return { grants: [], skipped: [], unknownColumns: [], error: "The first row must be column names, including a name (or title) column and a funder column." };
  }
  const unknownColumns = header.filter((h, i) => h && !fields[i]);
  const today = new Date().toISOString().slice(0, 10);
  const grants: Grant[] = [];
  const skipped: SheetImport["skipped"] = [];
  for (const [i, row] of rows.slice(1).entries()) {
    const v: Partial<Record<Field, string>> = {};
    fields.forEach((f, j) => { if (f && !v[f]) v[f] = String(row[j] ?? "").trim(); });
    if (!v.name && !v.funder) continue; // empty row
    if (!v.name || !v.funder) { skipped.push({ row: i + 2, reason: "missing name or funder" }); continue; }
    const rawAmount = (v.amount ?? "").replace(/[€$£\s]|eur|usd/gi, "").replace(/[.,](?=\d{3}(\D|$))/g, "").replace(",", ".");
    const amount = Number(rawAmount);
    const deadline = /^\d{4}-\d{2}-\d{2}$/.test(v.deadline ?? "") ? v.deadline! : writtenDate(v.deadline ?? "") ?? "Not announced";
    const opensOn = /^\d{4}-\d{2}-\d{2}$/.test(v.opening ?? "") ? v.opening : writtenDate(v.opening ?? "");
    const listed = (v.missions ?? "").split(/[|;,]/).map((m) => m.trim()).filter(Boolean);
    const missions = [...new Set([...listed.filter((m) => MISSIONS.includes(m)), ...inferMissions(v.name, v.description ?? "", `${v.description ?? ""} ${listed.join(" ")}`)])];
    const status = STATUSES.find((s) => s.toLowerCase() === (v.status ?? "").toLowerCase())
      ?? (opensOn && opensOn > today ? "Upcoming" : deadline !== "Not announced" && deadline < today ? "Closed" : "Open");
    grants.push({
      id: `${idPrefix}${i}`, name: v.name.slice(0, 200), funder: v.funder.slice(0, 120),
      region: REGIONS.find((r) => r.toLowerCase() === (v.region ?? "").toLowerCase()) ?? (/germany|deutschland|europe|eu\b/i.test(v.region ?? "") ? "Europe" : "Global"),
      missions, type: TYPES.find((t) => t.toLowerCase() === (v.type ?? "").toLowerCase()) ?? "Foundation",
      amount: Number.isFinite(amount) && amount > 0 ? amount : 0, amountKnown: Number.isFinite(amount) && amount > 0,
      currency: /\$|usd/i.test(v.amount ?? "") ? "USD" : "EUR",
      status, deadline, opensOn, url: /^https?:\/\//i.test(v.url ?? "") ? v.url! : "",
      eligibility: v.eligibility || "", description: v.description || undefined, source: "team",
    });
  }
  return { grants, skipped, unknownColumns };
}
