/**
 * Capacity with holidays taken out. A holiday removes a person's capacity on that date only when
 * the date is one of their working days (capacityOn > 0), so a holiday on a Saturday changes nothing.
 * The German public-holiday calendar lives in src/domain/public-holidays.ts.
 */
import { capacityOn } from "./calendar";
import { addDays } from "./zoned";

export type Holiday = { date: string; name: string };

/**
 * What the calendar says at the top. Days in `visible` that are holidays, or, when that stretch
 * has none, the next holiday after it. `visible` is a list of ISO dates, in any order.
 */
export function holidaysForNotice(
  holidays: Record<string, string>,
  visible: readonly string[],
): { next: boolean; items: Holiday[] } | null {
  if (visible.length === 0) return null;
  const inView = visible
    .filter((date) => holidays[date])
    .map((date) => ({ date, name: holidays[date] }))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (inView.length > 0) return { next: false, items: inView };
  const last = [...visible].sort().at(-1)!;
  const upcoming = Object.keys(holidays)
    .filter((date) => date > last)
    .sort();
  const date = upcoming[0];
  if (!date) return null;
  return { next: true, items: [{ date, name: holidays[date] }] };
}

/**
 * Capacity minutes that holidays remove for one person over a span: the person's capacity on
 * each distinct holiday date from `from` to `to`, stopping the day before `archivedOn`.
 */
export function holidayMinutes(
  weeklyMinutes: number,
  span: { from: string; to: string },
  archivedOn: string | null,
  holidayDates: Iterable<string>,
): number {
  const last = archivedOn === null || span.to < addDays(archivedOn, -1) ? span.to : addDays(archivedOn, -1);
  let total = 0;
  for (const date of new Set(holidayDates)) {
    if (date >= span.from && date <= last) total += capacityOn(date, weeklyMinutes);
  }
  return total;
}

/**
 * Base capacity minus holidays on working days minus time off, never below 0. Time off logged on
 * a holiday is not taken out twice: `timeOffOnHolidaysMinutes` (time off entries dated on a
 * holiday) is subtracted from time off, up to the holiday minutes.
 * The holidays variant of availableMinutes in src/domain/reports/capacity.ts.
 */
export function availableMinutesWithHolidays(
  baseMinutes: number,
  timeOffMinutes: number,
  holidayMins: number,
  timeOffOnHolidaysMinutes = 0,
): number {
  const overlap = Math.min(Math.max(0, timeOffOnHolidaysMinutes), holidayMins);
  return Math.max(0, baseMinutes - holidayMins - (timeOffMinutes - overlap));
}
