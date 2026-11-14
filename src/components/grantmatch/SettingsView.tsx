import { useEffect, useMemo, useState } from "react";
import { RotateCcw, Save, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { DEFAULT_CAPS, DEFAULT_WEIGHTS, SCORE_FRACTIONS, WEIGHT_LABELS, normalizeWeights, type Caps, type KironTerm, type WeightKey, type Weights } from "@/lib/grants";
import { useSaveSettings, type TeamSettings } from "@/lib/team";
import { scoreRulesText } from "./parts";

const HELP: Record<WeightKey, string> = {
  mission: "How well the grant matches the selected profile’s missions and keywords.",
  eligibility: "Whether a Germany-based nonprofit like Kiron can apply.",
  funding: "Grant size (€50,000+ scores highest; unknown amounts are neutral).",
  status: "Open now scores higher than upcoming.",
  similarity: "How many of the key terms from Kiron’s uploaded documents appear in the grant.",
};

export function SettingsView({ settings, onPreview }: { settings: TeamSettings; onPreview: (w: Weights, c: Caps) => void }) {
  const [weights, setWeights] = useState<Weights>(settings.weights);
  const [caps, setCaps] = useState<Caps>(settings.caps);
  const [terms, setTerms] = useState<KironTerm[]>(settings.kironTerms);
  const save = useSaveSettings();
  useEffect(() => { setWeights(settings.weights); setCaps(settings.caps); setTerms(settings.kironTerms); }, [settings]);
  const normalized = useMemo(() => normalizeWeights(weights), [weights]);
  useEffect(() => onPreview(normalized, caps), [normalized, caps, onPreview]);
  const dirty = JSON.stringify(normalized) !== JSON.stringify(settings.weights) || JSON.stringify(caps) !== JSON.stringify(settings.caps) || terms.length !== settings.kironTerms.length;

  async function onSave() {
    try { await save.mutateAsync({ weights: normalized, caps, kironTerms: terms }); toast.success("Settings saved for the whole team"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not save"); }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border bg-card p-5 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold">Fit score weights</h2>
            <p className="text-sm text-muted-foreground">Set how much each part counts. Weights are scaled to add up to 100. Results update as you move the sliders; save to apply them for everyone.</p>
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
                <span className="text-sm tabular-nums"><b>{normalized[k]}</b><span className="text-muted-foreground"> / 100 points</span></span>
              </div>
              <Slider id={`w-${k}`} value={[weights[k]]} min={0} max={100} step={1} onValueChange={([v]) => setWeights({ ...weights, [k]: v ?? 0 })} aria-label={`${WEIGHT_LABELS[k]} weight`} />
              <p className="mt-1 text-xs text-muted-foreground">{HELP[k]}{k === "similarity" && !terms.length ? " Upload Kiron’s documents first (Documents page)." : ""}</p>
            </div>
          ))}
        </div>
        <div className="mt-6 space-y-3 border-t pt-4">
          <label className="flex items-start gap-3 text-sm"><Switch checked={caps.noMission} onCheckedChange={(v) => setCaps({ ...caps, noMission: v })} /><span><b>Cap grants with no match at {SCORE_FRACTIONS.noMissionCap}</b><br /><span className="text-muted-foreground">So a grant that matches none of the profile’s missions or keywords can’t outrank one that does.</span></span></label>
          <label className="flex items-start gap-3 text-sm"><Switch checked={caps.ineligible} onCheckedChange={(v) => setCaps({ ...caps, ineligible: v })} /><span><b>Cap grants Kiron likely can’t apply for at {SCORE_FRACTIONS.ineligibleCap}</b><br /><span className="text-muted-foreground">They are also hidden by default in the search filters.</span></span></label>
        </div>
        <p className="mt-4 text-xs text-muted-foreground">{scoreRulesText(normalized)}</p>
        {settings.updatedAt && <p className="mt-2 text-xs text-muted-foreground">Last saved {new Date(settings.updatedAt).toLocaleString()}{settings.updatedBy ? ` by ${settings.updatedBy}` : ""}.</p>}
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
