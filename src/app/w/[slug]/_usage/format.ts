// Formats and the link to the usage list, shared by the AI usage screens and the reports.

export { formatTokens } from "@/domain/usage/prices";

/** Cents per million tokens as euros, cents always and up to 4 decimals when needed: 300 is "3,00 €". */
export function perMillion(cents: number): string {
  return (cents / 100).toLocaleString("de-DE", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

/** A typed euro price per million tokens ("3", "0,30 €", "0.015") as cents, or null. */
export function parsePerMillion(text: string): number | null {
  let t = text.trim().replace(/^[€$]\s*/, "").replace(/\s*[€$]\s*$/, "").trim();
  if (/^\d+,\d{1,4}$/.test(t)) t = t.replace(",", ".");
  else t = t.replace(/,/g, "");
  if (!/^(\d+(\.\d{0,4})?|\.\d{1,4})$/.test(t)) return null;
  const cents = Math.round(Number(t) * 100 * 10_000) / 10_000;
  return Number.isFinite(cents) && cents <= 10_000_000 ? cents : null;
}

/** A typed token count ("12,400" or "12400") as a whole number, or null. Empty is 0. */
export function parseCount(text: string): number | null {
  const t = text.trim().replace(/[,\s]/g, "");
  if (t === "") return 0;
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return Number.isSafeInteger(n) ? n : null;
}

/** Cents of AI cost to euros with cents, since one entry often costs under a euro. */
export function aiMoney(cents: number): string {
  const euros = cents / 100;
  if (euros !== 0 && Math.abs(euros) < 0.01) return "< 0,01 €";
  return euros.toLocaleString("de-DE", { style: "currency", currency: "EUR" });
}

export type UsageFilter = { from: string; to: string; project?: string | null; client?: string | null; model?: string | null };

/** The AI usage list filtered to what a figure counts. */
export function usageHref(slug: string, f: UsageFilter): string {
  const q = new URLSearchParams({ from: f.from, to: f.to });
  if (f.project) q.set("project", f.project);
  if (f.client) q.set("client", f.client);
  if (f.model) q.set("model", f.model);
  return `/w/${slug}/time/usage?${q.toString()}`;
}
