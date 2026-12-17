// Dates as the list screens write them: relative for the "Last entry" columns, with the exact date
// for the tooltip. Dates are YYYY-MM-DD in the workspace's calendar.

const DAY = 86_400_000;

function utc(date: string): number {
  return Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
}

/** Whole days from `date` to `today`; negative for a future date. */
export function daysBetween(date: string, today: string): number {
  return Math.round((utc(today) - utc(date)) / DAY);
}

/** „Heute“, „Gestern“, „vor 3 Tagen“, „vor 2 Wochen“ usw. */
export function relativeDay(date: string, today: string): string {
  const d = daysBetween(date, today);
  if (d === 0) return "Heute";
  if (d === 1) return "Gestern";
  if (d === -1) return "Morgen";
  if (d < 0) return `In ${-d} Tagen`;
  if (d < 14) return `vor ${d} Tagen`;
  if (d < 60) return `vor ${Math.floor(d / 7)} Wochen`;
  if (d < 730) return `vor ${Math.floor(d / 30.44)} Monaten`;
  return `vor ${Math.floor(d / 365.25)} Jahren`;
}

/** "Monday, November 30, 2026". */
export function longDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("de-DE", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}
