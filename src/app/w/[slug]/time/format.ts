const MONTHS = [
  "Januar",
  "Februar",
  "März",
  "April",
  "Mai",
  "Juni",
  "Juli",
  "August",
  "September",
  "Oktober",
  "November",
  "Dezember",
];
const MONTHS_SHORT = ["Jan.", "Feb.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sep.", "Okt.", "Nov.", "Dez."];
const WEEKDAYS = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
const WEEKDAYS_SHORT = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

function parts(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return { y, m, d, dow: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}

export function weekdayShort(date: string): string {
  return WEEKDAYS_SHORT[parts(date).dow];
}

export function weekdayLong(date: string): string {
  return WEEKDAYS[parts(date).dow];
}

export function dayOfMonth(date: string): number {
  return parts(date).d;
}

/**
 * The week range. Same month: "14. - 20. Dezember 2026".
 * Another month: "28. Dezember bis 3. Januar 2026".
 * Another year: "8. Dezember 2026 bis 2. Januar 2027".
 */
export function rangeTitle(days: string[]): string {
  const a = parts(days[0]);
  const b = parts(days[days.length - 1]);
  if (a.m === b.m && a.y === b.y) return `${a.d}. - ${b.d}. ${MONTHS[a.m - 1]} ${a.y}`;
  if (a.y === b.y) return `${a.d}. ${MONTHS[a.m - 1]} bis ${b.d}. ${MONTHS[b.m - 1]} ${b.y}`;
  return `${a.d}. ${MONTHS[a.m - 1]} ${a.y} bis ${b.d}. ${MONTHS[b.m - 1]} ${b.y}`;
}

/** The same range with the month as a number: "14. - 20.12.2026", "28.12. bis 3.1.2026". */
export function rangeTitleCompact(days: string[]): string {
  const a = parts(days[0]);
  const b = parts(days[days.length - 1]);
  if (a.m === b.m && a.y === b.y) return `${a.d}. - ${b.d}.${a.m}.${a.y}`;
  if (a.y === b.y) return `${a.d}.${a.m}. bis ${b.d}.${b.m}.${b.y}`;
  return `${a.d}.${a.m}.${a.y} bis ${b.d}.${b.m}.${b.y}`;
}

/** "Donnerstag, 17. Dezember 2026". */
export function dayHeading(date: string): string {
  const p = parts(date);
  return `${WEEKDAYS[p.dow]}, ${p.d}. ${MONTHS[p.m - 1]} ${p.y}`;
}

/** "Donnerstag, 17.12.2026". */
export function dayHeadingCompact(date: string): string {
  const p = parts(date);
  return `${WEEKDAYS[p.dow]}, ${p.d}.${p.m}.${p.y}`;
}

/** "14.-20. Dez.", one line. The year appears when the week crosses into a new one. */
export function weekTitle(days: string[]): string {
  const a = parts(days[0]);
  const b = parts(days[days.length - 1]);
  if (a.m === b.m && a.y === b.y) return `${a.d}.-${b.d}. ${MONTHS_SHORT[a.m - 1]}`;
  const left = `${a.d}. ${MONTHS_SHORT[a.m - 1]}${a.y !== b.y ? ` ${a.y}` : ""}`;
  const right = `${b.d}. ${MONTHS_SHORT[b.m - 1]}${a.y !== b.y ? ` ${b.y}` : ""}`;
  return `${left}-${right}`;
}

/** "Montag, 30. November" */
export function dayTitle(date: string): string {
  const p = parts(date);
  return `${WEEKDAYS[p.dow]}, ${p.d}. ${MONTHS[p.m - 1]}`;
}

/** 540 -> "9:00"; 24h clock. */
export function clock(minutes: number): string {
  const total = ((minutes % 1440) + 1440) % 1440;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${h}:${String(m).padStart(2, "0")}`;
}

/** 9 -> "9:00"; 0 -> "0:00". */
export function hourLabel(h: number): string {
  return `${h}:00`;
}

/** 540 -> "09:00" for an <input type="time">. */
export function timeInputValue(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** "09:30" -> 570, or null. */
export function parseTimeInput(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** "Dezember 2026". */
export function monthTitle(date: string): string {
  const p = parts(date);
  return `${MONTHS[p.m - 1]} ${p.y}`;
}

/** "12.2026". */
export function monthTitleCompact(date: string): string {
  const p = parts(date);
  return `${p.m}.${p.y}`;
}

/** The first day of the month of `date` moved by `n` months ("2026-12-15", 1 is "2027-01-01"). */
export function addMonthsTo(date: string, n: number): string {
  const p = parts(date);
  const d = new Date(Date.UTC(p.y, p.m - 1 + n, 1));
  return d.toISOString().slice(0, 10);
}

/**
 * The days of a month view: whole weeks from the week that holds the 1st to the week that holds
 * the last day, starting on the workspace's week start (28 to 42 days).
 */
export function monthGrid(date: string, weekStartsOn: 0 | 1): string[] {
  const first = addMonthsTo(date, 0);
  const last = new Date(Date.parse(`${addMonthsTo(date, 1)}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const back = (parts(first).dow - weekStartsOn + 7) % 7;
  const start = Date.parse(`${first}T00:00:00Z`) - back * 86_400_000;
  const out: string[] = [];
  for (let t = start; ; t += 86_400_000) {
    const d = new Date(t).toISOString().slice(0, 10);
    out.push(d);
    if (d >= last && out.length % 7 === 0) break;
  }
  return out;
}
