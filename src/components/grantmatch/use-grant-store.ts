import { useEffect, useState } from "react";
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

// Accept grants saved by the original prototype (which used `demo: boolean`).
function normalize(list: (Grant & { demo?: boolean })[]): Grant[] {
  return list.map((g) => ({ ...g, source: g.source ?? (g.demo ? "demo" : "user") }));
}

export function useGrantStore(official: Grant[] = []) {
  const [ready, setReady] = useState(false);
  const [grants, setGrants] = useState<Grant[]>(DEMO_GRANTS);
  const [saved, setSaved] = useState<string[]>([]);
  const [compared, setCompared] = useState<string[]>([]);
  const [pipeline, setPipeline] = useState<Record<string, string>>({});
  const [watches, setWatches] = useState<Record<string, OpeningWatch>>({});

  useEffect(() => {
    setGrants(normalize(load("gm_grants", DEMO_GRANTS)));
    setSaved(load("gm_saved", []));
    setCompared(load("gm_compared", []));
    setPipeline(load("gm_pipeline", {}));
    setWatches(load("gm_opening_watches", {}));
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready || !official.length) return;
    setGrants((p) => [...p.filter((g) => !official.some((n) => n.id === g.id)), ...official]);
  }, [ready, official]);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem("gm_grants", JSON.stringify(grants));
    localStorage.setItem("gm_saved", JSON.stringify(saved));
    localStorage.setItem("gm_compared", JSON.stringify(compared));
    localStorage.setItem("gm_pipeline", JSON.stringify(pipeline));
    localStorage.setItem("gm_opening_watches", JSON.stringify(watches));
  }, [ready, grants, saved, compared, pipeline, watches]);

  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  return {
    grants, saved, compared, pipeline, watches,
    toggleWatch: (g: Grant) => setWatches((p) => {
      const n = { ...p }; if (n[g.id]) delete n[g.id];
      else if (g.source !== "demo" && g.status === "Upcoming") n[g.id] = { status: g.status, startedAt: new Date().toISOString() };
      return n;
    }),
    addGrants: (g: Grant[]) => setGrants((p) => [...p, ...g]),
    updateGrant: (id: string, patch: Partial<Grant>) => setGrants((p) => p.map((g) => (g.id === id ? { ...g, ...patch } : g))),
    removeGrant: (id: string) => {
      setGrants((p) => p.filter((g) => g.id !== id));
      setSaved((p) => p.filter((x) => x !== id));
      setCompared((p) => p.filter((x) => x !== id));
      setWatches((p) => { const n = { ...p }; delete n[id]; return n; });
      setPipeline((p) => { const n = { ...p }; delete n[id]; return n; });
    },
    toggleSaved: (id: string) => setSaved((p) => toggle(p, id)),
    toggleCompared: (id: string) => setCompared((p) => toggle(p, id)),
    setStage: (id: string, stage: string) =>
      setPipeline((p) => { const n = { ...p }; if (stage) n[id] = stage; else delete n[id]; return n; }),
  };
}

export type GrantStore = ReturnType<typeof useGrantStore>;
