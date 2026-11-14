import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, ClipboardCopy, ExternalLink, Loader2, Save, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { DOC_TYPES, buildPrompt, checkDraft, detectLimits, detectQuestions, requirementsChecklist, type DocType, type Limits } from "@/lib/application-helper";
import type { Grant } from "@/lib/grants";
import { relevantPassages } from "@/lib/kiron-terms";
import { useSaveApplication, type ApplicationDraft, type TeamDocument } from "@/lib/team";
import { cn } from "@/lib/utils";

const blank = (g: Grant): ApplicationDraft => ({
  grantId: g.id, grantName: g.name, grant: g, docType: "loi", instructions: "", draft: "", context: "",
  language: g.id.startsWith("de-") ? "German" : "English", tone: "clear, warm and confident", result: "", status: "Drafting",
});

async function copy(text: string, what: string) {
  try { await navigator.clipboard.writeText(text); toast.success(`${what} copied`); }
  catch { toast.error("Couldn't copy automatically. Select the text and copy it yourself."); }
}

export function ApplicationHelper({ grant, initial, signedIn, materials, onClose }: {
  grant: Grant | null; initial?: ApplicationDraft | null | undefined; signedIn: boolean; materials: TeamDocument[]; onClose: () => void;
}) {
  const [a, setA] = useState<ApplicationDraft | null>(null);
  const [limits, setLimits] = useState<Limits>({});
  const [picked, setPicked] = useState<Set<number>>(new Set([0, 1, 2]));
  const save = useSaveApplication();

  useEffect(() => {
    if (!grant) { setA(null); return; }
    const start = initial ? { ...initial, grant: initial.grant ?? grant } : blank(grant);
    setA(start); setLimits(detectLimits(start.instructions)); setPicked(new Set([0, 1, 2]));
  }, [grant, initial]);

  const set = (patch: Partial<ApplicationDraft>) => setA((p) => (p ? { ...p, ...patch } : p));
  const onInstructions = (instructions: string) => { set({ instructions }); setLimits(detectLimits(instructions)); };

  const questions = useMemo(() => (a ? detectQuestions(a.instructions) : []), [a?.instructions]);
  const candidates = useMemo(() => (grant && a && signedIn ? relevantPassages(materials.map((d) => ({ title: d.title, text: d.text })), `${grant.name} ${grant.description ?? ""} ${a.instructions} ${a.context}`, 5) : []), [grant, a?.instructions, a?.context, materials, signedIn]);
  const input = a && grant ? { grant, docType: a.docType as DocType, instructions: a.instructions, draft: a.draft, context: a.context, language: a.language, tone: a.tone, limits, passages: candidates.filter((_, i) => picked.has(i)) } : null;
  const prompt = useMemo(() => (input ? buildPrompt(input) : ""), [JSON.stringify(input)]);
  const checklist = input ? requirementsChecklist(input) : [];
  const check = a ? checkDraft(a.result, limits, questions) : null;

  async function onSave() {
    if (!a) return;
    try { const id = await save.mutateAsync(a); set({ id }); toast.success("Draft saved for the team"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not save"); }
  }

  return (
    <Sheet open={!!grant} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-3xl">
        {grant && a && (
          <>
            <SheetHeader className="text-left">
              <SheetTitle className="font-display text-xl">Application helper</SheetTitle>
              <SheetDescription>{grant.name} · {grant.funder}</SheetDescription>
            </SheetHeader>
            <div className="space-y-6 px-4 pb-8">
              <p className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">Fill in what you have. The tool builds a requirements checklist and a detailed prompt with this grant’s details, the funder’s questions, your facts and relevant passages from Kiron’s documents. Paste the prompt into Claude.ai to get a draft, then paste the draft back here to check it against the limits and questions.</p>

              <section className="grid gap-3 sm:grid-cols-3">
                <div className="grid gap-1.5"><Label>What are you writing?</Label>
                  <select className="h-9 rounded-md border bg-card px-2 text-sm" value={a.docType} onChange={(e) => set({ docType: e.target.value })}>{Object.entries(DOC_TYPES).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}</select>
                </div>
                <div className="grid gap-1.5"><Label>Language</Label>
                  <select className="h-9 rounded-md border bg-card px-2 text-sm" value={a.language} onChange={(e) => set({ language: e.target.value })}>{["English", "German", "French", "Arabic", "Spanish"].map((l) => <option key={l}>{l}</option>)}</select>
                </div>
                <div className="grid gap-1.5"><Label htmlFor="ah-tone">Tone</Label><Input id="ah-tone" value={a.tone} onChange={(e) => set({ tone: e.target.value })} /></div>
              </section>

              <section className="grid gap-1.5">
                <Label htmlFor="ah-instr">The funder’s instructions and questions</Label>
                <Textarea id="ah-instr" rows={6} placeholder={"Paste the questions, required sections and length limits from the call, e.g.\n1. Describe the problem your project addresses (max. 300 words).\n2. Who is your target group?"} value={a.instructions} onChange={(e) => onInstructions(e.target.value)} />
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="text-muted-foreground">Length limit:</span>
                  <LimitInput label="words" value={limits.words} onChange={(v) => setLimits({ ...limits, words: v })} />
                  <LimitInput label="characters" value={limits.characters} onChange={(v) => setLimits({ ...limits, characters: v })} />
                  <LimitInput label="pages" value={limits.pages} onChange={(v) => setLimits({ ...limits, pages: v })} />
                </div>
                {questions.length > 0 && <p className="text-xs text-muted-foreground">Found {questions.length} question{questions.length > 1 ? "s" : ""}/item{questions.length > 1 ? "s" : ""} to answer.</p>}
              </section>

              <section className="grid gap-1.5">
                <Label htmlFor="ah-context">Facts to include</Label>
                <Textarea id="ah-context" rows={3} placeholder="Amount requested, duration, project name, target numbers, partners, results so far…" value={a.context} onChange={(e) => set({ context: e.target.value })} />
              </section>

              <section className="grid gap-1.5">
                <Label htmlFor="ah-draft">Your draft or notes (optional)</Label>
                <Textarea id="ah-draft" rows={5} placeholder="Leave empty to write from scratch, or paste Kiron’s draft or rough notes to improve." value={a.draft} onChange={(e) => set({ draft: e.target.value })} />
              </section>

              {signedIn ? (
                <section>
                  <p className="mb-2 text-sm font-medium">Background from Kiron’s documents</p>
                  {candidates.length ? candidates.map((p, i) => (
                    <label key={i} className="mb-2 flex items-start gap-2 rounded-lg border p-3 text-xs">
                      <Checkbox checked={picked.has(i)} onCheckedChange={() => setPicked((s) => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n; })} />
                      <span><b>{p.title}</b>: {p.text.slice(0, 280)}{p.text.length > 280 ? "…" : ""}</span>
                    </label>
                  )) : <p className="text-xs text-muted-foreground">{materials.length ? "No passages closely related to this grant." : "Upload Kiron’s materials on the Documents page to include relevant passages here."}</p>}
                </section>
              ) : <p className="text-xs text-muted-foreground">Sign in as a team member to include passages from Kiron’s documents and save drafts.</p>}

              <Tabs defaultValue="prompt" className="rounded-xl border p-4">
                <TabsList><TabsTrigger value="prompt">Prompt for Claude.ai</TabsTrigger><TabsTrigger value="checklist">Requirements</TabsTrigger><TabsTrigger value="outline">Outline</TabsTrigger></TabsList>
                <TabsContent value="prompt" className="space-y-2">
                  <Textarea readOnly rows={12} value={prompt} className="font-mono text-xs" aria-label="Prompt" />
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => copy(prompt, "Prompt")}><ClipboardCopy className="h-4 w-4" /> Copy prompt</Button>
                    <Button size="sm" variant="outline" asChild><a href="https://claude.ai/new" target="_blank" rel="noopener noreferrer">Open Claude.ai <ExternalLink className="h-3.5 w-3.5" /></a></Button>
                  </div>
                  <p className="text-xs text-muted-foreground">Paste the prompt into a new Claude.ai chat. You can attach the funder’s full guidelines there too.</p>
                </TabsContent>
                <TabsContent value="checklist"><ul className="space-y-1 text-sm">{checklist.map((c) => <li key={c}>☐ {c}</li>)}</ul></TabsContent>
                <TabsContent value="outline">
                  {questions.length ? <ol className="list-decimal space-y-1 pl-5 text-sm">{questions.map((q) => <li key={q}>{q}</li>)}</ol>
                    : <ol className="list-decimal space-y-1 pl-5 text-sm">{DOC_TYPES[a.docType as DocType].outline.map((o) => <li key={o}>{o}</li>)}</ol>}
                </TabsContent>
              </Tabs>

              <section className="grid gap-1.5">
                <Label htmlFor="ah-result">Paste the result to check it</Label>
                <Textarea id="ah-result" rows={8} value={a.result} onChange={(e) => set({ result: e.target.value })} placeholder="Paste the draft from Claude.ai (or your final text) here." />
                {check && a.result.trim() && (
                  <ul className="space-y-1 text-sm">
                    <Ok ok={!check.overWords && !check.overCharacters && !check.overPages}>
                      {check.words} words · {check.characters.toLocaleString()} characters · about {check.estimatedPages} page{check.estimatedPages > 1 ? "s" : ""}
                      {limits.words ? ` (limit ${limits.words} words)` : ""}{limits.characters ? ` (limit ${limits.characters.toLocaleString()} characters)` : ""}{limits.pages ? ` (limit ${limits.pages} pages)` : ""}
                    </Ok>
                    {questions.length > 0 && <Ok ok={!check.unaddressed.length}>{check.unaddressed.length ? `May not answer: ${check.unaddressed.join(" · ")}` : "Every question seems to be addressed"}</Ok>}
                    <Ok ok={!check.placeholders}>{check.placeholders ? `${check.placeholders} [placeholder${check.placeholders > 1 ? "s" : ""}] still to fill in` : "No [placeholders] left"}</Ok>
                  </ul>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="outline" disabled={!a.result.trim()} onClick={() => copy(a.result, "Text")}><ClipboardCopy className="h-4 w-4" /> Copy text</Button>
                  {signedIn && (
                    <>
                      <select className="h-9 rounded-md border bg-card px-2 text-sm" value={a.status} onChange={(e) => set({ status: e.target.value as ApplicationDraft["status"] })} aria-label="Draft status"><option>Drafting</option><option>Ready</option><option>Submitted</option></select>
                      <Button size="sm" disabled={save.isPending} onClick={onSave}>{save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{a.id ? "Save changes" : "Save draft for team"}</Button>
                    </>
                  )}
                </div>
              </section>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function LimitInput({ label, value, onChange }: { label: string; value?: number | undefined; onChange: (v: number | undefined) => void }) {
  return <label className="flex items-center gap-1"><Input type="number" min={0} className="h-7 w-20 text-xs" value={value ?? ""} onChange={(e) => onChange(Number(e.target.value) || undefined)} />{label}</label>;
}

function Ok({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return <li className={cn("flex items-start gap-2", ok ? "text-verified-foreground" : "text-amber-700 dark:text-amber-300")}>{ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />}<span>{children}</span></li>;
}

export function ApplicationsView({ drafts, onOpen, onDelete }: { drafts: ApplicationDraft[]; onOpen: (d: ApplicationDraft) => void; onDelete: (d: ApplicationDraft) => void }) {
  if (!drafts.length) return <div className="rounded-xl border border-dashed p-12 text-center text-muted-foreground">No drafts yet. Open a grant and choose “Open application helper”.</div>;
  return (
    <div className="overflow-x-auto rounded-xl border bg-card shadow-card">
      <table className="w-full text-sm">
        <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="p-3">Grant</th><th className="p-3">Document</th><th className="p-3">Status</th><th className="p-3">Last saved</th><th className="p-3" /></tr></thead>
        <tbody>{drafts.map((d) => (
          <tr key={d.id} className="border-b last:border-0">
            <td className="p-3"><button className="text-left font-medium hover:text-primary" onClick={() => onOpen(d)}>{d.grantName}</button></td>
            <td className="p-3">{DOC_TYPES[d.docType as DocType]?.label ?? d.docType}</td>
            <td className="p-3">{d.status}</td>
            <td className="p-3 text-xs text-muted-foreground">{d.updatedAt ? new Date(d.updatedAt).toLocaleString() : ""}{d.createdBy ? ` · ${d.createdBy}` : ""}</td>
            <td className="p-3 text-right"><Button size="sm" variant="ghost" onClick={() => onOpen(d)}>Open</Button><Button size="sm" variant="ghost" className="text-destructive" onClick={() => { if (window.confirm("Delete this draft for the whole team?")) onDelete(d); }}>Delete</Button></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
