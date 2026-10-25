import { useEffect, useState } from "react";
import { DEMO_GRANTS, type Grant } from "@/lib/grants";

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

export function useGrantStore() {
  const [ready, setReady] = useState(false);
  const [grants, setGrants] = useState<Grant[]>(DEMO_GRANTS);
  const [saved, setSaved] = useState<string[]>([]);
  const [compared, setCompared] = useState<string[]>([]);
  const [pipeline, setPipeline] = useState<Record<string, string>>({});

  useEffect(() => {
    setGrants(normalize(load("gm_grants", DEMO_GRANTS)));
    setSaved(load("gm_saved", []));
    setCompared(load("gm_compared", []));
    setPipeline(load("gm_pipeline", {}));
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem("gm_grants", JSON.stringify(grants));
    localStorage.setItem("gm_saved", JSON.stringify(saved));
    localStorage.setItem("gm_compared", JSON.stringify(compared));
    localStorage.setItem("gm_pipeline", JSON.stringify(pipeline));
  }, [ready, grants, saved, compared, pipeline]);

  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  return {
    grants, saved, compared, pipeline,
    addGrants: (g: Grant[]) => setGrants((p) => [...p, ...g]),
    updateGrant: (id: string, patch: Partial<Grant>) => setGrants((p) => p.map((g) => (g.id === id ? { ...g, ...patch } : g))),
    removeGrant: (id: string) => {
      setGrants((p) => p.filter((g) => g.id !== id));
      setSaved((p) => p.filter((x) => x !== id));
      setCompared((p) => p.filter((x) => x !== id));
      setPipeline((p) => { const n = { ...p }; delete n[id]; return n; });
    },
    toggleSaved: (id: string) => setSaved((p) => toggle(p, id)),
    toggleCompared: (id: string) => setCompared((p) => toggle(p, id)),
    setStage: (id: string, stage: string) =>
      setPipeline((p) => { const n = { ...p }; if (stage) n[id] = stage; else delete n[id]; return n; }),
  };
}

export type GrantStore = ReturnType<typeof useGrantStore>;
