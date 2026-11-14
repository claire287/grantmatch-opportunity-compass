/** "2027-03-05" → "5 Mar 2027"; anything else (e.g. "Not announced") is returned as is. */
export function niceDateText(value?: string): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return value || "Not announced";
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
