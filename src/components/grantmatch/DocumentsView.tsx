import { useRef, useState } from "react";
import { Download, FileSpreadsheet, FileText, Loader2, Trash2, Upload, BookOpen } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { MISSIONS, REGIONS, TYPES, fundingAmount, type Grant } from "@/lib/grants";
import { DOCUMENT_ACCEPT, SPREADSHEET_ACCEPT, extractText, grantsFromRows, readSpreadsheet, suggestGrantFields, type SheetImport } from "@/lib/document-import";
import { extractKeyTerms } from "@/lib/kiron-terms";
import { deleteDocument, documentDownloadUrl, saveDocument, saveTeamGrants, useSaveSettings, type TeamDocument } from "@/lib/team";
import { niceDate } from "./parts";

const KIND_LABEL = { grant_call: "Funding call", kiron_material: "Kiron material", spreadsheet: "Spreadsheet of grants" } as const;

export function DocumentsView({ documents, onOpenGrant }: { documents: TeamDocument[]; onOpenGrant: (id: string) => void }) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["team"] });
  return (
    <div className="space-y-6">
      <Tabs defaultValue="call" className="rounded-xl border bg-card p-5 shadow-card">
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="call"><FileText className="mr-1 h-4 w-4" /> Funding call</TabsTrigger>
          <TabsTrigger value="materials"><BookOpen className="mr-1 h-4 w-4" /> Kiron materials</TabsTrigger>
          <TabsTrigger value="sheet"><FileSpreadsheet className="mr-1 h-4 w-4" /> Spreadsheet of grants</TabsTrigger>
        </TabsList>
        <TabsContent value="call"><CallUpload onSaved={(id) => { refresh(); onOpenGrant(id); }} /></TabsContent>
        <TabsContent value="materials"><MaterialsUpload documents={documents} onSaved={refresh} /></TabsContent>
        <TabsContent value="sheet"><SheetUpload onSaved={refresh} /></TabsContent>
      </Tabs>

      <section className="rounded-xl border bg-card p-5 shadow-card">
        <h2 className="font-display text-lg font-semibold">Uploaded documents ({documents.length})</h2>
        <p className="text-sm text-muted-foreground">Visible to signed-in team members only. Deleting a funding call or spreadsheet keeps the grants that were added from it.</p>
        {documents.length ? (
          <ul className="mt-3 divide-y">
            {documents.map((d) => <DocumentRow key={d.id} d={d} documents={documents} onChanged={refresh} />)}
          </ul>
        ) : <p className="mt-3 text-sm text-muted-foreground">Nothing uploaded yet.</p>}
      </section>
    </div>
  );
}

function DocumentRow({ d, documents, onChanged }: { d: TeamDocument; documents: TeamDocument[]; onChanged: () => void }) {
  const saveSettings = useSaveSettings();
  return (
    <li className="flex flex-wrap items-center gap-3 py-3 text-sm">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{d.title}</p>
        <p className="text-xs text-muted-foreground">{KIND_LABEL[d.kind]} · {d.fileName} · {new Date(d.createdAt).toLocaleDateString()}{d.createdBy ? ` · ${d.createdBy}` : ""} · {d.text.length.toLocaleString()} characters of text</p>
      </div>
      {d.storagePath && <Button size="sm" variant="ghost" onClick={async () => { const url = await documentDownloadUrl(d); if (url) window.open(url, "_blank", "noopener"); else toast.error("Could not open the file."); }}><Download className="h-4 w-4" /> Original</Button>}
      <Button size="sm" variant="ghost" className="text-destructive" aria-label={`Delete ${d.title}`} onClick={async () => {
        if (!window.confirm(`Delete “${d.title}” for the whole team?`)) return;
        try {
          await deleteDocument(d);
          if (d.kind === "kiron_material") {
            const rest = documents.filter((x) => x.kind === "kiron_material" && x.id !== d.id).map((x) => x.text);
            await saveSettings.mutateAsync({ kironTerms: rest.length ? extractKeyTerms(rest) : [] });
          }
          onChanged();
        } catch (e) { toast.error(e instanceof Error ? e.message : "Could not delete"); }
      }}><Trash2 className="h-4 w-4" /></Button>
    </li>
  );
}

function FilePicker({ accept, multiple, busy, label, onFiles }: { accept: string; multiple?: boolean; busy: boolean; label: string; onFiles: (f: File[]) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="mt-4 rounded-lg border-2 border-dashed p-6 text-center"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); const fs = [...e.dataTransfer.files]; if (fs.length) onFiles(multiple ? fs : fs.slice(0, 1)); }}>
      <Button type="button" disabled={busy} onClick={() => ref.current?.click()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}{busy ? "Reading…" : label}</Button>
      <p className="mt-2 text-xs text-muted-foreground">or drop {multiple ? "files" : "a file"} here · {accept.replaceAll(",", ", ")} · up to 15 MB</p>
      <input ref={ref} type="file" accept={accept} multiple={multiple} hidden onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ""; if (fs.length) onFiles(fs); }} />
    </div>
  );
}

// ---- Funding call: read, suggest, review, save ----------------------------------------------

type Draft = Grant & { notes: string[] };

function CallUpload({ onSaved }: { onSaved: (grantId: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [g, setG] = useState<Draft | null>(null);

  async function read([f]: File[]) {
    if (!f) return;
    setBusy(true);
    try {
      const t = await extractText(f);
      const s = suggestGrantFields(t, f.name);
      setFile(f); setText(t);
      setG({ id: "", name: s.name ?? f.name, funder: s.funder ?? "", region: s.region ?? "Global", missions: s.missions ?? [], type: s.type ?? "Foundation", amount: s.amount ?? 0, amountKnown: s.amountKnown ?? false, currency: s.currency ?? "EUR", status: s.status ?? "Open", deadline: s.deadline ?? "Not announced", opensOn: s.opensOn, url: s.url ?? "", eligibility: s.eligibility ?? "", description: s.description, source: "team", notes: s.notes });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not read the file"); }
    setBusy(false);
  }

  async function save() {
    if (!g || !file) return;
    if (!g.name.trim() || !g.funder.trim()) { toast.error("Name and funder are required."); return; }
    setBusy(true);
    try {
      const docId = await saveDocument(file, "grant_call", g.name, text);
      const id = `team-${crypto.randomUUID()}`;
      const { notes: _n, ...grant } = g;
      await saveTeamGrants([{ ...grant, id, amountKnown: grant.amount > 0 }], docId);
      toast.success("Grant added for the team", { description: "It now appears in Discover with its fit score." });
      setG(null); setFile(null); setText("");
      onSaved(id);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not save"); }
    setBusy(false);
  }

  const set = (patch: Partial<Draft>) => g && setG({ ...g, ...patch });
  return (
    <div className="pt-2">
      <p className="text-sm text-muted-foreground">Upload a call for proposals or guidelines (PDF or Word). The tool reads it and fills in the grant details for you to check. Nothing is saved until you click Save.</p>
      {!g ? <FilePicker accept={DOCUMENT_ACCEPT} busy={busy} label="Choose a funding call" onFiles={read} /> : (
        <div className="mt-4 space-y-4">
          {g.notes.length > 0 && <ul className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">{g.notes.map((n) => <li key={n}>• {n}</li>)}</ul>}
          <p className="text-xs text-muted-foreground">Filled in automatically from <b>{file?.name}</b>. Check each field against the document.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <F label="Grant name"><Input value={g.name} onChange={(e) => set({ name: e.target.value })} /></F>
            <F label="Funder"><Input value={g.funder} onChange={(e) => set({ funder: e.target.value })} /></F>
            <F label="Deadline"><Input type="date" value={/^\d{4}-/.test(g.deadline) ? g.deadline : ""} onChange={(e) => set({ deadline: e.target.value || "Not announced" })} /></F>
            <F label="Opens (if not yet open)"><Input type="date" value={g.opensOn ?? ""} onChange={(e) => set({ opensOn: e.target.value || undefined, status: e.target.value && e.target.value > new Date().toISOString().slice(0, 10) ? "Upcoming" : "Open" })} /></F>
            <F label={`Maximum per grant (${g.currency})`}><Input type="number" min={0} value={g.amount || ""} placeholder="Not stated" onChange={(e) => set({ amount: Number(e.target.value) || 0 })} /></F>
            <F label="Currency"><select className="h-9 rounded-md border bg-card px-2 text-sm" value={g.currency} onChange={(e) => set({ currency: e.target.value as "EUR" | "USD" })}><option>EUR</option><option>USD</option></select></F>
            <F label="Region"><select className="h-9 rounded-md border bg-card px-2 text-sm" value={g.region} onChange={(e) => set({ region: e.target.value })}>{REGIONS.map((r) => <option key={r}>{r}</option>)}</select></F>
            <F label="Funder type"><select className="h-9 rounded-md border bg-card px-2 text-sm" value={g.type} onChange={(e) => set({ type: e.target.value })}>{TYPES.map((r) => <option key={r}>{r}</option>)}</select></F>
            <F label="Link to the call" wide><Input type="url" value={g.url} placeholder="https://" onChange={(e) => set({ url: e.target.value })} /></F>
          </div>
          <fieldset><legend className="mb-2 text-sm font-medium">Missions (suggested from the text)</legend>
            <div className="grid gap-2 sm:grid-cols-3">{MISSIONS.map((m) => <label key={m} className="flex items-center gap-2 text-sm"><Checkbox checked={g.missions.includes(m)} onCheckedChange={() => set({ missions: g.missions.includes(m) ? g.missions.filter((x) => x !== m) : [...g.missions, m] })} />{m}</label>)}</div>
          </fieldset>
          <F label="Summary"><Textarea rows={3} value={g.description ?? ""} onChange={(e) => set({ description: e.target.value })} /></F>
          <F label="Who can apply"><Textarea rows={3} value={g.eligibility} onChange={(e) => set({ eligibility: e.target.value })} /></F>
          <div className="flex gap-2">
            <Button disabled={busy} onClick={save}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Save grant for the team</Button>
            <Button variant="ghost" onClick={() => { setG(null); setFile(null); }}>Cancel</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function F({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return <div className={wide ? "grid gap-1.5 sm:col-span-2" : "grid gap-1.5"}><Label>{label}</Label>{children}</div>;
}

// ---- Kiron materials ----------------------------------------------------------------------

function MaterialsUpload({ documents, onSaved }: { documents: TeamDocument[]; onSaved: () => void }) {
  const [busy, setBusy] = useState(false);
  const saveSettings = useSaveSettings();
  async function upload(files: File[]) {
    setBusy(true);
    const texts: string[] = [];
    for (const f of files) {
      try {
        const t = await extractText(f);
        await saveDocument(f, "kiron_material", f.name.replace(/\.[^.]+$/, ""), t);
        texts.push(t);
      } catch (e) { toast.error(`${f.name}: ${e instanceof Error ? e.message : "could not read"}`); }
    }
    if (texts.length) {
      const all = [...documents.filter((d) => d.kind === "kiron_material").map((d) => d.text), ...texts];
      try {
        await saveSettings.mutateAsync({ kironTerms: extractKeyTerms(all) });
        toast.success(`${texts.length} document${texts.length > 1 ? "s" : ""} added`, { description: "Key terms updated. Give “Similarity to Kiron’s documents” a weight in Settings to use them in scores." });
      } catch (e) { toast.error(e instanceof Error ? e.message : "Could not update key terms"); }
      onSaved();
    }
    setBusy(false);
  }
  return (
    <div className="pt-2">
      <p className="text-sm text-muted-foreground">Upload Kiron’s own documents: past proposals, strategy, programme descriptions, annual reports. The tool picks out Kiron’s key terms for the optional similarity score, and suggests relevant passages when you write applications. Text is read in your browser; no AI is used.</p>
      <FilePicker accept={DOCUMENT_ACCEPT} multiple busy={busy} label="Choose Kiron documents" onFiles={upload} />
    </div>
  );
}

// ---- Spreadsheets -------------------------------------------------------------------------

function SheetUpload({ onSaved }: { onSaved: () => void }) {
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<SheetImport | null>(null);
  async function read([f]: File[]) {
    if (!f) return;
    setBusy(true);
    try { const rows = await readSpreadsheet(f); setFile(f); setResult(grantsFromRows(rows, `team-${crypto.randomUUID()}-`)); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not read the file"); }
    setBusy(false);
  }
  async function save() {
    if (!file || !result?.grants.length) return;
    setBusy(true);
    try {
      const summary = result.grants.map((g) => `${g.name} — ${g.funder}`).join("\n");
      const docId = await saveDocument(file, "spreadsheet", file.name.replace(/\.[^.]+$/, ""), summary);
      const n = await saveTeamGrants(result.grants.map((g) => ({ ...g, id: `team-${crypto.randomUUID()}` })), docId);
      toast.success(`${n} grants added for the team`);
      setFile(null); setResult(null); onSaved();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not save"); }
    setBusy(false);
  }
  return (
    <div className="pt-2">
      <p className="text-sm text-muted-foreground">Upload an Excel (.xlsx) or CSV list of grants. The first row must be column names. Required: <b>name</b> (or title) and <b>funder</b>. Optional: deadline, amount, url, region, type, missions, status, opening, eligibility, description. German column names like Titel, Fördergeber, Frist and Betrag also work.</p>
      {!result ? <FilePicker accept={SPREADSHEET_ACCEPT} busy={busy} label="Choose a spreadsheet" onFiles={read} /> : (
        <div className="mt-4 space-y-3">
          {result.error ? <p role="alert" className="text-sm text-destructive">{result.error}</p> : (
            <>
              <p className="text-sm"><b>{result.grants.length}</b> grants found in {file?.name}.{result.skipped.length ? ` ${result.skipped.length} rows skipped (${result.skipped.slice(0, 5).map((s) => `row ${s.row}: ${s.reason}`).join("; ")}).` : ""}{result.unknownColumns.length ? ` Ignored columns: ${result.unknownColumns.join(", ")}.` : ""}</p>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead><tr className="border-b bg-muted text-left text-xs"><th className="p-2">Name</th><th className="p-2">Funder</th><th className="p-2">Deadline</th><th className="p-2">Amount</th><th className="p-2">Missions</th></tr></thead>
                  <tbody>{result.grants.slice(0, 10).map((g) => <tr key={g.id} className="border-b last:border-0"><td className="p-2">{g.name}</td><td className="p-2">{g.funder}</td><td className="p-2">{niceDate(g.deadline)}</td><td className="p-2">{fundingAmount(g)}</td><td className="p-2 text-xs">{g.missions.join(", ")}</td></tr>)}</tbody>
                </table>
              </div>
              {result.grants.length > 10 && <p className="text-xs text-muted-foreground">Showing the first 10.</p>}
            </>
          )}
          <div className="flex gap-2">
            {!result.error && <Button disabled={busy || !result.grants.length} onClick={save}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Add {result.grants.length} grants for the team</Button>}
            <Button variant="ghost" onClick={() => { setResult(null); setFile(null); }}>{result.error ? "Try another file" : "Cancel"}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
