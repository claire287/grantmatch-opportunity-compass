import { useState } from "react";
import { Handshake, Building2, BadgeCheck, FlaskConical, Sparkles, UserPen, Star, ArrowLeftRight, ExternalLink, Trash2, Globe, Bell, CalendarPlus, Users, PenLine } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { MISSIONS, REGIONS, SCORE_FRACTIONS, STAGES, STATUSES, TYPES, DEFAULT_WEIGHTS, WEIGHT_LABELS, effectiveWeights, fundingAmount, normalizeWeights, scoreGrant, type Grant, type MatchProfile, type ScoringOptions, type Source, type Weights } from "@/lib/grants";
import { APPLICANT_DESCRIPTION, ELIGIBILITY_LABELS, needsConsortium, type EligibilityLevel } from "@/lib/eligibility";
import { newness } from "@/lib/newness";
import { openingCalendar } from "@/lib/live-grants";
import { SOURCE_LABELS, sourceOf } from "@/lib/opportunities";
import { cn } from "@/lib/utils";
import type { GrantStore } from "./use-grant-store";

export function SourceBadge({ source, id, className }: { source: Source; id?: string; className?: string }) {
  const official = id ? sourceOf({ id }) : null;
  const map = {
    demo: { icon: FlaskConical, label: "Fictional demo", cls: "bg-demo-soft text-demo-foreground border-demo/40" },
    user: { icon: UserPen, label: "User-added · unverified", cls: "bg-muted text-muted-foreground border-border" },
    verified: { icon: BadgeCheck, label: "Verified by you", cls: "bg-verified-soft text-verified-foreground border-verified/40" },
    team: { icon: Users, label: "Added by Kiron team", cls: "bg-accent text-accent-foreground border-border" },
    official: official === "ai-search"
      ? { icon: Sparkles, label: "Found by AI search · verify", cls: "bg-muted text-foreground border-border" }
      : official === "foundations"
      ? { icon: Building2, label: "Foundations directory", cls: "bg-verified-soft text-verified-foreground border-verified/40" }
      : official === "fundsforngos"
      ? { icon: Globe, label: "Via fundsforNGOs · verify", cls: "bg-muted text-foreground border-border" }
      : { icon: Globe, label: official === "eu-portal" ? "Official · EU portal" : official === "grants.gov" ? "Official · Grants.gov" : official === "de-bund" ? "Official · German federal" : "Official source", cls: "bg-verified-soft text-verified-foreground border-verified/40" },
  }[source];
  const I = map.icon;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold", map.cls, className)}>
      <I className="h-3 w-3" /> {map.label}
    </span>
  );
}

export function ScoreRing({ value, size = 64 }: { value: number; size?: number }) {
  const r = size / 2 - 5;
  const c = 2 * Math.PI * r;
  const tone = value >= 75 ? "text-primary" : value >= 55 ? "text-chart-2" : "text-muted-foreground";
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} aria-label={`Fit score ${value} of 100`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={5} className="fill-none stroke-muted" />
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={5} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} className={cn("fill-none stroke-current transition-all", tone)} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="font-display text-lg font-bold">{value}</span>
        <span className="text-[9px] uppercase tracking-wide text-muted-foreground">fit</span>
      </div>
    </div>
  );
}

const ELIG_STYLE: Record<EligibilityLevel, string> = {
  eligible: "bg-verified-soft text-verified-foreground border-verified/40",
  check: "bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-950 dark:text-amber-100 dark:border-amber-700",
  ineligible: "bg-destructive/10 text-destructive border-destructive/40",
};
/** "New", "Opened 3 days ago", "Partners needed" and "Past funder" labels. */
export function ExtraBadges({ g, knownFunder }: { g: Grant; knownFunder?: string | null | undefined }) {
  const n = g.source === "official" ? newness(g) : null;
  const consortium = g.source === "official" || g.source === "team" ? needsConsortium(g) : null;
  return (
    <>
      {n && <span className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary"><Bell className="h-3 w-3" />{n.label}</span>}
      {knownFunder && <span className="inline-flex items-center gap-1 rounded-full border border-verified/40 bg-verified-soft px-2 py-0.5 text-[11px] font-semibold text-verified-foreground" title={`On Kiron’s donor list: ${knownFunder}`}><Handshake className="h-3 w-3" />Kiron funder</span>}
      {consortium && <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground" title={consortium}><Users className="h-3 w-3" />Partners needed</span>}
    </>
  );
}

/** Opening date, saying so when an estimated (forecast) date has passed without the call being posted. */
export function openingText(g: Grant): string {
  if (g.openingEstimated && g.opensOn && /^\d{4}-\d{2}-\d{2}$/.test(g.opensOn) && g.opensOn < new Date().toISOString().slice(0, 10)) return `Expected ${niceDate(g.opensOn)} – not posted yet`;
  return niceDate(g.opensOn);
}

export function EligibilityBadge({ level, className }: { level: EligibilityLevel; className?: string }) {
  return <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold", ELIG_STYLE[level], className)}>{ELIGIBILITY_LABELS[level]}</span>;
}

/** Plain-language score rules, generated from the current weights so the text always matches the maths. */
export function scoreRulesText(weights: Partial<Weights> = DEFAULT_WEIGHTS, has: { terms: boolean; donors: boolean } = { terms: false, donors: false }): string {
  const W = effectiveWeights(weights, has), F = SCORE_FRACTIONS;
  const p = (frac: number, w: number) => Math.round(frac * w);
  const parts = [
    W.mission && `${WEIGHT_LABELS.mission.toLowerCase()} up to ${W.mission} (${p(F.mission.byMatches[1], W.mission)} for one match, ${p(F.mission.byMatches[2], W.mission)} for two, ${p(F.mission.byMatches[3], W.mission)} for three or more, plus ${p(F.mission.inTitle, W.mission)} if a match is in the title)`,
    W.funding && `funding up to ${W.funding} (${W.funding} for €${F.funding.atLeast.toLocaleString("en")}+, ${p(F.funding.small, W.funding)} below, ${p(F.funding.unknown, W.funding)} when unknown or not in EUR)`,
    W.relationship && `${W.relationship} if the funder is on Kiron’s donor list`,
    W.similarity && `similarity to Kiron’s documents up to ${W.similarity} (by how many of Kiron’s key terms appear)`,
  ].filter(Boolean);
  const off = [!has.donors && normalizeWeights(weights).relationship ? "the donor list" : "", !has.terms && normalizeWeights(weights).similarity ? "Kiron’s documents" : ""].filter(Boolean);
  return `How the score works (out of 100): ${parts.join("; ")}. Grants with no match are capped at ${F.noMissionCap} unless the team has switched this off.${off.length ? ` Parts that need ${off.join(" and ")} count once the team adds them; until then the other parts are scaled up.` : ""} The score is about fit only: whether a grant is open, and eligibility, are shown separately and don’t change it.`;
}

/** "2027-03-05" → "5 Mar 2027"; anything else (e.g. "Not announced") is shown as is. */
export function niceDate(value?: string): string {
  if (value === "Rolling") return "Rolling – apply any time";
  if (value === "Ongoing") return "Ongoing (no fixed deadline)";
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return value || "Not announced";
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** First couple of sentences, with the rest behind "Read more". */
export function ShortText({ text, limit = 280, className }: { text: string; limit?: number; className?: string }) {
  const [open, setOpen] = useState(false);
  if (text.length <= limit + 40) return <p className={className}>{text}</p>;
  // Cut at the last sentence end before the limit, or at a word boundary.
  const head = text.slice(0, limit);
  const stop = Math.max(head.lastIndexOf(". "), head.lastIndexOf("? "), head.lastIndexOf("! "));
  const short = stop > limit * 0.5 ? head.slice(0, stop + 1) : `${head.slice(0, head.lastIndexOf(" "))}…`;
  return (
    <div className={className}>
      <p>{open ? text : short}</p>
      <button type="button" onClick={() => setOpen(!open)} className="mt-1 text-xs font-semibold text-primary hover:underline">{open ? "Show less" : "Read more"}</button>
    </div>
  );
}

const selectCls = "h-9 rounded-md border border-input bg-card px-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring";

export function StageSelect({ value, onChange }: { value?: string; onChange: (v: string) => void }) {
  return (
    <select className={selectCls} value={value ?? ""} onChange={(e) => onChange(e.target.value)} onClick={(e) => e.stopPropagation()} aria-label="Pipeline stage">
      <option value="">No pipeline stage</option>
      {STAGES.map((s) => <option key={s}>{s}</option>)}
    </select>
  );
}

export function GrantCard({ g, profile, scoring, store, onOpen, otherRounds = [] }: { g: Grant; profile: string | MatchProfile; scoring?: ScoringOptions | undefined; store: GrantStore; onOpen: () => void; otherRounds?: Grant[] | undefined }) {
  const s = scoreGrant(g, profile, scoring);
  const isSaved = store.saved.includes(g.id);
  const isComp = store.compared.includes(g.id);
  return (
    <article onClick={onOpen} className={cn("group cursor-pointer rounded-xl border bg-card p-5 shadow-card transition hover:-translate-y-0.5 hover:border-primary/40", g.source === "demo" && "border-dashed")}>
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <SourceBadge source={g.source} id={g.id} />
            <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", g.status === "Open" ? "bg-secondary text-secondary-foreground" : "bg-muted text-muted-foreground")}>{g.status}</span>
            {(g.source === "official" || g.source === "team") && <EligibilityBadge level={s.eligibility.level} />}
            <ExtraBadges g={g} knownFunder={s.knownFunder} />
          </div>
          <h3 className="font-display text-base font-semibold leading-snug group-hover:text-primary">{g.name}</h3>
          <p className="text-sm text-muted-foreground">{g.funder}</p>
          {(g.source === "official" || g.source === "team") && s.eligibility.level !== "eligible" && <p className="mt-1 text-xs text-muted-foreground">{s.eligibility.reason}</p>}
        </div>
        <ScoreRing value={s.total} />
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-2 text-xs">
        <div><dt className="text-muted-foreground">{g.source === "official" && (sourceOf(g) === "eu-portal" || sourceOf(g) === "grants.gov") ? "Award ceiling" : "Amount"}</dt><dd className="font-semibold">{fundingAmount(g)}</dd></div>
        <div><dt className="text-muted-foreground">Region</dt><dd className="font-semibold">{g.region}</dd></div>
        <div><dt className="text-muted-foreground">{g.status === "Upcoming" ? (g.openingEstimated ? "Expected opening" : "Opens") : "Deadline"}</dt><dd className="font-semibold">{g.status === "Upcoming" ? openingText(g) : niceDate(g.deadline)}</dd></div>
      </dl>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {g.missions.map((m) => (
          <span key={m} className={cn("rounded-md px-2 py-0.5 text-[11px]", s.overlap.includes(m) ? "bg-accent font-semibold text-accent-foreground" : "bg-muted text-muted-foreground")}>{m}</span>
        ))}
        {s.overlap.filter((m) => !g.missions.includes(m)).map((k) => <span key={k} className="rounded-md bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-foreground">“{k}”</span>)}
      </div>
      {g.status === "Upcoming" && /^\d{4}-\d{2}-\d{2}$/.test(g.deadline) && <p className="mt-3 text-xs text-muted-foreground">Deadline: {niceDate(g.deadline)}</p>}
      {otherRounds.length > 0 && <p className="mt-3 text-xs text-muted-foreground">Also {otherRounds.length} other round{otherRounds.length === 1 ? "" : "s"} of this call: deadline {otherRounds.map((o) => niceDate(o.deadline)).join(", ")}. Open for details.</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-3" onClick={(e) => e.stopPropagation()}>
        <Button size="sm" variant={isSaved ? "default" : "outline"} onClick={() => store.toggleSaved(g.id)}>
          <Star className={cn("h-4 w-4", isSaved && "fill-current")} /> {isSaved ? "Saved" : "Save"}
        </Button>
        <Button size="sm" variant={isComp ? "secondary" : "ghost"} onClick={() => store.toggleCompared(g.id)}>
          <ArrowLeftRight className="h-4 w-4" /> {isComp ? "Comparing" : "Compare"}
        </Button>
        <div className="ml-auto"><StageSelect value={store.pipeline[g.id]} onChange={(v) => store.setStage(g.id, v)} /></div>
        {g.source !== "demo" && (g.status === "Upcoming" || store.watches[g.id]) && <OpeningControls g={g} store={store} />}
      </div>
    </article>
  );
}

export function GrantDetail({ g, profile, scoring, store, onClose, onWrite, onDeleteTeamGrant, otherRounds = [] }: {
  g: Grant | null; profile: string | MatchProfile; scoring?: ScoringOptions | undefined; store: GrantStore; onClose: () => void;
  /** Other rounds of the same call (same title and funder), shown as one card. */
  otherRounds?: Grant[] | undefined;
  /** Opens the application helper for this grant. */
  onWrite?: ((g: Grant) => void) | undefined;
  /** Shown for team-added grants when signed in. */
  onDeleteTeamGrant?: ((g: Grant) => void) | undefined;
}) {
  const s = g ? scoreGrant(g, profile, scoring) : null;
  return (
    <Sheet open={!!g} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        {g && s && (
          <>
            <SheetHeader className="text-left">
              <div className="flex flex-wrap gap-2"><SourceBadge source={g.source} id={g.id} className="w-fit" /><ExtraBadges g={g} knownFunder={s.knownFunder} /></div>
              <SheetTitle className="font-display text-xl">{g.name}</SheetTitle>
              <SheetDescription>{g.funder}{g.programme ? ` · ${g.programme}` : ""}</SheetDescription>
            </SheetHeader>
            {g.source === "demo" && (
              <div className="mx-4 rounded-lg border border-demo/40 bg-demo-soft p-3 text-sm text-demo-foreground">
                This is a fictional example for demonstration. The funder and grant do not exist — do not apply.
              </div>
            )}
            <div className="space-y-6 px-4 pb-6">
              <section>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">Funding information</h4>
                <dl className="grid grid-cols-2 gap-3 rounded-lg bg-muted p-4 text-sm">
                  <div><dt className="text-muted-foreground">{g.source === "official" && (sourceOf(g) === "eu-portal" || sourceOf(g) === "grants.gov") ? "Award ceiling" : "Amount"}</dt><dd className="font-display text-lg font-semibold">{fundingAmount(g)}</dd></div>
                  <div><dt className="text-muted-foreground">Status</dt><dd className="font-semibold">{g.status}</dd></div>
                  <div><dt className="text-muted-foreground">Funding type</dt><dd className="font-semibold">{g.type}</dd></div>
                  <div><dt className="text-muted-foreground">Deadline</dt><dd className="font-semibold">{niceDate(g.deadline)}</dd></div>
                  <div><dt className="text-muted-foreground">Region</dt><dd className="font-semibold">{g.region}</dd></div>
                  <div><dt className="text-muted-foreground">{g.openingEstimated ? "Expected opening" : "Opening date"}</dt><dd className="font-semibold">{openingText(g)}</dd></div>
                </dl>
                {needsConsortium(g) && <p className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"><b>Partners needed:</b> {needsConsortium(g)} These applications are usually long; check the call before investing time.</p>}
                {g.fetchedAt && <p className="mt-2 text-xs text-muted-foreground">Source checked: {new Date(g.fetchedAt).toLocaleString()}{sourceOf(g) ? ` · ${SOURCE_LABELS[sourceOf(g)!]}` : ""}. {sourceOf(g) === "grants.gov" ? "U.S. federal funding; eligibility outside the U.S. is not implied." : sourceOf(g) === "eu-portal" ? "EU funding; most calls are open to organisations in EU Member States, but each call sets its own rules." : sourceOf(g) === "de-bund" ? "German federal funding announcement (in German); the binding version is published in the Bundesanzeiger." : sourceOf(g) === "fundsforngos" ? "Listed on fundsforNGOs, a free aggregator of NGO calls. Open the listing to find the funder's own page and confirm deadline, amount and eligibility there." : sourceOf(g) === "ai-search" ? "Found by an AI web search, not an official database. The link goes to the funder's own page; confirm the deadline, amount and eligibility there before relying on them." : ""}</p>}
                {g.openingEstimated && <p className="mt-2 text-xs text-muted-foreground">Forecast dates are estimates and may change; an expected date alone does not mean applications are open.</p>}
              </section>
              {g.description && <section><h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">{sourceOf(g) === "ai-search" ? "Summary (from AI search)" : sourceOf(g) === "fundsforngos" ? "Excerpt from the listing" : "Official summary"}</h4><ShortText text={g.description} className="text-sm" /></section>}
              <section>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">Eligibility</h4>
                <div className="mb-2 flex flex-wrap items-start gap-2 text-sm"><EligibilityBadge level={s.eligibility.level} /><span>{s.eligibility.reason}</span></div>
                <ShortText text={g.eligibility || "Unknown"} limit={220} className="rounded-lg border p-3 text-sm" />
                <p className="mt-2 text-xs text-muted-foreground">Checked automatically for {APPLICANT_DESCRIPTION} from the source’s rules and the listing text. Always confirm on the official page before applying.</p>
              </section>
              <section>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">Compatibility score</h4>
                <div className="flex items-center gap-4">
                  <ScoreRing value={s.total} size={80} />
                  <div className="flex-1 space-y-2 text-sm">
                    {s.parts.map((p) => (
                      <div key={p.key}>
                        <div className="flex justify-between text-xs"><span>{p.label}</span><span className="text-muted-foreground">{p.points}/{p.max}</span></div>
                        <div className="h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${(p.points / p.max) * 100}%` }} /></div>
                      </div>
                    ))}
                    <div className="flex justify-between border-t pt-1 text-xs font-semibold"><span>Total</span><span>{s.cap ? <>{s.subtotal} → capped at {s.total}</> : s.total}/100</span></div>
                    {s.cap && <p className="text-xs text-muted-foreground">Capped at {s.cap.limit} because {s.cap.reason}.</p>}
                  </div>
                </div>
                <p className="mt-3 text-xs text-muted-foreground">Matches for “{typeof profile === "string" ? profile : profile.label}”: {s.overlap.join(", ") || "none"}.{s.sharedTerms.length ? ` Shares these key terms with Kiron’s documents: ${s.sharedTerms.slice(0, 12).join(", ")}.` : ""}{s.knownFunder ? ` Funder on Kiron’s donor list: ${s.knownFunder}.` : ""} Scores are estimates to help sort; they are not eligibility decisions.</p>
                <p className="mt-2 text-xs text-muted-foreground">{scoreRulesText(scoring?.weights, { terms: !!scoring?.kironTerms?.length, donors: !!scoring?.donors?.length })} {g.currency === "USD" || g.amountKnown === false ? "This grant’s amount is unknown or not in EUR, so it gets the neutral funding points (no exchange rate is assumed)." : ""} {g.source === "official" ? "Mission tags are inferred from keywords in the title and summary." : ""}</p>
              </section>
              {onWrite && g.source !== "demo" && (
                <section className="rounded-lg border bg-accent/40 p-4">
                  <h4 className="mb-1 text-sm font-semibold">Write an application</h4>
                  <p className="mb-3 text-xs text-muted-foreground">Prepare a letter of interest, concept note or answers for this grant: requirements checklist, outline and a ready prompt for Claude.ai.</p>
                  <Button size="sm" onClick={() => onWrite(g)}><PenLine className="h-4 w-4" /> Open application helper</Button>
                </section>
              )}
              <section className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Track</h4>
                <div className="flex flex-wrap gap-2">
                  <Button variant={store.saved.includes(g.id) ? "default" : "outline"} onClick={() => store.toggleSaved(g.id)}><Star className="h-4 w-4" />{store.saved.includes(g.id) ? "Saved" : "Save"}</Button>
                  <Button variant="outline" onClick={() => store.toggleCompared(g.id)}><ArrowLeftRight className="h-4 w-4" />{store.compared.includes(g.id) ? "Remove from compare" : "Compare"}</Button>
                  <StageSelect value={store.pipeline[g.id]} onChange={(v) => store.setStage(g.id, v)} />
                  {g.source !== "demo" && (g.status === "Upcoming" || store.watches[g.id]) && <OpeningControls g={g} store={store} />}
                </div>
                {g.url && (
                  <a href={g.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">{sourceOf(g) === "fundsforngos" ? "View listing" : "Official source"} <ExternalLink className="h-3.5 w-3.5" /></a>
                )}
                {otherRounds.length > 0 && (
                    <div className="mt-3 rounded-md border p-3 text-sm">
                      <p className="font-semibold">Other rounds of this call</p>
                      <ul className="mt-1 space-y-1">{otherRounds.map((o) => <li key={o.id}>{o.status} · deadline {niceDate(o.deadline)}{o.programme ? ` · ${o.programme}` : ""} · <a href={o.url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">official page</a></li>)}</ul>
                    </div>
                )}
                {g.source === "team" && onDeleteTeamGrant && (
                  <div className="flex flex-wrap gap-2 border-t pt-3">
                    <Button size="sm" variant="ghost" className="text-destructive" onClick={() => { if (window.confirm("Delete this grant from the team database for everyone?")) { onDeleteTeamGrant(g); onClose(); } }}><Trash2 className="h-4 w-4" /> Delete for the whole team</Button>
                  </div>
                )}
                {g.source !== "demo" && g.source !== "official" && g.source !== "team" && (
                  <div className="flex flex-wrap gap-2 border-t pt-3">
                    {g.source === "user" ? (
                      <Button size="sm" variant="secondary" disabled={!g.url} onClick={() => store.updateGrant(g.id, { source: "verified" })} title={g.url ? "" : "Add an official source URL first"}>
                        <BadgeCheck className="h-4 w-4" /> I verified this with the official source
                      </Button>
                    ) : (
                      <Button size="sm" variant="ghost" onClick={() => store.updateGrant(g.id, { source: "user" })}>Mark as unverified</Button>
                    )}
                    <Button size="sm" variant="ghost" className="text-destructive" onClick={() => { store.removeGrant(g.id); onClose(); }}><Trash2 className="h-4 w-4" /> Delete</Button>
                  </div>
                )}
              </section>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

export function AddGrantDialog({ open, onOpenChange, onAdd }: { open: boolean; onOpenChange: (o: boolean) => void; onAdd: (g: Grant) => void }) {
  const [missions, setMissions] = useState<string[]>([]);
  const [err, setErr] = useState("");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-display">Add a grant</DialogTitle>
          <DialogDescription>Added grants are marked unverified until you confirm them against the official source.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!missions.length) return setErr("Choose at least one mission.");
            const f = new FormData(e.currentTarget);
            const url = String(f.get("url") || "");
            onAdd({
              id: "user" + Date.now(), name: String(f.get("name")), funder: String(f.get("funder")),
              region: String(f.get("region")), type: String(f.get("type")), amount: Number(f.get("amount")),
              status: String(f.get("status")), deadline: String(f.get("deadline") || "Unknown"), opensOn: String(f.get("opensOn") || "") || undefined,
              url: /^https?:\/\//i.test(url) ? url : "", eligibility: String(f.get("eligibility") || "Unverified"),
              missions, source: "user",
            });
            setMissions([]); setErr(""); onOpenChange(false);
          }}
        >
          <Field label="Grant name"><Input name="name" required /></Field>
          <Field label="Funder"><Input name="funder" required /></Field>
          <Field label="Region"><select name="region" className={selectCls}>{REGIONS.map((x) => <option key={x}>{x}</option>)}</select></Field>
          <Field label="Funding type"><select name="type" className={selectCls}>{TYPES.map((x) => <option key={x}>{x}</option>)}</select></Field>
          <Field label="Amount (€)"><Input name="amount" type="number" min={0} required /></Field>
          <Field label="Status"><select name="status" className={selectCls}>{STATUSES.map((x) => <option key={x}>{x}</option>)}</select></Field>
          <Field label="Deadline"><Input name="deadline" type="date" /></Field>
          <Field label="Opening date (if announced)"><Input name="opensOn" type="date" /></Field>
          <Field label="Official source URL"><Input name="url" type="url" placeholder="https://" /></Field>
          <div className="sm:col-span-2"><Field label="Eligibility requirements"><Input name="eligibility" /></Field></div>
          <div className="sm:col-span-2">
            <Label className="mb-2 block">Missions</Label>
            <div className="grid grid-cols-2 gap-2">
              {MISSIONS.map((m) => (
                <label key={m} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={missions.includes(m)} onCheckedChange={() => setMissions((p) => (p.includes(m) ? p.filter((x) => x !== m) : [...p, m]))} /> {m}
                </label>
              ))}
            </div>
            {err && <p className="mt-2 text-sm text-destructive">{err}</p>}
          </div>
          <div className="sm:col-span-2 flex justify-end"><Button type="submit">Add opportunity</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="grid gap-1.5"><Label>{label}</Label>{children}</div>;
}

export { selectCls };

export function OpeningControls({ g, store }: { g: Grant; store: GrantStore }) {
  const watching = !!store.watches[g.id];
  const canExport = g.status === "Upcoming" && !!g.opensOn;
  function download() {
    const text = openingCalendar(g); if (!text) return;
    const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `${g.id}-opening.ics`; a.click(); URL.revokeObjectURL(url);
  }
  return <div className="flex flex-wrap gap-2">
    <Button size="sm" variant={watching ? "secondary" : "outline"} aria-pressed={watching} onClick={() => store.toggleWatch(g)}><Bell className="h-4 w-4" />{watching ? "Watching opening" : "Watch opening"}</Button>
    <Button size="sm" variant="ghost" disabled={!canExport} title={canExport ? "Download a calendar event with a one-day-before reminder" : "Opening date has not been announced"} onClick={download}><CalendarPlus className="h-4 w-4" />Calendar</Button>
  </div>;
}
