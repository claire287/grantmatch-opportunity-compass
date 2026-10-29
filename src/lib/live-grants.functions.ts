import { createServerFn } from "@tanstack/react-start";
import { REFRESH_MS } from "./live-grants";

export const getOfficialFunding = createServerFn({ method: "GET" }).handler(async () => {
  const { readFunding, refreshFunding } = await import("./live-grants.server");
  const snapshot = await readFunding();
  if (!snapshot.refreshedAt || Date.now() - Date.parse(snapshot.refreshedAt) >= REFRESH_MS) {
    try { await refreshFunding(); return await readFunding(); }
    catch { return { ...snapshot, error: "Official funding is temporarily unavailable. Your saved grants are unchanged." }; }
  }
  return snapshot;
});