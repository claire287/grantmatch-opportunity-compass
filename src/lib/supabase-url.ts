/**
 * Supabase wants just the project address (https://abcd.supabase.co). People often paste the
 * REST endpoint (…/rest/v1/), a trailing slash, quotes or no https:// — all of which Supabase rejects
 * with "Invalid path specified in request URL". Reduce whatever was pasted to the bare origin.
 */
export function normalizeSupabaseUrl(raw: string | undefined | null): string | undefined {
  const s = String(raw ?? "").trim().replace(/^["']|["']$/g, "").trim();
  if (!s) return undefined;
  try {
    return new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`).origin;
  } catch {
    return undefined;
  }
}
