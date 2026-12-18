/**
 * German public holidays from the OpenHolidays API, cached for a day.
 * A failed or incomplete answer falls back to the calculated set in src/domain/public-holidays.ts,
 * so the calendar still has the days when the API is down. Future years come from the same call:
 * the API computes them, and the fallback does too.
 */
import {
  germanPublicHolidaysBetween,
  isPublicHolidayRegion,
  parseOpenHolidays,
  PUBLIC_HOLIDAY_NATIONWIDE,
  type Holiday,
} from "@/domain/public-holidays";

const ENDPOINT = "https://openholidaysapi.org/PublicHolidays";
const memory = new Map<string, { expires: number; holidays: Holiday[] }>();
const DAY_MS = 86_400_000;

export type HolidaySource = "openholidays" | "calculated";

function ordered(from: string, to: string): { from: string; to: string } {
  return from <= to ? { from, to } : { from: to, to: from };
}

/** Public holidays in the inclusive span for nationwide (`DE`) or one state (`DE-HE` and the rest). */
export async function loadGermanPublicHolidays(region: string, from: string, to: string): Promise<{ holidays: Holiday[]; source: HolidaySource }> {
  const code = isPublicHolidayRegion(region) ? region : PUBLIC_HOLIDAY_NATIONWIDE;
  const span = ordered(from, to);
  const key = `${code}:${span.from}:${span.to}`;
  const hit = memory.get(key);
  if (hit && hit.expires > Date.now()) return { holidays: hit.holidays, source: "openholidays" };

  const calculated = germanPublicHolidaysBetween(span.from, span.to, code);
  try {
    const url = new URL(ENDPOINT);
    url.searchParams.set("countryIsoCode", "DE");
    url.searchParams.set("languageIsoCode", "DE");
    url.searchParams.set("validFrom", span.from);
    url.searchParams.set("validTo", span.to);
    if (code !== PUBLIC_HOLIDAY_NATIONWIDE) url.searchParams.set("subdivisionCode", code);
    const res = await fetch(url, { next: { revalidate: 86_400 }, signal: AbortSignal.timeout(4_000) });
    if (!res.ok) return { holidays: calculated, source: "calculated" };
    const parsed = parseOpenHolidays(await res.json(), code);
    // A short span can legitimately be empty. A long span that is much thinner than the legal set is not.
    if (!parsed || parsed.length + 2 < calculated.length) return { holidays: calculated, source: "calculated" };
    memory.set(key, { expires: Date.now() + DAY_MS, holidays: parsed });
    return { holidays: parsed, source: "openholidays" };
  } catch {
    return { holidays: calculated, source: "calculated" };
  }
}
