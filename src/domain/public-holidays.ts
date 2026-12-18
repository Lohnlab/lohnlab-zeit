/**
 * German public holidays.
 *
 * The app loads them from the OpenHolidays API (https://www.openholidaysapi.org/), which publishes
 * each Bundesland for coming years. This file is the offline copy of the same rules, used when the
 * API cannot be reached, and the list of regions the settings can pick.
 *
 * DE is the nationwide set. A state code is those days plus the days that apply in that state.
 * Bayern includes Friedensfest and Mariä Himmelfahrt, which the API lists for DE-BY even though
 * they do not apply in every Bavarian municipality. Brandenburg includes Easter Sunday and Whit Sunday.
 */
import { addDays } from "./zoned";

export type Holiday = { date: string; name: string };

export const PUBLIC_HOLIDAY_NATIONWIDE = "DE";

/** Nationwide first, then the states by German name. */
export const PUBLIC_HOLIDAY_REGIONS: { code: string; label: string }[] = [
  { code: "DE", label: "Allgemeine Feiertage" },
  { code: "DE-BW", label: "Baden-Württemberg" },
  { code: "DE-BY", label: "Bayern" },
  { code: "DE-BE", label: "Berlin" },
  { code: "DE-BB", label: "Brandenburg" },
  { code: "DE-HB", label: "Bremen" },
  { code: "DE-HH", label: "Hamburg" },
  { code: "DE-HE", label: "Hessen" },
  { code: "DE-MV", label: "Mecklenburg-Vorpommern" },
  { code: "DE-NI", label: "Niedersachsen" },
  { code: "DE-NW", label: "Nordrhein-Westfalen" },
  { code: "DE-RP", label: "Rheinland-Pfalz" },
  { code: "DE-SL", label: "Saarland" },
  { code: "DE-SN", label: "Sachsen" },
  { code: "DE-ST", label: "Sachsen-Anhalt" },
  { code: "DE-SH", label: "Schleswig-Holstein" },
  { code: "DE-TH", label: "Thüringen" },
];

const REGION_CODES = new Set(PUBLIC_HOLIDAY_REGIONS.map((r) => r.code));

export function isPublicHolidayRegion(code: string): boolean {
  return REGION_CODES.has(code);
}

export function publicHolidayRegionLabel(code: string): string {
  return PUBLIC_HOLIDAY_REGIONS.find((r) => r.code === code)?.label ?? "Allgemeine Feiertage";
}

function iso(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** 0 = Sunday ... 6 = Saturday, in UTC so the date string does not shift. */
function dow(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Easter Sunday, Anonymous Gregorian algorithm. */
function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(year, month, day);
}

/** Wednesday before 23 November. If the 23rd is a Wednesday, the holiday is the Wednesday before. */
function bussUndBettag(year: number): string {
  const nov23 = iso(year, 11, 23);
  const back = (dow(nov23) - 3 + 7) % 7;
  return addDays(nov23, back === 0 ? -7 : -back);
}

type Rule = {
  name: string;
  date: (year: number) => string;
  /** Empty: nationwide. Otherwise the state codes that observe the day. */
  states: string[];
};

const RULES: Rule[] = [
  { name: "Neujahr", date: (y) => iso(y, 1, 1), states: [] },
  { name: "Heilige Drei Könige", date: (y) => iso(y, 1, 6), states: ["DE-BW", "DE-BY", "DE-ST"] },
  { name: "Internationaler Frauentag", date: (y) => iso(y, 3, 8), states: ["DE-BE", "DE-MV"] },
  { name: "Karfreitag", date: (y) => addDays(easterSunday(y), -2), states: [] },
  { name: "Ostersonntag", date: (y) => easterSunday(y), states: ["DE-BB"] },
  { name: "Ostermontag", date: (y) => addDays(easterSunday(y), 1), states: [] },
  { name: "Tag der Arbeit", date: (y) => iso(y, 5, 1), states: [] },
  { name: "Christi Himmelfahrt", date: (y) => addDays(easterSunday(y), 39), states: [] },
  { name: "Pfingstsonntag", date: (y) => addDays(easterSunday(y), 49), states: ["DE-BB"] },
  { name: "Pfingstmontag", date: (y) => addDays(easterSunday(y), 50), states: [] },
  { name: "Fronleichnam", date: (y) => addDays(easterSunday(y), 60), states: ["DE-BW", "DE-BY", "DE-HE", "DE-NW", "DE-RP", "DE-SL"] },
  { name: "Friedensfest", date: (y) => iso(y, 8, 8), states: ["DE-BY"] },
  { name: "Mariä Himmelfahrt", date: (y) => iso(y, 8, 15), states: ["DE-BY", "DE-SL"] },
  { name: "Weltkindertag", date: (y) => iso(y, 9, 20), states: ["DE-TH"] },
  { name: "Tag der Deutschen Einheit", date: (y) => iso(y, 10, 3), states: [] },
  { name: "Reformationstag", date: (y) => iso(y, 10, 31), states: ["DE-BB", "DE-HB", "DE-HH", "DE-MV", "DE-NI", "DE-SH", "DE-SN", "DE-ST", "DE-TH"] },
  { name: "Allerheiligen", date: (y) => iso(y, 11, 1), states: ["DE-BW", "DE-BY", "DE-NW", "DE-RP", "DE-SL"] },
  { name: "Buß- und Bettag", date: bussUndBettag, states: ["DE-SN"] },
  { name: "1. Weihnachtsfeiertag", date: (y) => iso(y, 12, 25), states: [] },
  { name: "2. Weihnachtsfeiertag", date: (y) => iso(y, 12, 26), states: [] },
];

/** Nationwide holidays, or nationwide plus one state's holidays. Unknown codes fall back to nationwide. */
export function germanPublicHolidays(year: number, region: string): Holiday[] {
  const code = isPublicHolidayRegion(region) ? region : PUBLIC_HOLIDAY_NATIONWIDE;
  return RULES.filter((rule) => rule.states.length === 0 || (code !== PUBLIC_HOLIDAY_NATIONWIDE && rule.states.includes(code)))
    .map((rule) => ({ date: rule.date(year), name: rule.name }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Holidays whose date falls in the inclusive ISO span. `from` may be after `to`. */
export function germanPublicHolidaysBetween(from: string, to: string, region: string): Holiday[] {
  const start = from <= to ? from : to;
  const end = from <= to ? to : from;
  const first = Number(start.slice(0, 4));
  const last = Number(end.slice(0, 4));
  if (!Number.isInteger(first) || !Number.isInteger(last)) return [];
  const out: Holiday[] = [];
  for (let year = first; year <= last; year++) {
    for (const holiday of germanPublicHolidays(year, region)) {
      if (holiday.date >= start && holiday.date <= end) out.push(holiday);
    }
  }
  return out;
}

type OpenName = { language?: string; text?: string };

/**
 * Reads an OpenHolidays PublicHolidays payload. Nationwide requests keep only nationwide days.
 * A state request keeps every public day the API returned (the call already asked for that state).
 * Returns null when the payload is not a list of holidays.
 */
export function parseOpenHolidays(body: unknown, region: string): Holiday[] | null {
  if (!Array.isArray(body)) return null;
  const nationwideOnly = !isPublicHolidayRegion(region) || region === PUBLIC_HOLIDAY_NATIONWIDE;
  const out: Holiday[] = [];
  for (const row of body) {
    if (!row || typeof row !== "object") return null;
    const record = row as { type?: unknown; startDate?: unknown; endDate?: unknown; nationwide?: unknown; name?: unknown };
    if (record.type !== "Public") continue;
    if (nationwideOnly && record.nationwide !== true) continue;
    if (typeof record.startDate !== "string" || typeof record.endDate !== "string") return null;
    if (!Array.isArray(record.name)) return null;
    const names = record.name as OpenName[];
    const german = names.find((n) => n?.language === "DE")?.text;
    const text = german ?? names[0]?.text;
    if (typeof text !== "string" || text.length === 0) return null;
    let date = record.startDate;
    const end = record.endDate;
    if (date > end) return null;
    while (date <= end) {
      out.push({ date, name: text });
      if (date === end) break;
      const next = addDays(date, 1);
      if (next === date) return null;
      date = next;
    }
  }
  out.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, "de"));
  const seen = new Set<string>();
  return out.filter((holiday) => {
    if (seen.has(holiday.date)) return false;
    seen.add(holiday.date);
    return true;
  });
}

/** Custom names replace a statutory holiday on the same date. */
export function mergeHolidayLists(statutory: Holiday[], custom: Holiday[]): (Holiday & { kind: "statutory" | "custom" })[] {
  const map = new Map<string, Holiday & { kind: "statutory" | "custom" }>();
  for (const holiday of statutory) map.set(holiday.date, { ...holiday, kind: "statutory" });
  for (const holiday of custom) map.set(holiday.date, { ...holiday, kind: "custom" });
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}
