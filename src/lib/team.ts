// Team workspace data: sign-in, shared settings, matching profiles, documents, team grants and
// application drafts. Everything goes straight from the browser to Supabase with the signed-in
// user's session; the database only lets signed-in team members read or change it.
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { DEFAULT_CAPS, DEFAULT_WEIGHTS, normalizeWeights, type Caps, type Grant, type KironTerm, type MatchProfile, type Weights } from "./grants";
import { currentStatus } from "./opportunities";

// ---- Session -------------------------------------------------------------------------------

export function useTeamSession(): { session: Session | null; ready: boolean } {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    try {
      supabase.auth.getSession().then(({ data }) => { if (alive) { setSession(data.session); setReady(true); } }).catch(() => setReady(true));
      const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
      return () => { alive = false; data.subscription.unsubscribe(); };
    } catch {
      setReady(true); // Supabase not configured
      return () => { alive = false; };
    }
  }, []);
  return { session, ready };
}

export async function signIn(email: string, password: string): Promise<string | null> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (!error) return null;
  return /invalid login/i.test(error.message) ? "Wrong email or password." : error.message;
}
export const signOut = () => supabase.auth.signOut();

const who = async () => (await supabase.auth.getUser()).data.user?.email ?? null;
const fail = (what: string, error: { message: string } | null) => { if (error) throw new Error(`${what}: ${error.message}`); };

// ---- Settings (weights, caps, Kiron's key terms) ------------------------------------------------

export interface TeamSettings {
  weights: Weights; caps: Caps; kironTerms: KironTerm[];
  /** Kiron's past and current funders. Stored inside the `caps` JSON column so no database change is needed. */
  donors: string[];
  updatedAt: string | null; updatedBy: string | null;
}
type SavedWeights = Partial<Weights> & { status?: number; eligibility?: number };
/** Status and eligibility used to be part of the fit score; rows saved with an old default get the new defaults. */
function fromSaved(w: SavedWeights | null | undefined): Weights {
  const old = (m: number, e: number, f: number, st: number) => w && w.mission === m && w.eligibility === e && w.funding === f && (w.status ?? 0) === st && !w.similarity;
  if (!w || old(50, 20, 15, 15) || old(60, 25, 15, 0)) return { ...DEFAULT_WEIGHTS };
  const { status: _s, eligibility: _e, ...rest } = w;
  return normalizeWeights(rest);
}
export const DEFAULT_SETTINGS: TeamSettings = { weights: DEFAULT_WEIGHTS, caps: DEFAULT_CAPS, kironTerms: [], donors: [], updatedAt: null, updatedBy: null };

export function useTeamSettings(enabled: boolean) {
  return useQuery({
    queryKey: ["team", "settings"], enabled, staleTime: 60_000,
    queryFn: async (): Promise<TeamSettings> => {
      const { data, error } = await supabase.from("team_settings").select("*").eq("id", 1).maybeSingle();
      fail("Could not load team settings", error);
      if (!data) return DEFAULT_SETTINGS;
      return {
        weights: fromSaved(data.weights as SavedWeights),
        caps: { noMission: (data.caps as { noMission?: boolean } | null)?.noMission ?? DEFAULT_CAPS.noMission },
        donors: Array.isArray((data.caps as { donors?: unknown } | null)?.donors) ? ((data.caps as { donors: unknown[] }).donors.filter((d) => typeof d === "string") as string[]) : [],
        kironTerms: Array.isArray(data.kiron_terms) ? (data.kiron_terms as unknown as KironTerm[]) : [],
        updatedAt: data.updated_at, updatedBy: data.updated_by,
      };
    },
  });
}

export function useSaveSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (s: Partial<Pick<TeamSettings, "weights" | "caps" | "kironTerms" | "donors">>) => {
      const row: { id: number; updated_at: string; updated_by: string | null; weights?: Weights; caps?: Caps & { donors: string[] }; kiron_terms?: KironTerm[] } = { id: 1, updated_at: new Date().toISOString(), updated_by: await who() };
      if (s.weights) row.weights = normalizeWeights(s.weights);
      if (s.caps || s.donors) {
        // Keep whichever of the two the caller didn't change.
        const { data } = await supabase.from("team_settings").select("caps").eq("id", 1).maybeSingle();
        const saved = (data?.caps ?? {}) as Partial<Caps> & { donors?: string[] };
        row.caps = { noMission: s.caps?.noMission ?? saved.noMission ?? DEFAULT_CAPS.noMission, donors: s.donors ?? saved.donors ?? [] };
      }
      if (s.kironTerms) row.kiron_terms = s.kironTerms;
      const { error } = await supabase.from("team_settings").upsert(row as never);
      fail("Could not save settings", error);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["team", "settings"] }),
  });
}

// ---- Matching profiles --------------------------------------------------------------------

export function useTeamProfiles(enabled: boolean) {
  return useQuery({
    queryKey: ["team", "profiles"], enabled, staleTime: 60_000,
    queryFn: async (): Promise<MatchProfile[]> => {
      const { data, error } = await supabase.from("team_profiles").select("*").order("label");
      fail("Could not load profiles", error);
      return (data ?? []).map((p) => ({ id: `team:${p.id}`, label: p.label, missions: p.missions, keywords: p.keywords, team: true }));
    },
  });
}

export function useSaveProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { id?: string | undefined; label: string; missions: string[]; keywords: string[] }) => {
      const keywords = [...new Set(p.keywords.map((k) => k.trim()).filter((k) => k.length >= 2))].slice(0, 40);
      const row = { label: p.label.trim().slice(0, 80), missions: p.missions, keywords, updated_at: new Date().toISOString() };
      const { error } = p.id
        ? await supabase.from("team_profiles").update(row).eq("id", p.id.replace(/^team:/, ""))
        : await supabase.from("team_profiles").insert({ ...row, created_by: await who() });
      fail("Could not save profile", error);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["team", "profiles"] }),
  });
}

export function useDeleteProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("team_profiles").delete().eq("id", id.replace(/^team:/, "")); fail("Could not delete profile", error); },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["team", "profiles"] }),
  });
}

// ---- Documents ----------------------------------------------------------------------------

export type DocumentKind = "grant_call" | "kiron_material" | "spreadsheet";
export interface TeamDocument { id: string; kind: DocumentKind; title: string; fileName: string; storagePath: string | null; text: string; createdBy: string | null; createdAt: string }

export function useTeamDocuments(enabled: boolean) {
  return useQuery({
    queryKey: ["team", "documents"], enabled, staleTime: 60_000,
    queryFn: async (): Promise<TeamDocument[]> => {
      const { data, error } = await supabase.from("team_documents").select("*").order("created_at", { ascending: false });
      fail("Could not load documents", error);
      return (data ?? []).map((d) => ({ id: d.id, kind: d.kind as DocumentKind, title: d.title, fileName: d.file_name, storagePath: d.storage_path, text: d.text, createdBy: d.created_by, createdAt: d.created_at }));
    },
  });
}

/** Stores the original file and its extracted text. Returns the new document's id. */
export async function saveDocument(file: File, kind: DocumentKind, title: string, text: string): Promise<string> {
  const id = crypto.randomUUID();
  const safe = file.name.replace(/[^\w.-]+/g, "_").slice(-100);
  const path = `${kind}/${id}/${safe}`;
  const up = await supabase.storage.from("team-documents").upload(path, file, file.type ? { contentType: file.type, upsert: false } : { upsert: false });
  // The text is what the tool uses; if storing the original fails (e.g. storage not set up), keep the text anyway.
  const { error } = await supabase.from("team_documents").insert({ id, kind, title: title.slice(0, 200), file_name: file.name.slice(0, 200), storage_path: up.error ? null : path, text: text.slice(0, 400_000), created_by: await who() });
  fail("Could not save document", error);
  return id;
}

export async function deleteDocument(doc: TeamDocument) {
  if (doc.storagePath) await supabase.storage.from("team-documents").remove([doc.storagePath]);
  const { error } = await supabase.from("team_documents").delete().eq("id", doc.id);
  fail("Could not delete document", error);
}

export async function documentDownloadUrl(doc: TeamDocument): Promise<string | null> {
  if (!doc.storagePath) return null;
  const { data } = await supabase.storage.from("team-documents").createSignedUrl(doc.storagePath, 300);
  return data?.signedUrl ?? null;
}

// ---- Team grants --------------------------------------------------------------------------

type TeamGrantRow = { id: string; name: string; funder: string; programme: string | null; region: string; missions: string[]; type: string; amount: number; amount_known: boolean; currency: string; status: string; opens_on: string | null; deadline: string | null; url: string; eligibility: string; description: string; document_id: string | null; updated_at: string };

export const teamGrantFromRow = (r: TeamGrantRow): Grant => currentStatus({
  id: r.id, name: r.name, funder: r.funder, programme: r.programme ?? undefined, region: r.region, missions: r.missions, type: r.type,
  amount: Number(r.amount), amountKnown: r.amount_known, currency: r.currency === "USD" ? "USD" : "EUR", status: r.status,
  deadline: r.deadline ?? "Not announced", opensOn: r.opens_on ?? undefined, url: r.url, eligibility: r.eligibility,
  description: r.description || undefined, source: "team", fetchedAt: r.updated_at,
});

export const teamGrantRow = (g: Grant, documentId: string | null, by: string | null) => ({
  id: g.id.startsWith("team-") ? g.id : `team-${crypto.randomUUID()}`, name: g.name.slice(0, 200), funder: g.funder.slice(0, 120), programme: g.programme ?? null,
  region: g.region, missions: g.missions, type: g.type, amount: g.amountKnown === false ? 0 : g.amount, amount_known: g.amountKnown !== false && g.amount > 0,
  currency: g.currency ?? "EUR", status: g.status, opens_on: g.opensOn ?? null, deadline: /^\d{4}-\d{2}-\d{2}$/.test(g.deadline) ? g.deadline : null,
  url: g.url, eligibility: g.eligibility, description: g.description ?? "", document_id: documentId, created_by: by, updated_at: new Date().toISOString(),
});

export function useTeamGrants(enabled: boolean) {
  return useQuery({
    queryKey: ["team", "grants"], enabled, staleTime: 60_000,
    queryFn: async (): Promise<Grant[]> => {
      const out: Grant[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from("team_grants").select("*").order("created_at", { ascending: false }).range(from, from + 999);
        fail("Could not load team grants", error);
        out.push(...(data ?? []).map((r) => teamGrantFromRow(r as TeamGrantRow)));
        if (!data || data.length < 1000) break;
      }
      return out;
    },
  });
}

export async function saveTeamGrants(grants: Grant[], documentId: string | null): Promise<number> {
  const by = await who();
  const rows = grants.map((g) => teamGrantRow(g, documentId, by));
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await supabase.from("team_grants").upsert(rows.slice(i, i + 500));
    fail("Could not save grants", error);
  }
  return rows.length;
}

export async function deleteTeamGrant(id: string) {
  const { error } = await supabase.from("team_grants").delete().eq("id", id);
  fail("Could not delete grant", error);
}

// ---- Application drafts -------------------------------------------------------------------

export interface ApplicationDraft { id?: string | undefined; grantId: string; grantName: string; grant?: Grant | undefined; docType: string; instructions: string; draft: string; context: string; language: string; tone: string; result: string; status: "Drafting" | "Ready" | "Submitted"; updatedAt?: string | undefined; createdBy?: string | null | undefined }

export function useApplications(enabled: boolean) {
  return useQuery({
    queryKey: ["team", "applications"], enabled, staleTime: 30_000,
    queryFn: async (): Promise<ApplicationDraft[]> => {
      const { data, error } = await supabase.from("team_applications").select("*").order("updated_at", { ascending: false });
      fail("Could not load drafts", error);
      return (data ?? []).map((a) => ({ id: a.id, grantId: a.grant_id, grantName: a.grant_name, grant: a.grant_snapshot && typeof a.grant_snapshot === "object" && "name" in a.grant_snapshot ? (a.grant_snapshot as unknown as Grant) : undefined, docType: a.doc_type, instructions: a.instructions, draft: a.draft, context: a.context, language: a.language, tone: a.tone, result: a.result, status: a.status as ApplicationDraft["status"], updatedAt: a.updated_at, createdBy: a.created_by }));
    },
  });
}

export function useSaveApplication() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: ApplicationDraft): Promise<string> => {
      const row = { grant_id: a.grantId, grant_name: a.grantName.slice(0, 200), grant_snapshot: (a.grant ?? {}) as never, doc_type: a.docType, instructions: a.instructions, draft: a.draft, context: a.context, language: a.language, tone: a.tone, result: a.result, status: a.status, updated_at: new Date().toISOString() };
      if (a.id) {
        const { error } = await supabase.from("team_applications").update(row).eq("id", a.id);
        fail("Could not save draft", error);
        return a.id;
      }
      const { data, error } = await supabase.from("team_applications").insert({ ...row, created_by: await who() }).select("id").single();
      fail("Could not save draft", error);
      return data!.id;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["team", "applications"] }),
  });
}

export function useDeleteApplication() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("team_applications").delete().eq("id", id); fail("Could not delete draft", error); },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["team", "applications"] }),
  });
}
