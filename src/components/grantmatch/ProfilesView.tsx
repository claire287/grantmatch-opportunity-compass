import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { BUILT_IN_PROFILES, MISSIONS, type MatchProfile } from "@/lib/grants";
import { useDeleteProfile, useSaveProfile } from "@/lib/team";

const empty = { id: undefined as string | undefined, label: "", missions: [] as string[], keywords: "" };

export function ProfilesView({ teamProfiles, onUse }: { teamProfiles: MatchProfile[]; onUse: (id: string) => void }) {
  const [form, setForm] = useState(empty);
  const save = useSaveProfile();
  const del = useDeleteProfile();
  const editing = !!form.id;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const keywords = form.keywords.split(/[\n,;]/).map((k) => k.trim()).filter(Boolean);
    if (!form.label.trim()) { toast.error("Give the profile a name."); return; }
    if (!form.missions.length && !keywords.length) { toast.error("Choose at least one mission or add a keyword."); return; }
    try {
      await save.mutateAsync({ id: form.id, label: form.label, missions: form.missions, keywords });
      toast.success(editing ? "Profile updated" : "Profile created", { description: "Available to the whole team in the profile menu." });
      setForm(empty);
    } catch (err) { toast.error(err instanceof Error ? err.message : "Could not save"); }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
      <form onSubmit={submit} className="space-y-4 rounded-xl border bg-card p-5 shadow-card">
        <div>
          <h2 className="font-display text-lg font-semibold">{editing ? "Edit profile" : "New matching profile"}</h2>
          <p className="text-sm text-muted-foreground">A profile decides which grants count as a match. Combine Kiron’s missions with your own keywords, e.g. a programme name’s themes or a region.</p>
        </div>
        <div className="grid gap-1.5"><Label htmlFor="p-label">Name</Label><Input id="p-label" maxLength={80} placeholder="e.g. Higher education access – MENA" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} /></div>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Missions</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {MISSIONS.map((m) => (
              <label key={m} className="flex items-center gap-2 text-sm"><Checkbox checked={form.missions.includes(m)} onCheckedChange={() => setForm({ ...form, missions: form.missions.includes(m) ? form.missions.filter((x) => x !== m) : [...form.missions, m] })} />{m}</label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-1.5">
          <Label htmlFor="p-keywords">Keywords (one per line or comma-separated)</Label>
          <Textarea id="p-keywords" rows={4} placeholder={"higher education\nonline learning\nJordan\nGeflüchtete"} value={form.keywords} onChange={(e) => setForm({ ...form, keywords: e.target.value })} />
          <p className="text-xs text-muted-foreground">Each keyword found in a grant’s title or summary counts as a match, like a mission. Whole words only; English and German both work.</p>
        </div>
        <div className="flex gap-2">
          <Button type="submit" disabled={save.isPending}>{editing ? "Save changes" : <><Plus className="h-4 w-4" /> Create profile</>}</Button>
          {editing && <Button type="button" variant="ghost" onClick={() => setForm(empty)}>Cancel</Button>}
        </div>
      </form>

      <div className="space-y-3">
        <h2 className="font-display text-lg font-semibold">Profiles</h2>
        {teamProfiles.map((p) => (
          <div key={p.id} className="rounded-xl border bg-card p-4 shadow-card">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><p className="font-semibold">{p.label}</p><p className="text-xs text-muted-foreground">Team profile</p></div>
              <div className="flex gap-1">
                <Button size="sm" variant="outline" onClick={() => onUse(p.id)}>Use</Button>
                <Button size="sm" variant="ghost" aria-label={`Edit ${p.label}`} onClick={() => setForm({ id: p.id, label: p.label, missions: p.missions, keywords: p.keywords.join("\n") })}><Pencil className="h-4 w-4" /></Button>
                <Button size="sm" variant="ghost" className="text-destructive" aria-label={`Delete ${p.label}`} onClick={async () => { if (window.confirm(`Delete “${p.label}” for the whole team?`)) { try { await del.mutateAsync(p.id); } catch (e) { toast.error(e instanceof Error ? e.message : "Could not delete"); } } }}><Trash2 className="h-4 w-4" /></Button>
              </div>
            </div>
            <ProfileTags p={p} />
          </div>
        ))}
        {BUILT_IN_PROFILES.map((p) => (
          <div key={p.id} className="rounded-xl border border-dashed bg-card p-4">
            <div className="flex items-start justify-between gap-2"><div><p className="font-semibold">{p.label}</p><p className="text-xs text-muted-foreground">Built in</p></div><Button size="sm" variant="outline" onClick={() => onUse(p.id)}>Use</Button></div>
            <ProfileTags p={p} />
          </div>
        ))}
      </div>
    </div>
  );
}

function ProfileTags({ p }: { p: MatchProfile }) {
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {p.missions.map((m) => <span key={m} className="rounded-md bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-foreground">{m}</span>)}
      {p.keywords.map((k) => <span key={k} className="rounded-md bg-muted px-2 py-0.5 text-[11px]">“{k}”</span>)}
    </div>
  );
}
