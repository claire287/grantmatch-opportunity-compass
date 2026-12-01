import { useEffect, useMemo, useRef, useState } from "react";
import { Trash2, Compass, Star, KanbanSquare, ArrowLeftRight, Search, SlidersHorizontal, Upload, Plus, Menu, Sparkles, ChevronDown, FlaskConical, X, RefreshCw, Bell, Globe, PenLine, FolderUp, Users, Settings2, LogIn, LogOut, Lock } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { BUILT_IN_PROFILES, MISSIONS, REGIONS, STAGES, STATUSES, TYPES, fundingAmount, grantsFromCSV, scoreGrant, type Caps, type Grant, type MatchProfile, type ScoreBreakdown, type ScoringOptions, type Weights } from "@/lib/grants";
import { DEFAULT_SETTINGS, deleteTeamGrant, signOut, useApplications, useDeleteApplication, useTeamDocuments, useTeamGrants, useTeamProfiles, useTeamSession, useTeamSettings, type ApplicationDraft } from "@/lib/team";
import { useQueryClient } from "@tanstack/react-query";
import { fundingSourcesQuery, officialByIdsQuery, officialSearchQuery, recentlyOpenedQuery } from "@/lib/live-grants-query";
import { newness, NEW_DAYS } from "@/lib/newness";
import { diversify } from "@/lib/diversify";
import { callKey, groupRounds } from "@/lib/rounds";
import { hasOpened } from "@/lib/live-grants";
import { sourceOf } from "@/lib/opportunities";
import { assessEligibility, needsConsortium, type EligibilityLevel } from "@/lib/eligibility";
import type { FundingSearchInput } from "@/lib/live-grants.functions";
import { cn } from "@/lib/utils";
import { useGrantStore } from "./use-grant-store";
import { AddGrantDialog, GrantCard, GrantDetail, ScoreRing, SourceBadge, niceDate, selectCls } from "./parts";
import { TeamSignIn } from "./TeamSignIn";
import { SettingsView } from "./SettingsView";
import { ProfilesView } from "./ProfilesView";
import { DocumentsView } from "./DocumentsView";
import { ApplicationHelper, ApplicationsView } from "./ApplicationHelper";

type View = "discover" | "saved" | "pipeline" | "compare" | "reminders" | "applications" | "documents" | "profiles" | "settings";
const NAV: { id: View; label: string; icon: typeof Compass }[] = [
  { id: "discover", label: "Discover grants", icon: Compass },
  { id: "saved", label: "Saved opportunities", icon: Star },
  { id: "pipeline", label: "Application pipeline", icon: KanbanSquare },
  { id: "compare", label: "Compare grants", icon: ArrowLeftRight },
  { id: "reminders", label: "New & opening", icon: Bell },
];
/** Team pages: need a team sign-in. */
const TEAM_NAV: { id: View; label: string; icon: typeof Compass }[] = [
  { id: "applications", label: "Application drafts", icon: PenLine },
  { id: "documents", label: "Documents & uploads", icon: FolderUp },
  { id: "profiles", label: "Matching profiles", icon: Users },
  { id: "settings", label: "Score settings", icon: Settings2 },
];
const TEAM_VIEWS: View[] = TEAM_NAV.map((n) => n.id);
const TITLES: Record<View, [string, string]> = {
  applications: ["Application drafts", "Letters, concept notes and answers your team is preparing."],
  documents: ["Documents & uploads", "Add funding calls, spreadsheets of grants and Kiron’s own materials."],
  profiles: ["Matching profiles", "Decide which grants count as a match for each programme."],
  settings: ["Score settings", "Choose how much each part of the fit score counts."],
  discover: ["Discover funding opportunities", "Find, prioritize, save, and track promising grants."],
  saved: ["Saved opportunities", "Grants you starred for a closer look."],
  pipeline: ["Application pipeline", "Track every grant from interest to award."],
  compare: ["Compare grants", "Side-by-side view of the grants you selected."],
  reminders: ["New & opening", "Calls that opened in the last two weeks, plus the grants you’re watching. Apply early: many funders review on a rolling basis."],
};
// Eligibility: "possible" hides grants Kiron likely can't apply for (the default), "eligible" shows only those it can.
const DEFAULT_FILTERS = { profile: "all", regions: [] as string[], missions: [] as string[], type: "All", minimum: 0, status: "All", source: "All", eligibility: "possible", noConsortium: false, diverse: true };
/** Quick funder-type chips above the results. */
const FUNDER_CHIPS: [string, string][] = [["All", "All funders"], ["Foundation", "Foundations"], ["Multilateral", "EU & multilateral"], ["Government", "Government"]];
const ELIGIBILITY_FILTER: Record<string, EligibilityLevel[] | undefined> = { possible: ["eligible", "check"], eligible: ["eligible"], all: undefined };
type Filters = typeof DEFAULT_FILTERS;
const LIVE_SOURCE_IDS = ["grants.gov", "eu-portal", "de-bund", "foundations", "fundsforngos", "ai-search"];
const OFFICIAL_SOURCES = ["All", "official", ...LIVE_SOURCE_IDS];

/** What the dashboard asks the live database for. Closed calls are hidden unless "Closed" is chosen. */
export function liveSearchInput(f: Filters, q: string, profile: MatchProfile = BUILT_IN_PROFILES[0]!): FundingSearchInput {
  return {
    q: q.trim() || undefined,
    regions: f.regions.length ? f.regions : undefined,
    missions: f.missions.length ? f.missions : undefined,
    types: f.type !== "All" ? [f.type] : undefined,
    statuses: f.status !== "All" ? [f.status] : ["Open", "Upcoming"],
    sources: LIVE_SOURCE_IDS.includes(f.source) ? [f.source as "grants.gov"] : undefined,
    eligibility: ELIGIBILITY_FILTER[f.eligibility],
    minEur: f.minimum || undefined,
    preferMissions: profile.missions,
  };
}
export const INITIAL_SEARCH = liveSearchInput(DEFAULT_FILTERS, "");

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

export function Dashboard() {
  const store = useGrantStore();
  const qc = useQueryClient();
  // Team workspace (signed-in Kiron team members only).
  const { session } = useTeamSession();
  const signedIn = !!session;
  const [signInOpen, setSignInOpen] = useState(false);
  const settingsQ = useTeamSettings(signedIn);
  const profilesQ = useTeamProfiles(signedIn);
  const documentsQ = useTeamDocuments(signedIn);
  const teamGrantsQ = useTeamGrants(signedIn);
  const applicationsQ = useApplications(signedIn);
  const deleteDraft = useDeleteApplication();
  const settings = (signedIn && settingsQ.data) || DEFAULT_SETTINGS;
  const [preview, setPreview] = useState<{ weights: Weights; caps: Caps; donors: string[] } | null>(null);
  const [writing, setWriting] = useState<{ grant: Grant; draft?: ApplicationDraft | undefined } | null>(null);
  const teamGrants = useMemo(() => (signedIn ? teamGrantsQ.data ?? [] : []), [signedIn, teamGrantsQ.data]);
  const materials = useMemo(() => (documentsQ.data ?? []).filter((d) => d.kind === "kiron_material"), [documentsQ.data]);
  const allProfiles = useMemo(() => [...(signedIn ? profilesQ.data ?? [] : []), ...BUILT_IN_PROFILES], [signedIn, profilesQ.data]);
  const [showDemo, setShowDemo] = useState(false);
  const [view, setView] = useState<View>("discover");
  // Each page keeps its own search text (typing on Compare doesn't change Discover).
  const [queries, setQueries] = useState<Partial<Record<View, string>>>({});
  const q = queries[view] ?? "";
  const setQ = (text: string) => setQueries((p) => ({ ...p, [view]: text }));
  const [sort, setSort] = useState("score");
  const [f, setF] = useState(DEFAULT_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [navOpen, setNavOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const profile = allProfiles.find((p) => p.id === f.profile) ?? BUILT_IN_PROFILES[0]!;
  const scoring: ScoringOptions = useMemo(() => ({
    weights: view === "settings" && preview ? preview.weights : settings.weights,
    caps: view === "settings" && preview ? preview.caps : settings.caps,
    kironTerms: settings.kironTerms,
    donors: view === "settings" && preview ? preview.donors : settings.donors,
  }), [view, preview, settings]);
  const score = (g: Grant) => scoreGrant(g, profile, scoring);
  // Leaving the team pages when signed out.
  useEffect(() => { if (!signedIn && TEAM_VIEWS.includes(view)) setView("discover"); }, [signedIn, view]);

  // Live official funding: searched server-side across every connected source.
  const debouncedQ = useDebounced(q, 300);
  // The live search always uses Discover's own search text, so its results (and the sidebar count) stay put on other pages.
  const debouncedDiscoverQ = useDebounced(queries.discover ?? "", 300);
  const officialWanted = view === "discover" && OFFICIAL_SOURCES.includes(f.source);
  const searchInput = useMemo(() => liveSearchInput(f, debouncedDiscoverQ, profile), [f, debouncedDiscoverQ, profile]);
  const live = useQuery({ ...officialSearchQuery(searchInput), enabled: officialWanted });
  const sources = useQuery(fundingSourcesQuery);
  // Compare page: the search box finds any grant to add to the comparison.
  const compareSearch = useQuery({ ...officialSearchQuery({ ...liveSearchInput(DEFAULT_FILTERS, debouncedQ, profile), limit: 40 }), enabled: view === "compare" && debouncedQ.trim().length >= 2 });
  useEffect(() => store.setLive(compareSearch.data?.grants ?? []), [compareSearch.data, store.setLive]);
  const compareMatches = useMemo(() => {
    if (view !== "compare" || debouncedQ.trim().length < 2) return [];
    const ql = debouncedQ.trim().toLowerCase();
    const local = [...store.grants, ...teamGrants].filter((g) => (showDemo || g.source !== "demo") && `${g.name} ${g.funder} ${g.programme ?? ""}`.toLowerCase().includes(ql));
    const merged = new Map<string, Grant>();
    for (const g of [...local, ...(compareSearch.data?.grants ?? [])]) if (!merged.has(g.id)) merged.set(g.id, g);
    return [...merged.values()].map((g) => ({ g, s: scoreGrant(g, profile, scoring).total })).sort((a, b) => b.s - a.s).slice(0, 12);
  }, [view, debouncedQ, store.grants, teamGrants, compareSearch.data, profile, scoring, showDemo]);

  // Calls that opened (or were first listed) in the last two weeks.
  const recentQ = useQuery(recentlyOpenedQuery);
  const justOpened = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const seenNames = new Set<string>();
    return (recentQ.data?.grants ?? [])
      // The same call is sometimes listed twice under different ids.
      .filter((g) => { const k = callKey(g); if (seenNames.has(k)) return false; seenNames.add(k); return true; })
      .filter((g) => !forMinorsOrHidden(g) && (!f.noConsortium || !needsConsortium(g)))
      .map((g) => ({ g, s: scoreGrant(g, profile, scoring).total, n: newness(g, today) }))
      // Only calls that match the profile (no-match calls are capped at 25).
      .filter((x) => x.n && x.s > 25)
      .sort((a, b) => b.s - a.s || a.n!.days - b.n!.days);
  }, [recentQ.data, profile, scoring, f.noConsortium]);
  // Loading states only after the page has loaded in the browser, so server and browser render the same first view.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const checking = mounted && (live.isFetching || sources.isFetching);
  const searching = mounted && live.isFetching && officialWanted;
  const liveGrants = useMemo(() => (officialWanted ? live.data?.grants ?? [] : []), [officialWanted, live.data]);
  const liveIds = useMemo(() => new Set(liveGrants.map((g) => g.id)), [liveGrants]);
  useEffect(() => store.setLive(liveGrants), [liveGrants, store.setLive]);
  useEffect(() => store.setLive(recentQ.data?.grants ?? []), [recentQ.data, store.setLive]);

  // Keep saved / watched official grants current, so opening alerts reflect the latest refresh.
  const pinnedIds = useMemo(() => store.grants.filter((g) => g.source === "official").map((g) => g.id), [store.grants]);
  const pinnedFresh = useQuery(officialByIdsQuery(pinnedIds));
  useEffect(() => { if (pinnedFresh.data) store.refreshOfficial(pinnedFresh.data); }, [pinnedFresh.data, store.refreshOfficial]);

  const pool = useMemo(() => {
    if (view !== "discover") return [...store.grants, ...teamGrants.filter((g) => !store.grants.some((x) => x.id === g.id))];
    const merged = new Map(store.grants.map((g) => [g.id, g]));
    for (const g of teamGrants) merged.set(g.id, g);
    for (const g of liveGrants) merged.set(g.id, g);
    return [...merged.values()];
  }, [view, store.grants, liveGrants, teamGrants]);

  const ranked = useMemo(() => {
    const ql = q.toLowerCase();
    const sourceMatch = (g: Grant) => f.source === "All" || (f.source === "team" ? g.source === "team" : OFFICIAL_SOURCES.includes(f.source)
      ? g.source === "official" && (f.source === "official" || sourceOf(g) === f.source)
      : g.source === f.source);
    const ranked = pool
      .filter((g) =>
        (showDemo || g.source !== "demo") &&
        (view !== "reminders" || !!store.watches[g.id]) &&
        (view !== "saved" || store.saved.includes(g.id)) &&
        (view !== "compare" || store.compared.includes(g.id)) &&
        (view !== "pipeline" || store.pipeline[g.id]) &&
        (!f.regions.length || f.regions.includes(g.region)) &&
        (!f.missions.length || g.missions.some((m) => f.missions.includes(m))) &&
        (f.type === "All" || g.type === f.type) &&
        (f.status === "All" ? view !== "discover" || g.source !== "official" || g.status !== "Closed" : g.status === f.status) &&
        sourceMatch(g) &&
        // Only applied to live results; your own grants and saves are never hidden by it.
        ((g.source !== "official" && g.source !== "team") || view !== "discover" || !ELIGIBILITY_FILTER[f.eligibility] || ELIGIBILITY_FILTER[f.eligibility]!.includes(assessEligibility(g).level)) &&
        // Team grants show in Discover; elsewhere only when saved, compared, watched or in the pipeline.
        (g.source !== "team" || view === "discover" || store.saved.includes(g.id) || store.compared.includes(g.id) || !!store.pipeline[g.id] || !!store.watches[g.id]) &&
        (!f.minimum || (g.currency !== "USD" && g.amountKnown !== false && g.amount >= f.minimum)) &&
        (!f.noConsortium || !needsConsortium(g)) &&
        // Live results were already text-matched on the server (including their summaries).
        (view === "compare" || liveIds.has(g.id) || [g.name, g.funder, g.region, g.programme ?? "", ...g.missions].join(" ").toLowerCase().includes(ql)))
      .map((g) => ({ g, s: score(g).total }))
      .sort((a, b) => sort === "score" ? b.s - a.s : sort === "amount" ? b.g.amount - a.g.amount : sort === "deadline" ? deadlineKey(a.g).localeCompare(deadlineKey(b.g)) : sort === "newest" ? newKey(b.g).localeCompare(newKey(a.g)) || b.s - a.s : a.g.name.localeCompare(b.g.name));
    return (sort === "score" && f.diverse && view === "discover" ? diversify(ranked) : ranked).map((x) => x.g);
  }, [pool, liveIds, store.saved, store.compared, store.pipeline, store.watches, view, f, q, sort, showDemo, profile, scoring]);
  // Rounds of the same call (and repeated listings) show as one card; Compare keeps every grant chosen.
  const { results, otherRounds } = useMemo(() => {
    if (view === "compare") return { results: ranked, otherRounds: new Map<string, Grant[]>() };
    const { shown, others } = groupRounds(ranked);
    return { results: shown, otherRounds: others };
  }, [ranked, view]);

  // Settings page: how the current (unsaved) weights would rank the latest search results.
  const previewTop = useMemo(() => {
    if (view !== "settings") return [];
    const merged = new Map<string, Grant>();
    for (const g of [...(live.data?.grants ?? []), ...teamGrants]) if (g.status !== "Closed" && assessEligibility(g).level !== "ineligible") merged.set(g.id, g);
    return [...merged.values()].map((g) => ({ g, s: score(g) })).sort((a, b) => b.s.total - a.s.total).slice(0, 8);
  }, [view, live.data, teamGrants, profile, scoring]);

  const activeFilters = f.regions.length + f.missions.length + (f.type !== "All" ? 1 : 0) + (f.status !== "All" ? 1 : 0) + (f.minimum ? 1 : 0) + (f.source !== "All" ? 1 : 0) + (f.eligibility !== DEFAULT_FILTERS.eligibility ? 1 : 0) + (f.noConsortium ? 1 : 0);
  const detail = pool.find((g) => g.id === detailId) ?? store.grants.find((g) => g.id === detailId) ?? teamGrants.find((g) => g.id === detailId) ?? (recentQ.data?.grants ?? []).find((g) => g.id === detailId) ?? null;
  // Shown in the sidebar on every page: the latest Discover search total.
  const liveTotal = OFFICIAL_SOURCES.includes(f.source) ? live.data?.total ?? 0 : 0;
  const localVisible = store.grants.filter((g) => g.source !== "official" && (showDemo || g.source !== "demo")).length;
  const counts: Record<View, number | string> = { discover: localVisible + liveTotal + teamGrants.length, saved: store.saved.length, pipeline: Object.keys(store.pipeline).length, compare: store.compared.length, reminders: justOpened.length + Object.keys(store.watches).length, applications: applicationsQ.data?.length ?? 0, documents: documentsQ.data?.length ?? 0, profiles: (profilesQ.data?.length ?? 0) + BUILT_IN_PROFILES.length, settings: "" };
  const opened = store.grants.filter((g) => store.watches[g.id] && hasOpened(g, store.watches[g.id]));
  const demoCount = store.grants.filter((g) => g.source === "demo").length;
  const verifiedCount = store.grants.filter((g) => g.source === "verified").length;

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const { grants, error } = grantsFromCSV(await file.text());
    if (error) return toast.error(error);
    store.addGrants(grants);
    toast.success(`Imported ${grants.length} opportunities`, { description: "Marked unverified — check each against its official source." });
  }

  const toggleIn = (key: "regions" | "missions", v: string) =>
    setF((p) => ({ ...p, [key]: p[key].includes(v) ? p[key].filter((x) => x !== v) : [...p[key], v] }));

  const nav = (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="px-5 py-6">
        <div className="flex items-center gap-2 font-display text-lg font-bold text-sidebar-accent-foreground">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground"><Sparkles className="h-4 w-4" /></span>
          GrantMatch AI
        </div>
        <p className="mt-1 text-xs opacity-70">Kiron fundraising workspace</p>
      </div>
      <nav className="space-y-1 px-3">
        {NAV.map((n) => (
          <button key={n.id} onClick={() => { setView(n.id); setNavOpen(false); }}
            className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition", view === n.id ? "bg-sidebar-primary text-sidebar-primary-foreground" : "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground")}>
            <n.icon className="h-4 w-4" /> <span className="flex-1 text-left">{n.label}</span>
            <span className="rounded-full bg-sidebar-accent px-2 text-xs text-sidebar-accent-foreground">{counts[n.id]}</span>
          </button>
        ))}
      </nav>
      <p className="mt-5 px-5 text-[11px] font-semibold uppercase tracking-wider opacity-60">Team workspace</p>
      <nav className="mt-1 space-y-1 px-3">
        {TEAM_NAV.map((n) => (
          <button key={n.id} onClick={() => { if (!signedIn) { setSignInOpen(true); return; } setView(n.id); setNavOpen(false); }}
            className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition", view === n.id ? "bg-sidebar-primary text-sidebar-primary-foreground" : "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground", !signedIn && "opacity-70")}>
            <n.icon className="h-4 w-4" /> <span className="flex-1 text-left">{n.label}</span>
            {signedIn ? (counts[n.id] !== "" && <span className="rounded-full bg-sidebar-accent px-2 text-xs text-sidebar-accent-foreground">{counts[n.id]}</span>) : <Lock className="h-3.5 w-3.5" />}
          </button>
        ))}
      </nav>
      <div className="mt-5 px-5">
        <label className="text-xs font-semibold uppercase tracking-wider opacity-70">Matching profile</label>
        <select value={profile.id} onChange={(e) => setF({ ...f, profile: e.target.value })} className="mt-2 h-9 w-full rounded-md border border-sidebar-border bg-sidebar-accent px-2 text-sm text-sidebar-accent-foreground">
          {allProfiles.some((p) => p.team) && <optgroup label="Team profiles">{allProfiles.filter((p) => p.team).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</optgroup>}
          <optgroup label="Built in">{BUILT_IN_PROFILES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</optgroup>
        </select>
        <p className="mt-2 text-xs opacity-60">Matches: {[...profile.missions, ...profile.keywords.map((k) => `“${k}”`)].join(", ")}.</p>
      </div>
      <div className="mt-auto m-4 space-y-3 rounded-lg border border-sidebar-border p-3 text-xs">
        {signedIn ? (
          <div className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate opacity-80">Signed in as {session?.user.email}</span><button className="inline-flex items-center gap-1 font-semibold hover:underline" onClick={async () => { await signOut(); qc.removeQueries({ queryKey: ["team"] }); }}><LogOut className="h-3.5 w-3.5" /> Sign out</button></div>
        ) : (
          <button className="inline-flex items-center gap-1.5 font-semibold hover:underline" onClick={() => setSignInOpen(true)}><LogIn className="h-3.5 w-3.5" /> Kiron team sign-in</button>
        )}
        <p className="opacity-70">Live funding from the EU portal, German federal announcements, Grants.gov, fundsforNGOs and a foundations directory, refreshed every 4 hours. Saves and watches stay in this browser{signedIn ? "; team settings, uploads and drafts are shared." : "."}</p>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen w-full bg-background">
      <aside className="sticky top-0 hidden h-screen w-72 shrink-0 lg:block">{nav}</aside>
      <Sheet open={navOpen} onOpenChange={setNavOpen}>
        <SheetContent side="left" className="w-72 border-0 p-0"><SheetTitle className="sr-only">Navigation</SheetTitle>{nav}</SheetContent>
      </Sheet>

      <main className="min-w-0 flex-1">
        <header className="bg-hero px-4 pb-20 pt-6 text-primary-foreground sm:px-8">
          <div className="mx-auto max-w-6xl">
            <div className="flex items-center gap-3">
              <Button variant="ghost" size="icon" className="text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground lg:hidden" onClick={() => setNavOpen(true)} aria-label="Open menu"><Menu /></Button>
              <span className="text-xs font-semibold uppercase tracking-[0.2em] opacity-80">Kiron Education · Fundraising</span>
            </div>
            <h1 className="mt-4 font-display text-2xl font-bold sm:text-4xl">{TITLES[view][0]}</h1>
            <p className="mt-1 text-sm opacity-80">{TITLES[view][1]}</p>
            {!TEAM_VIEWS.includes(view) && <div className="relative mt-6">
              <Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={view === "compare" ? "Search all grants to add one to the comparison…" : "Search funders, grants, missions, regions…"} className="h-14 rounded-xl border-0 bg-card pl-12 text-base text-foreground shadow-card" />
            </div>}
          </div>
        </header>

        <div className="mx-auto -mt-12 max-w-6xl space-y-6 px-4 pb-12 sm:px-8">
          {TEAM_VIEWS.includes(view) ? (
            <div className="space-y-6 pt-14">
              {view === "settings" && !settingsQ.data && <p className="rounded-xl border bg-card p-5 text-sm text-muted-foreground shadow-card">{settingsQ.error ? "Could not load the team settings." : "Loading team settings…"}</p>}
              {view === "settings" && settingsQ.data && (
                <>
                  <SettingsView settings={settings} profileLabel={profile.label} draft={preview} onPreview={(w, c, d) => setPreview((p) => (p && JSON.stringify(p) === JSON.stringify({ weights: w, caps: c, donors: d }) ? p : { weights: w, caps: c, donors: d }))} />
                  <section className="rounded-xl border bg-card p-5 shadow-card">
                    <h2 className="font-display text-lg font-semibold">Preview: top matches with these settings</h2>
                    <p className="text-sm text-muted-foreground">For profile “{profile.label}”, from your latest search{teamGrants.length ? " and team grants" : ""}. Grants not for Kiron are left out.</p>
                    {previewTop.length ? <ol className="mt-3 space-y-2">{previewTop.map(({ g, s }) => (
                      <li key={g.id} className="flex items-center gap-3 text-sm"><ScoreRing value={s.total} size={40} /><button className="min-w-0 flex-1 truncate text-left hover:text-primary" onClick={() => setDetailId(g.id)}>{g.name}</button><span className="hidden text-xs text-muted-foreground sm:inline">{s.parts.map((p) => `${p.points}/${p.max}`).join(" · ")}</span></li>
                    ))}</ol> : <p className="mt-3 text-sm text-muted-foreground">Open “Discover grants” once to load results for the preview.</p>}
                  </section>
                </>
              )}
              {view === "profiles" && <ProfilesView teamProfiles={profilesQ.data ?? []} onUse={(id) => { setF({ ...f, profile: id }); setView("discover"); }} />}
              {view === "documents" && <DocumentsView documents={documentsQ.data ?? []} onOpenGrant={(id) => { setView("discover"); setDetailId(id); }} />}
              {view === "applications" && <ApplicationsView drafts={applicationsQ.data ?? []} onOpen={(d) => setWriting({ grant: pool.find((g) => g.id === d.grantId) ?? d.grant ?? { id: d.grantId, name: d.grantName, funder: "", region: "Global", missions: [], type: "Foundation", amount: 0, amountKnown: false, status: "Open", deadline: "Not announced", url: "", eligibility: "", source: "user" }, draft: d })} onDelete={(d) => d.id && deleteDraft.mutate(d.id)} />}
              {(settingsQ.error || profilesQ.error || documentsQ.error || applicationsQ.error) && <p role="alert" className="text-sm text-destructive">{String((settingsQ.error ?? profilesQ.error ?? documentsQ.error ?? applicationsQ.error) as Error)}. If this is the first time, the database setup may not have been run yet (see README).</p>}
            </div>
          ) : (<>
          <div className={cn("grid grid-cols-2 gap-3 md:grid-cols-4", view === "compare" && "hidden")}>
            {[["Total grants", counts.discover], ["Current results", results.length], ["Saved", store.saved.length], ["In pipeline", counts.pipeline]].map(([l, v]) => (
              <div key={l} className="rounded-xl border bg-card p-4 shadow-card"><p className="text-xs text-muted-foreground">{l}</p><p className="font-display text-2xl font-bold">{v}</p></div>
            ))}
          </div>

          <section className={cn("space-y-3 border-b pb-4", view === "compare" && "hidden")}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold"><Globe className="h-4 w-4 text-verified" />Live official funding</h2>
                <p className="mt-1 text-xs text-muted-foreground">Official databases are re-checked every 4 hours. Search covers every listing, including summaries.</p>
              </div>
              <Button variant="outline" size="sm" disabled={checking} onClick={() => { live.refetch(); sources.refetch(); }}><RefreshCw className={cn("h-4 w-4", checking && "animate-spin")} />{checking ? "Checking…" : "Check for updates"}</Button>
            </div>
            <ul className="grid gap-2 sm:grid-cols-2">
              {(sources.data?.sources ?? []).map((src) => (
                <li key={src.source} className="rounded-lg border bg-card p-3 text-xs">
                  <p className="font-semibold text-foreground">{src.label}</p>
                  <p className="mt-0.5 text-muted-foreground">{src.refreshedAt ? `${src.count.toLocaleString()} listings · updated ${new Date(src.refreshedAt).toLocaleString()}` : "Waiting for first refresh"}</p>
                  {src.error && <p role="alert" className="mt-1 text-destructive">{src.error}</p>}
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">The foundations directory lists foundations that take applications year-round or in regular rounds (checked by hand; confirm on their pages). Results marked “via fundsforNGOs” come from a free listing of NGO calls by foundations and agencies; open the listing to find the funder’s own page and confirm details there. German federal announcements are in German. Each live grant is checked for whether a Germany-based nonprofit can apply; calls limited to other countries (e.g. UK- or U.S.-only), to public authorities, to individuals, or to children and schools (Kiron works with adults) are hidden by default (change this under Filters → Eligibility). Eligibility and open/closed status are not part of the fit score. Mission tags are inferred from official text, and eligibility must always be checked on the official page. USD amounts are not converted to EUR.</p>
            {(sources.data?.error || live.data?.error) && <p role="alert" className="text-sm text-destructive">{live.data?.error ?? sources.data?.error}</p>}
            {opened.length > 0 && <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border border-verified/40 bg-verified-soft p-3 text-verified-foreground"><Bell className="h-4 w-4" /><span className="text-sm font-semibold">{opened.length} watched opportunit{opened.length === 1 ? "y is" : "ies are"} now open</span><Button size="sm" variant="outline" onClick={() => { setView("reminders"); setQueries((p) => ({ ...p, reminders: "" })); setF({ ...DEFAULT_FILTERS, profile: f.profile }); }}>View reminders</Button></div>}
            {demoCount > 0 && <label className="flex items-center gap-2 text-xs text-muted-foreground"><Checkbox checked={showDemo} onCheckedChange={(v) => setShowDemo(v === true)} />Include fictional demos ({demoCount})</label>}
          </section>

          {showDemo && demoCount > 0 && (
            <div className="flex items-start gap-3 rounded-xl border border-demo/40 bg-demo-soft p-4 text-sm text-demo-foreground">
              <FlaskConical className="mt-0.5 h-5 w-5 shrink-0" />
              <p><b>Fictional demos included:</b> {demoCount} built-in grants and their funders are fictional and shown with a dashed border. {verifiedCount} grant{verifiedCount === 1 ? "" : "s"} marked verified by you. Official-source grants are labeled separately.</p>
            </div>
          )}

          <Collapsible open={filtersOpen} onOpenChange={setFiltersOpen} className={cn("rounded-xl border bg-card shadow-card", view === "compare" && "hidden")}>
            <div className="flex flex-wrap items-center gap-2 p-3">
              <CollapsibleTrigger asChild>
                <Button variant="ghost" size="sm"><SlidersHorizontal className="h-4 w-4" /> Filters {activeFilters > 0 && <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{activeFilters}</span>}<ChevronDown className={cn("h-4 w-4 transition", filtersOpen && "rotate-180")} /></Button>
              </CollapsibleTrigger>
              {activeFilters > 0 && <Button variant="ghost" size="sm" onClick={() => setF({ ...DEFAULT_FILTERS, profile: f.profile })}><X className="h-4 w-4" /> Reset</Button>}
              <div className="ml-auto flex flex-wrap gap-2">
                <select value={sort} onChange={(e) => setSort(e.target.value)} className={selectCls} aria-label="Sort">
                  <option value="score">Best match</option><option value="newest">Newest first</option><option value="deadline">Deadline soonest</option><option value="amount">Largest amount</option><option value="name">Name A–Z</option>
                </select>
                <Button variant="outline" size="sm" className="h-9" onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" /> Import CSV</Button>
                <input ref={fileRef} type="file" accept=".csv" hidden onChange={onFile} />
                <Button size="sm" className="h-9" onClick={() => setAddOpen(true)}><Plus className="h-4 w-4" /> Add grant</Button>
              </div>
            </div>
            <CollapsibleContent>
              <div className="grid gap-5 border-t p-4 md:grid-cols-2 xl:grid-cols-4">
                <FilterGroup label="Regions">
                  {REGIONS.map((r) => <Check key={r} label={r} checked={f.regions.includes(r)} onChange={() => toggleIn("regions", r)} />)}
                </FilterGroup>
                <FilterGroup label="Missions">
                  {MISSIONS.map((m) => <Check key={m} label={m} checked={f.missions.includes(m)} onChange={() => toggleIn("missions", m)} />)}
                </FilterGroup>
                <div className="space-y-3">
                  <Sel label="Funding type" value={f.type} onChange={(v) => setF({ ...f, type: v })} options={["All", ...TYPES]} />
                  <Sel label="Status" value={f.status} onChange={(v) => setF({ ...f, status: v })} options={["All", ...STATUSES]} />
                </div>
                <div className="space-y-3">
                  <div className="grid gap-1"><span className="text-xs font-semibold text-muted-foreground">Minimum amount</span>
                    <select className={selectCls} value={f.minimum} onChange={(e) => setF({ ...f, minimum: Number(e.target.value) })}>
                      <option value={0}>Any</option><option value={10000}>€10,000+</option><option value={50000}>€50,000+</option><option value={100000}>€100,000+</option>
                    </select>
                  </div>
                  <div className="grid gap-1"><span className="text-xs font-semibold text-muted-foreground">Eligibility for Kiron</span>
                    <select className={selectCls} value={f.eligibility} onChange={(e) => setF({ ...f, eligibility: e.target.value })}>
                      <option value="possible">Hide grants not for Kiron</option><option value="eligible">Only “Kiron can apply”</option><option value="all">Show all (including not for Kiron)</option>
                    </select>
                  </div>
                  <label className="flex items-center gap-2 text-sm"><Checkbox checked={f.noConsortium} onCheckedChange={(v) => setF({ ...f, noConsortium: v === true })} />Hide calls that need a consortium of partners</label>
                  <label className="flex items-center gap-2 text-sm"><Checkbox checked={f.diverse} onCheckedChange={(v) => setF({ ...f, diverse: v === true })} />Mix funder types in “Best match”</label>
                  <div className="grid gap-1"><span className="text-xs font-semibold text-muted-foreground">Data source</span>
                    <select className={selectCls} value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}>
                      <option value="All">All sources</option><option value="official">All live sources</option><option value="eu-portal">Official · EU portal</option><option value="de-bund">Official · German federal</option><option value="grants.gov">Official · Grants.gov</option><option value="foundations">Foundations directory</option><option value="fundsforngos">Via fundsforNGOs (verify)</option><option value="team">Added by Kiron team</option><option value="verified">Verified by you</option><option value="user">User-added (unverified)</option><option value="demo">Fictional demo</option>
                    </select>
                  </div>
                </div>
              </div>
            </CollapsibleContent>
          </Collapsible>

          {view === "discover" && (
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Funder type">
              {FUNDER_CHIPS.map(([v, l]) => (
                <button key={v} onClick={() => setF({ ...f, type: v })} aria-pressed={f.type === v} className={cn("rounded-full border px-3 py-1 text-sm font-medium transition", f.type === v ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary/50")}>{l}</button>
              ))}
              {justOpened.length > 0 && <button onClick={() => setView("reminders")} className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-sm font-semibold text-primary hover:bg-primary/15"><Bell className="h-4 w-4" />{justOpened.length} opened in the last {NEW_DAYS} days</button>}
            </div>
          )}
          {view === "reminders" && (
            <section className="space-y-3">
              <div>
                <h2 className="font-display text-lg font-semibold">Just opened ({justOpened.length})</h2>
                <p className="text-sm text-muted-foreground">Calls whose official opening date was in the last {NEW_DAYS} days, or that a source listed for the first time in that period, for profile “{profile.label}”. Only calls that match the profile are listed, best match first; grants not for Kiron are left out.</p>
              </div>
              {recentQ.isLoading && mounted ? <p className="text-sm text-muted-foreground">Loading new calls…</p> : justOpened.length ? (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {justOpened.slice(0, 30).map(({ g }) => <GrantCard key={g.id} g={g} profile={profile} scoring={scoring} store={store} onOpen={() => setDetailId(g.id)} />)}
                </div>
              ) : <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No new calls in the last {NEW_DAYS} days{f.noConsortium ? " without a consortium requirement" : ""}.</p>}
              {justOpened.length > 30 && <p className="text-xs text-muted-foreground">Showing the 30 newest of {justOpened.length}.</p>}
              <h2 className="pt-4 font-display text-lg font-semibold">Grants you’re watching</h2>
            </section>
          )}
          <div className={cn(view === "compare" && "hidden")}>
            <h2 className="font-display text-lg font-semibold">{results.length} opportunit{results.length === 1 ? "y" : "ies"}{searching ? <span className="ml-2 text-sm font-normal text-muted-foreground">Searching official databases…</span> : null}</h2>
            {officialWanted && liveTotal > liveGrants.length && <p className="text-xs text-muted-foreground">Showing the best {liveGrants.length} of {liveTotal.toLocaleString()} official matches. Narrow your search or filters to see others.</p>}
          </div>
          {view === "reminders" && <p className="text-sm text-muted-foreground">Dashboard alerts appear when a watched opportunity is confirmed Open on refresh. Calendar files include a reminder one day before the published or estimated opening; import them into your calendar. Forecast dates can change, and downloaded events do not update automatically.</p>}

          {view === "compare" ? (
            <CompareAdder q={debouncedQ} matches={compareMatches} loading={mounted && compareSearch.isFetching} compared={store.compared} saved={store.grants.filter((g) => store.saved.includes(g.id) && !store.compared.includes(g.id))} score={(g) => score(g).total} onToggle={store.toggleCompared} onOpen={setDetailId} onClear={() => setQ("")} />
          ) : null}
          {view === "compare" ? (
            results.length ? <Compare grants={results} score={score} onOpen={setDetailId} onRemove={store.toggleCompared} onClear={() => { if (window.confirm(`Remove all ${results.length} grants from the comparison?`)) store.clearCompared(); }} /> : null
          ) : results.length === 0 ? (
            <div className="rounded-xl border border-dashed p-12 text-center text-muted-foreground">{mounted && live.isLoading && officialWanted ? "Searching official databases…" : view === "reminders" ? "You aren’t watching any grants yet. Click “Watch opening” on an upcoming grant." : "No matching opportunities. Adjust filters or add a grant."}</div>
          ) : view === "pipeline" ? (
            <Pipeline grants={results} store={store} score={score} onOpen={setDetailId} />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {results.map((g) => <GrantCard key={g.id} g={g} profile={profile} scoring={scoring} store={store} onOpen={() => setDetailId(g.id)} otherRounds={otherRounds.get(g.id)} />)}
            </div>
          )}

          <p className="text-xs text-muted-foreground">
            Saves and watches are local to this browser; official funding is refreshed every 4 hours. Scores are heuristic estimates, not eligibility decisions. CSV import here adds grants to this browser only{signedIn ? "; to share grants with the team, use Documents & uploads" : ""}. CSV columns: name, funder, region, missions (separated by |), type, amount (EUR), status; optional deadline, opening, eligibility, url.
          </p>
          </>)}
        </div>
      </main>

      <GrantDetail g={detail} profile={profile} scoring={scoring} store={store} onClose={() => setDetailId(null)} otherRounds={detail ? otherRounds.get(detail.id) : undefined}
        onWrite={(g) => { setDetailId(null); setWriting({ grant: g, draft: (applicationsQ.data ?? []).find((d) => d.grantId === g.id) }); }}
        onDeleteTeamGrant={signedIn ? async (g) => { try { await deleteTeamGrant(g.id); store.removeGrant(g.id); qc.invalidateQueries({ queryKey: ["team", "grants"] }); toast.success("Deleted for the team"); } catch (e) { toast.error(e instanceof Error ? e.message : "Could not delete"); } } : undefined} />
      <ApplicationHelper grant={writing?.grant ?? null} initial={writing?.draft} signedIn={signedIn} materials={materials} onClose={() => setWriting(null)} />
      <TeamSignIn open={signInOpen} onOpenChange={setSignInOpen} />
      <AddGrantDialog open={addOpen} onOpenChange={setAddOpen} onAdd={(g) => { store.addGrants([g]); toast.success("Grant added", { description: "Marked unverified until you confirm it." }); }} />
    </div>
  );
}

const deadlineKey = (g: Grant) => (/^\d{4}-\d{2}-\d{2}$/.test(g.deadline) ? g.deadline : "9999");
/** Opening date, or first listed date, for "Newest first". */
const newKey = (g: Grant) => (g.opensOn && !g.openingEstimated && g.status === "Open" ? g.opensOn : g.firstSeenAt?.slice(0, 10) ?? "");
/** Grants the "Just opened" list never shows. */
const forMinorsOrHidden = (g: Grant) => assessEligibility(g).level === "ineligible";

function FilterGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><p className="mb-2 text-xs font-semibold text-muted-foreground">{label}</p><div className="space-y-1.5">{children}</div></div>;
}
function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: () => void }) {
  return <label className="flex cursor-pointer items-center gap-2 text-sm"><Checkbox checked={checked} onCheckedChange={onChange} /> {label}</label>;
}
function Sel({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: string[] }) {
  return <div className="grid gap-1"><span className="text-xs font-semibold text-muted-foreground">{label}</span><select className={selectCls} value={value} onChange={(e) => onChange(e.target.value)}>{options.map((o) => <option key={o}>{o}</option>)}</select></div>;
}

function Pipeline({ grants, store, score, onOpen }: { grants: Grant[]; store: ReturnType<typeof useGrantStore>; score: (g: Grant) => { total: number }; onOpen: (id: string) => void }) {
  return (
    <div className="flex gap-4 overflow-x-auto pb-2">
      {STAGES.map((s) => {
        const items = grants.filter((g) => store.pipeline[g.id] === s);
        return (
          <div key={s} className="w-64 shrink-0 rounded-xl bg-muted p-3">
            <div className="mb-3 flex justify-between text-sm font-semibold"><span>{s}</span><span className="text-muted-foreground">{items.length}</span></div>
            <div className="space-y-2">
              {items.map((g) => (
                <button key={g.id} onClick={() => onOpen(g.id)} className={cn("w-full rounded-lg border bg-card p-3 text-left shadow-card hover:border-primary/40", g.source === "demo" && "border-dashed")}>
                  <SourceBadge source={g.source} id={g.id} />
                  <p className="mt-2 text-sm font-semibold leading-snug">{g.name}</p>
                  <p className="text-xs text-muted-foreground">{fundingAmount(g)} · fit {score(g).total}</p>
                </button>
              ))}
              {!items.length && <p className="py-4 text-center text-xs text-muted-foreground">Empty</p>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CompareAdder({ q, matches, loading, compared, saved, score, onToggle, onOpen, onClear }: {
  q: string; matches: { g: Grant; s: number }[]; loading: boolean; compared: string[]; saved: Grant[];
  score: (g: Grant) => number; onToggle: (id: string) => void; onOpen: (id: string) => void; onClear: () => void;
}) {
  const row = (g: Grant, s: number) => {
    const added = compared.includes(g.id);
    return (
      <li key={g.id} className="flex items-center gap-3 py-2">
        <ScoreRing value={s} size={40} />
        <button className="min-w-0 flex-1 text-left" onClick={() => onOpen(g.id)}>
          <span className="line-clamp-2 text-sm font-semibold hover:text-primary">{g.name}</span>
          <span className="block truncate text-xs text-muted-foreground">{g.funder} · {fundingAmount(g)} · deadline {niceDate(g.deadline)}</span>
        </button>
        <Button size="sm" variant={added ? "outline" : "default"} className={cn(added && "text-destructive hover:text-destructive")} onClick={() => onToggle(g.id)} aria-label={`${added ? "Remove" : "Add"} ${g.name} ${added ? "from" : "to"} comparison`}>{added ? <><X className="h-4 w-4" /> Remove</> : <><Plus className="h-4 w-4" /> Add</>}</Button>
      </li>
    );
  };
  return (
    <section className="space-y-3 rounded-xl border bg-card p-5 shadow-card">
      <div>
        <h2 className="font-display text-lg font-semibold">{compared.length ? `Comparing ${compared.length} grant${compared.length === 1 ? "" : "s"}` : "Pick grants to compare"}</h2>
        <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-sm text-muted-foreground">
          <li>Type a grant or funder name in the search box above (e.g. “Erasmus”, “Bosch”, “refugee”), or click <b>Compare</b> on any grant card in Discover.</li>
          <li>Click <b>Add</b> on two or more grants.</li>
          <li>They appear side by side below: fit score and how it’s built, amount, deadline, eligibility and whether partners are needed.</li>
        </ol>
      </div>
      {q.trim().length >= 2 ? (
        <div>
          <div className="flex items-center justify-between gap-2"><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Search results for “{q.trim()}”</p><button className="text-xs text-muted-foreground hover:underline" onClick={onClear}>Clear search</button></div>
          {loading && !matches.length ? <p className="py-3 text-sm text-muted-foreground">Searching…</p> : matches.length ? <ul className="divide-y">{matches.map((m) => row(m.g, m.s))}</ul> : <p className="py-3 text-sm text-muted-foreground">No grants found for “{q.trim()}”. Try a shorter word or a funder’s name.</p>}
        </div>
      ) : saved.length > 0 ? (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Your saved grants</p>
          <ul className="divide-y">{saved.slice(0, 8).map((g) => row(g, score(g)))}</ul>
        </div>
      ) : null}
    </section>
  );
}

function Compare({ grants, score, onOpen, onRemove, onClear }: { grants: Grant[]; score: (g: Grant) => ScoreBreakdown; onOpen: (id: string) => void; onRemove: (id: string) => void; onClear: () => void }) {
  const scored = grants.map((g) => ({ g, s: score(g) }));
  const best = Math.max(...scored.map((x) => x.s.total));
  const eur = (g: Grant) => (g.currency !== "USD" && g.amountKnown !== false && g.amount > 0 ? g.amount : -1);
  const biggest = Math.max(...scored.map((x) => eur(x.g)));
  const parts = [...new Map(scored.flatMap((x) => x.s.parts).map((p) => [p.key, p.label])).entries()];
  const mark = (on: boolean, children: React.ReactNode) => <span className={cn(on && "rounded bg-verified-soft px-1.5 py-0.5 font-semibold text-verified-foreground")}>{children}</span>;
  type Row = [string, (x: { g: Grant; s: ScoreBreakdown }) => React.ReactNode];
  const rows: Row[] = [
    ["Fit score", ({ s }) => <div className="flex items-center gap-2"><ScoreRing value={s.total} size={48} />{scored.length > 1 && s.total === best && <span className="text-xs font-semibold text-verified-foreground">Best fit</span>}</div>],
    ...parts.map(([key, label]): Row => [label, ({ s }) => { const p = s.parts.find((x) => x.key === key); return p ? <div><div className="flex justify-between text-xs"><span>{p.points}/{p.max}</span></div><div className="mt-1 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${(p.points / p.max) * 100}%` }} /></div></div> : "–"; }]),
    ["Matches", ({ s }) => s.overlap.join(", ") || "None for this profile"],
    ["Amount", ({ g }) => mark(scored.length > 1 && biggest > 0 && eur(g) === biggest, fundingAmount(g))],
    ["Deadline", ({ g }) => niceDate(g.deadline)],
    ["Status", ({ g }) => g.status === "Upcoming" ? `Upcoming · opens ${niceDate(g.opensOn)}` : g.status],
    ["Funder", ({ g }) => `${g.funder}${g.programme ? ` · ${g.programme}` : ""}`],
    ["Type · region", ({ g }) => `${g.type} · ${g.region}`],
    ["Eligibility for Kiron", ({ s }) => <span className="text-xs">{s.eligibility.reason}</span>],
    ["Partners needed?", ({ g }) => needsConsortium(g) ? <span className="text-xs">{needsConsortium(g)}</span> : <span className="text-xs text-muted-foreground">Not stated</span>],
    ["Data source", ({ g }) => <SourceBadge source={g.source} id={g.id} />],
  ];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-semibold">Side by side</h2>
        <Button size="sm" variant="outline" onClick={onClear}><Trash2 className="h-4 w-4" /> Remove all</Button>
      </div>
      <p className="text-sm text-muted-foreground">Each column is one grant, side by side with the same width. Use “Remove” under a grant’s name to take it out. The fit rows show how the score is built for the selected profile; the best fit and the largest known EUR amount are highlighted. {grants.length < 2 ? "Add another grant with “Compare” to see them next to each other." : ""}</p>
      <div className="overflow-x-auto rounded-xl border bg-card shadow-card">
        <table className="w-full table-fixed text-sm" style={{ minWidth: 160 + grants.length * 240 }}>
          <colgroup><col style={{ width: 160 }} />{grants.map((g) => <col key={g.id} />)}</colgroup>
          <thead><tr className="border-b align-top"><th className="sticky left-0 z-10 bg-card p-3 text-left text-xs font-semibold text-muted-foreground">Grant</th>
            {scored.map(({ g }) => (
              <th key={g.id} className="p-3 text-left font-normal">
                <button onClick={() => onOpen(g.id)} className="line-clamp-3 text-left font-display font-semibold leading-snug hover:text-primary">{g.name}</button>
                <Button size="sm" variant="outline" className="mt-2 h-7 text-xs text-destructive hover:text-destructive" onClick={() => onRemove(g.id)} aria-label={`Remove ${g.name} from comparison`}><X className="h-3.5 w-3.5" /> Remove</Button>
              </th>
            ))}
          </tr></thead>
          <tbody>{rows.map(([label, fn]) => (
            <tr key={label} className="border-b align-top last:border-0">
              <th scope="row" className="sticky left-0 z-10 bg-card p-3 text-left text-xs font-semibold text-muted-foreground">{label}</th>
              {scored.map((x) => <td key={x.g.id} className="break-words p-3">{fn(x)}</td>)}
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}
