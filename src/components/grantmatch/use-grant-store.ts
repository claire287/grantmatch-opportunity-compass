import { useCallback, useEffect, useRef, useState } from "react";
import { DEMO_GRANTS, type Grant } from "@/lib/grants";
import type { OpeningWatch } from "@/lib/live-grants";

function load<T>(k: string, f: T): T {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : f;
  } catch {
    return f;
  }
}
function persist(k: string, v: unknown) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ }
}

// Accept grants saved by the original prototype (which used `demo: boolean`).
function normalize(list: (Grant & { demo?: boolean })[]): Grant[] {
  return list.map((g) => ({ ...g, source: g.source ?? (g.demo ? "demo" : "user") }));
}

/**
 * Browser-local workspace: your own grants plus copies of official grants you saved, compared,
 * put in the pipeline or are watching. Live search results are NOT stored here — they come from the server.
 */
export function useGrantStore() {
  const [ready, setReady] = useState(false);
  const [grants, setGrants] = useState<Grant[]>(DEMO_GRANTS);
  const [saved, setSaved] = useState<string[]>([]);
  const [compared, setCompared] = useState<string[]>([]);
  const [pipeline, setPipeline] = useState<Record<string, string>>({});
  const [watches, setWatches] = useState<Record<string, OpeningWatch>>({});
  // Latest live results, so pinning an official grant can keep a copy of it.
  const live = useRef(new Map<string, Grant>());

  useEffect(() => {
    const s = load<string[]>("gm_saved", []), c = load<string[]>("gm_compared", []);
    const p = load<Record<string, string>>("gm_pipeline", {}), w = load<Record<string, OpeningWatch>>("gm_opening_watches", {});
    const pinned = new Set([...s, ...c, ...Object.keys(p), ...Object.keys(w)]);
    // Older versions copied every official grant into the browser; keep only the ones in use.
    setGrants(normalize(load("gm_grants", DEMO_GRANTS)).filter((g) => g.source !== "official" || pinned.has(g.id)));
    setSaved(s); setCompared(c); setPipeline(p); setWatches(w);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const pinned = new Set([...saved, ...compared, ...Object.keys(pipeline), ...Object.keys(watches)]);
    // Official grants are only kept while something references them.
    persist("gm_grants", grants.filter((g) => g.source !== "official" || pinned.has(g.id)));
    persist("gm_saved", saved);
    persist("gm_compared", compared);
    persist("gm_pipeline", pipeline);
    persist("gm_opening_watches", watches);
  }, [ready, grants, saved, compared, pipeline, watches]);

  /** Make sure an official grant from live results is kept locally before it is referenced. */
  const pin = useCallback((id: string) => {
    const g = live.current.get(id);
    if (g) setGrants((p) => (p.some((x) => x.id === id) ? p : [...p, g]));
  }, []);

  const setLive = useCallback((list: Grant[]) => {
    for (const g of list) live.current.set(g.id, g);
  }, []);

  /** Replace kept copies of official grants with their latest versions. */
  const refreshOfficial = useCallback((fresh: Grant[]) => {
    if (!fresh.length) return;
    const byId = new Map(fresh.map((g) => [g.id, g]));
    setGrants((p) => (p.some((g) => byId.has(g.id)) ? p.map((g) => byId.get(g.id) ?? g) : p));
  }, []);

  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  return {
    ready, grants, saved, compared, pipeline, watches, setLive, refreshOfficial,
    toggleWatch: (g: Grant) => {
      pin(g.id);
      setWatches((p) => {
        const n = { ...p }; if (n[g.id]) delete n[g.id];
        else if (g.source !== "demo" && g.status === "Upcoming") n[g.id] = { status: g.status, startedAt: new Date().toISOString() };
        return n;
      });
    },
    addGrants: (g: Grant[]) => setGrants((p) => [...p, ...g]),
    updateGrant: (id: string, patch: Partial<Grant>) => setGrants((p) => p.map((g) => (g.id === id ? { ...g, ...patch } : g))),
    removeGrant: (id: string) => {
      setGrants((p) => p.filter((g) => g.id !== id));
      setSaved((p) => p.filter((x) => x !== id));
      setCompared((p) => p.filter((x) => x !== id));
      setWatches((p) => { const n = { ...p }; delete n[id]; return n; });
      setPipeline((p) => { const n = { ...p }; delete n[id]; return n; });
    },
    toggleSaved: (id: string) => { pin(id); setSaved((p) => toggle(p, id)); },
    toggleCompared: (id: string) => { pin(id); setCompared((p) => toggle(p, id)); },
    clearCompared: () => setCompared([]),
    setStage: (id: string, stage: string) => {
      pin(id);
      setPipeline((p) => { const n = { ...p }; if (stage) n[id] = stage; else delete n[id]; return n; });
    },
  };
}

export type GrantStore = ReturnType<typeof useGrantStore>;
