// Minimal RSS 2.0 reader for public funding feeds (no external dependency).
export interface RssItem { title: string; link: string; pubDate?: string | undefined; description: string; content: string; categories: string[] }

const decode = (s: string) => s
  .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/g, "&").trim();

const tag = (xml: string, name: string): string => {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i").exec(xml);
  return m ? decode(m[1]!.trim()) : "";
};

export function parseRss(xml: string): RssItem[] {
  return [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)].map(([item]) => ({
    title: tag(item, "title"),
    link: tag(item, "link") || tag(item, "guid"),
    pubDate: tag(item, "pubDate") || undefined,
    description: tag(item, "description"),
    content: tag(item, "content:encoded"),
    categories: [...item.matchAll(/<category[^>]*>([\s\S]*?)<\/category>/gi)].map((m) => decode(m[1]!)),
  })).filter((i) => i.title && /^https?:\/\//.test(i.link));
}

/**
 * Fetch that follows redirects itself and keeps cookies set along the way. Some sites redirect to
 * set a cookie and then back; plain fetch drops the cookie and loops ("redirected too many times").
 */
export async function fetchWithCookies(url: string, init: RequestInit = {}, maxRedirects = 8): Promise<Response> {
  const jar = new Map<string, string>();
  let current = url;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const headers = new Headers(init.headers);
    if (jar.size) headers.set("cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "));
    const res = await fetch(current, { ...init, headers, redirect: "manual" });
    const setCookies = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie") ?? ""].filter(Boolean);
    for (const c of setCookies) { const [pair] = c.split(";"); const i = pair!.indexOf("="); if (i > 0) jar.set(pair!.slice(0, i).trim(), pair!.slice(i + 1).trim()); }
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) { current = new URL(location, current).href; continue; }
    return res;
  }
  throw new Error(`${new URL(url).hostname} redirected too many times`);
}

export async function fetchRss(url: string): Promise<RssItem[]> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetchWithCookies(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; GrantMatch funding search; nonprofit)", accept: "application/rss+xml, application/xml, text/xml" }, signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`${new URL(url).hostname} returned ${res.status}`);
      return parseRss(await res.text());
    } catch (error) {
      lastError = error;
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`Could not read ${url}`);
}

const MONTHS: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
  januar: "01", februar: "02", "märz": "03", maerz: "03", mai: "05", juni: "06", juli: "07", oktober: "10", dezember: "12",
};

/** Reads common written dates: 31.01.2027, 31-Aug-2027, 31 August 2027, August 31, 2027, 2027-01-31. */
export function writtenDate(s: string): string | undefined {
  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return check(`${iso[1]}-${iso[2]}-${iso[3]}`);
  const de = /(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(s);
  if (de) return check(`${de[3]}-${de[2]!.padStart(2, "0")}-${de[1]!.padStart(2, "0")}`);
  const dmy = /(\d{1,2})(?:st|nd|rd|th|\.)?[\s-]+([a-zä]{3,9})\.?[\s-,]+(\d{4})/i.exec(s);
  if (dmy) { const m = month(dmy[2]!); if (m) return check(`${dmy[3]}-${m}-${dmy[1]!.padStart(2, "0")}`); }
  const mdy = /([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/i.exec(s);
  if (mdy) { const m = month(mdy[1]!); if (m) return check(`${mdy[3]}-${m}-${mdy[2]!.padStart(2, "0")}`); }
  return undefined;
}
function month(name: string) { const n = name.toLowerCase(); return MONTHS[n] ?? MONTHS[n.slice(0, 3)]; }
function check(d: string) { return Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d ? d : undefined; }
