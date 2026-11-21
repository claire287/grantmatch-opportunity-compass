import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, ExternalLink, FileUp, Loader2, RotateCcw, Save, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_CAPS, DEFAULT_WEIGHTS, SCORE_FRACTIONS, WEIGHT_LABELS, effectiveWeights, normalizeWeights, type Caps, type KironTerm, type WeightKey, type Weights } from "@/lib/grants";
import { useSaveSettings, type TeamSettings } from "@/lib/team";
import { parseDonorList } from "@/lib/donors";
import { GOALS, parseWeightsText, suggestWeights, weightPrompt, type Goal } from "@/lib/weight-suggestion";
import { scoreRulesText } from "./parts";

const HELP: Record<WeightKey, string> = {
  mission: "How well the grant matches the selected profile’s missions and keywords.",
  funding: "Grant size (€50,000+ scores highest; unknown amounts are neutral).",
  relationship: "Full points when the funder is on Kiron’s donor list (below).",
  similarity: "How many of the key terms from Kiron’s uploaded documents appear in the grant.",
};

const parseDonors = (text: string) => [...new Set(text.split(/[\n;]/).map((d) => d.trim()).filter((d) => d.length >= 3))];

/** Unsaved changes, kept by the dashboard so they survive switching pages. */
export interface SettingsDraft { weights: Weights; caps: Caps; donors: string[] }

export function SettingsView({ settings, profileLabel, draft, onPreview }: { settings: TeamSettings; profileLabel: string; draft: SettingsDraft | null; onPreview: (w: Weights, c: Caps, donors: string[]) => void }) {
  const [weights, setWeights] = useState<Weights>(draft?.weights ?? settings.weights);
  const [caps, setCaps] = useState<Caps>(draft?.caps ?? settings.caps);
  const [terms, setTerms] = useState<KironTerm[]>(settings.kironTerms);
  const [donorText, setDonorText] = useState(settings.donors.join("\n"));
  const save = useSaveSettings();
  const donorSave = useSaveSettings();
  // When saved values change (a save here or by a teammate), take just the parts that changed, so
  // saving the donor list doesn't undo an unsaved weight change.
  const last = useRef(settings);
  useEffect(() => {
    const prev = last.current; last.current = settings;
    if (JSON.stringify(prev.weights) !== JSON.stringify(settings.weights)) setWeights(settings.weights);
    if (JSON.stringify(prev.caps) !== JSON.stringify(settings.caps)) setCaps(settings.caps);
    if (JSON.stringify(prev.kironTerms) !== JSON.stringify(settings.kironTerms)) setTerms(settings.kironTerms);
    // A teammate changed the donor list while this page had no unsaved edits to it.
    if (JSON.stringify(prev.donors) !== JSON.stringify(settings.donors) && JSON.stringify(parseDonors(donorTextRef.current)) === JSON.stringify(prev.donors)) setDonorText(settings.donors.join("\n"));
  }, [settings]);
  const donors = useMemo(() => parseDonors(donorText), [donorText]);
  const donorTextRef = useRef(donorText);
  donorTextRef.current = donorText;
  // The donor list saves itself a moment after each change, so nothing is lost when leaving the page.
  const [donorState, setDonorState] = useState<"saved" | "saving" | "error">("saved");
  useEffect(() => {
    if (JSON.stringify(donors) === JSON.stringify(settings.donors)) { setDonorState("saved"); return; }
    setDonorState("saving");
    const t = setTimeout(() => {
      donorSave.mutateAsync({ donors }).then(() => setDonorState("saved")).catch((e) => { setDonorState("error"); toast.error(e instanceof Error ? e.message : "Could not save the donor list"); });
    }, 900);
    return () => clearTimeout(t);
  }, [donors]); // eslint-disable-line react-hooks/exhaustive-deps
  const fileRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  async function importDonors(file: File) {
    setImporting(true);
    try {
      const isSheet = /\.(xlsx|csv)$/i.test(file.name);
      const text = isSheet
        ? (await import("@/lib/document-import").then((m) => m.readSpreadsheet(file))).map((r) => r.filter(Boolean)[0] ?? "").join("\n")
        : await import("@/lib/document-import").then((m) => m.extractText(file));
      const found = parseDonorList(text);
      if (!found.length) { toast.error("No funder names found in that file", { description: "If it’s a scanned PDF, copy the names into the box instead." }); return; }
      const existing = new Set(donors.map((d) => d.toLowerCase()));
      const added = found.filter((d) => !existing.has(d.toLowerCase()));
      setDonorText([...donors, ...added].join("\n"));
      toast.success(`Added ${added.length} funder${added.length === 1 ? "" : "s"} from ${file.name}`, { description: "Check the list and delete any lines that aren’t funders. It saves automatically." });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not read that file"); }
    finally { setImporting(false); }
  }
  const has = { terms: terms.length > 0, donors: donors.length > 0 };
  const normalized = useMemo(() => normalizeWeights(weights), [weights]);
  const used = effectiveWeights(normalized, has);
  useEffect(() => onPreview(normalized, caps, donors), [normalized, caps, donors, onPreview]);
  const dirty = JSON.stringify(normalized) !== JSON.stringify(settings.weights) || JSON.stringify(caps) !== JSON.stringify(settings.caps) || terms.length !== settings.kironTerms.length;

  async function onSave() {
    try { await save.mutateAsync({ weights: normalized, caps, kironTerms: terms }); toast.success("Settings saved for the whole team"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not save"); }
  }

  return (
    <div className="space-y-6">
      <SuggestPanel has={has} current={normalized} terms={terms} donors={donors} profileLabel={profileLabel} onApply={(w) => { setWeights(w); toast.success("Suggested weights applied", { description: "Check the preview below, then save for the team." }); }} />

      <section className="rounded-xl border bg-card p-5 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold">Fit score weights</h2>
            <p className="text-sm text-muted-foreground">Set how much each part counts. Weights are scaled to add up to 100. Results update as you move the sliders; save to apply them for everyone. The score is about fit only: eligibility and whether a call is open are shown separately.</p>
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => { setWeights(DEFAULT_WEIGHTS); setCaps(DEFAULT_CAPS); }}><RotateCcw className="h-4 w-4" /> Defaults</Button>
            <Button size="sm" disabled={!dirty || save.isPending} onClick={onSave}><Save className="h-4 w-4" />{save.isPending ? "Saving…" : "Save for team"}</Button>
          </div>
        </div>
        <div className="mt-5 space-y-5">
          {(Object.keys(WEIGHT_LABELS) as WeightKey[]).map((k) => (
            <div key={k}>
              <div className="mb-1 flex items-baseline justify-between gap-3">
                <label htmlFor={`w-${k}`} className="text-sm font-semibold">{WEIGHT_LABELS[k]}</label>
                <span className="text-sm tabular-nums"><b>{used[k]}</b><span className="text-muted-foreground"> / 100 points{used[k] !== normalized[k] ? ` (set to ${normalized[k]})` : ""}</span></span>
              </div>
              <Slider id={`w-${k}`} value={[weights[k]]} min={0} max={100} step={1} onValueChange={([v]) => setWeights({ ...weights, [k]: v ?? 0 })} aria-label={`${WEIGHT_LABELS[k]} weight`} />
              <p className="mt-1 text-xs text-muted-foreground">{HELP[k]}{k === "similarity" && !has.terms ? " Not counted yet: upload Kiron’s materials on the Documents page." : ""}{k === "relationship" && !has.donors ? " Not counted yet: add Kiron’s donors below." : ""}</p>
            </div>
          ))}
        </div>
        <div className="mt-6 space-y-3 border-t pt-4">
          <label className="flex items-start gap-3 text-sm"><Switch checked={caps.noMission} onCheckedChange={(v) => setCaps({ ...caps, noMission: v })} /><span><b>Cap grants with no match at {SCORE_FRACTIONS.noMissionCap}</b><br /><span className="text-muted-foreground">So a grant that matches none of the profile’s missions or keywords can’t outrank one that does.</span></span></label>
        </div>
        {dirty && <p role="status" className="mt-4 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">You have unsaved changes to the weights. They’re kept while you use other pages; click “Save for team” to apply them for everyone.</p>}
        <p className="mt-4 text-xs text-muted-foreground">{scoreRulesText(normalized, has)}</p>
        {settings.updatedAt && <p className="mt-2 text-xs text-muted-foreground">Last saved {new Date(settings.updatedAt).toLocaleString()}{settings.updatedBy ? ` by ${settings.updatedBy}` : ""}.</p>}
      </section>

      <section className="rounded-xl border bg-card p-5 shadow-card">
        <h2 className="font-display text-lg font-semibold">Kiron’s past and current donors</h2>
        <p className="text-sm text-muted-foreground">One funder per line (e.g. “Avery Dennison Foundation”), or import them from a file. Grants from these funders get a “Kiron funder” label and the donor-list points. Names are matched as whole words in the funder, programme and title.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" disabled={importing} onClick={() => fileRef.current?.click()}>{importing ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />} Import from PDF, Word or spreadsheet</Button>
          <input ref={fileRef} type="file" hidden accept=".pdf,.docx,.txt,.md,.xlsx,.csv" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void importDonors(f); }} />
          {donors.length > 0 && <Button size="sm" variant="ghost" onClick={() => { if (window.confirm("Remove all funders from the donor list?")) setDonorText(""); }}>Clear list</Button>}
        </div>
        <Textarea className="mt-3" rows={8} value={donorText} onChange={(e) => setDonorText(e.target.value)} placeholder={"Avery Dennison Foundation\nRobert Bosch Stiftung\n…"} aria-label="Kiron’s donors, one per line" />
        <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground" role="status">{donors.length} funder{donors.length === 1 ? "" : "s"} · {donorState === "saving" ? "Saving…" : donorState === "error" ? "Not saved – check your connection" : <><Check className="h-3 w-3" /> Saved for the team</>}</p>
      </section>

      <section className="rounded-xl border bg-card p-5 shadow-card">
        <h2 className="font-display text-lg font-semibold">Key terms from Kiron’s documents</h2>
        <p className="text-sm text-muted-foreground">Found automatically in the documents uploaded as “Kiron materials”. Used for the similarity score and to pick background passages for applications. Remove any that don’t describe Kiron’s work, then save.</p>
        {terms.length ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {terms.map((t) => (
              <span key={t.term} className="inline-flex items-center gap-1 rounded-full border bg-muted px-2.5 py-0.5 text-xs">
                {t.term}
                <button type="button" aria-label={`Remove ${t.term}`} onClick={() => setTerms(terms.filter((x) => x.term !== t.term))} className="text-muted-foreground hover:text-destructive"><X className="h-3 w-3" /></button>
              </span>
            ))}
          </div>
        ) : <p className="mt-3 text-sm text-muted-foreground">None yet. Upload Kiron’s materials on the Documents page.</p>}
      </section>
    </div>
  );
}

function SuggestPanel({ has, current, terms, donors, profileLabel, onApply }: { has: { terms: boolean; donors: boolean }; current: Weights; terms: KironTerm[]; donors: string[]; profileLabel: string; onApply: (w: Weights) => void }) {
  const [goal, setGoal] = useState<Goal>("closest");
  const [note, setNote] = useState("");
  const [answer, setAnswer] = useState("");
  const s = suggestWeights(goal, has);
  const keys = Object.keys(WEIGHT_LABELS) as WeightKey[];
  const prompt = weightPrompt({ goalNote: note || GOALS[goal].label, current, terms, donors, profile: profileLabel });
  const parsed = answer.trim() ? parseWeightsText(answer) : null;
  return (
    <section className="rounded-xl border bg-card p-5 shadow-card">
      <h2 className="flex items-center gap-2 font-display text-lg font-semibold"><Sparkles className="h-4 w-4 text-primary" /> Not sure? Get a suggestion</h2>
      <p className="text-sm text-muted-foreground">Pick what matters most right now for a suggested set of weights, or ask Claude for advice and paste its answer back.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {(Object.keys(GOALS) as Goal[]).map((g) => (
          <label key={g} className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm ${goal === g ? "border-primary bg-primary/5" : ""}`}>
            <input type="radio" name="goal" className="mt-1" checked={goal === g} onChange={() => setGoal(g)} />{GOALS[g].label}
          </label>
        ))}
      </div>
      <div className="mt-3 rounded-lg bg-muted p-3 text-sm">
        <p className="font-semibold">Suggested: {keys.map((k) => `${WEIGHT_LABELS[k]} ${s.weights[k]}`).join(" · ")}</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">{s.why.map((w) => <li key={w}>{w}</li>)}</ul>
        <Button size="sm" className="mt-2" onClick={() => onApply(s.weights)}>Use these weights</Button>
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-semibold">Ask Claude for advice (free, in Claude.ai)</summary>
        <div className="mt-2 space-y-2">
          <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional: what the team needs, e.g. “THRIVE is our priority; we need unrestricted funding of €100k+ before June”" aria-label="What the team needs right now" />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={async () => { try { await navigator.clipboard.writeText(prompt); toast.success("Prompt copied"); } catch { toast.error("Could not copy; select the text below instead."); } }}><Copy className="h-4 w-4" /> Copy prompt</Button>
            <Button size="sm" variant="outline" asChild><a href="https://claude.ai/new" target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" /> Open Claude.ai</a></Button>
          </div>
          <Textarea rows={5} readOnly value={prompt} className="font-mono text-xs" aria-label="Prompt for Claude" />
          <Textarea rows={3} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Paste Claude’s answer here (it ends with a WEIGHTS: line)" aria-label="Claude’s answer" />
          {answer.trim() && (parsed
            ? <div className="flex flex-wrap items-center gap-2"><span className="text-xs">Read: {keys.map((k) => `${WEIGHT_LABELS[k]} ${parsed[k]}`).join(" · ")}</span><Button size="sm" onClick={() => onApply(parsed)}>Use these weights</Button></div>
            : <p className="text-xs text-destructive">Couldn’t find the weights. Make sure the answer includes a line like “WEIGHTS: mission=60, funding=20, relationship=10, similarity=10”.</p>)}
        </div>
      </details>
    </section>
  );
}
