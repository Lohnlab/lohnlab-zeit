/** "1 entry", "2,140 entries". */
export function count(n: number, one: string, many: string): string {
  return `${n.toLocaleString("de-DE")} ${n === 1 ? one : many}`;
}

/** Minutes as hours with up to two decimals: "1,234.5 hours". */
export function hoursText(minutes: number): string {
  const h = Math.round((minutes / 60) * 100) / 100;
  return `${h.toLocaleString("de-DE", { maximumFractionDigits: 2 })} ${h === 1 ? "hour" : "hours"}`;
}

/** An ISO date or timestamp as "December 8, 2026". */
export function longDate(value: string): string {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00Z`) : new Date(value);
  return d.toLocaleDateString("de-DE", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** "2026-02-01" as "February 2026". */
export function monthText(value: string): string {
  return new Date(`${value.slice(0, 7)}-01T12:00:00Z`).toLocaleDateString("de-DE", { month: "long", year: "numeric", timeZone: "UTC" });
}
