/**
 * One workspace's holidays for a date span: German public holidays (when the workspace shows them)
 * plus the custom rows in workspace_holidays. A custom name on the same date wins.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { mergeHolidayLists, PUBLIC_HOLIDAY_NATIONWIDE, isPublicHolidayRegion, type Holiday } from "@/domain/public-holidays";
import { loadGermanPublicHolidays, type HolidaySource } from "./public-holidays";

export type HolidayPrefs = { enabled: boolean; region: string };

export type WorkspaceHoliday = Holiday & { kind: "statutory" | "custom" };

export async function readHolidayPrefs(db: SupabaseClient, workspaceId: string): Promise<HolidayPrefs> {
  const { data, error } = await db
    .from("workspaces")
    .select("public_holidays_enabled, public_holiday_region")
    .eq("id", workspaceId)
    .maybeSingle();
  if (error || !data) {
    if (error) console.error("Could not read public holiday settings", error.message);
    return { enabled: true, region: PUBLIC_HOLIDAY_NATIONWIDE };
  }
  const region = typeof data.public_holiday_region === "string" && isPublicHolidayRegion(data.public_holiday_region)
    ? data.public_holiday_region
    : PUBLIC_HOLIDAY_NATIONWIDE;
  return { enabled: data.public_holidays_enabled !== false, region };
}

/** The statutory list for the span, even when the workspace has hidden it. The settings card uses this. */
export async function loadPublicHolidayView(
  db: SupabaseClient,
  workspaceId: string,
  from: string,
  to: string,
): Promise<HolidayPrefs & { statutory: Holiday[]; source: HolidaySource }> {
  const prefs = await readHolidayPrefs(db, workspaceId);
  const loaded = await loadGermanPublicHolidays(prefs.region, from, to);
  return { ...prefs, statutory: loaded.holidays, source: loaded.source };
}

/** Holidays that close a day: statutory when enabled, then custom rows in the span. */
export async function loadWorkspaceHolidays(
  db: SupabaseClient,
  workspaceId: string,
  from: string,
  to: string,
): Promise<{ holidays: WorkspaceHoliday[]; prefs: HolidayPrefs; source: HolidaySource | null }> {
  const start = from <= to ? from : to;
  const end = from <= to ? to : from;
  const prefs = await readHolidayPrefs(db, workspaceId);
  const [customRes, statutory] = await Promise.all([
    db.from("workspace_holidays").select("holiday_on, name").eq("workspace_id", workspaceId).gte("holiday_on", start).lte("holiday_on", end),
    prefs.enabled ? loadGermanPublicHolidays(prefs.region, start, end) : Promise.resolve(null),
  ]);
  if (customRes.error) throw new Error(`workspace_holidays: ${customRes.error.message}`);
  const custom = (customRes.data ?? []).map((row) => ({
    date: String(row.holiday_on).slice(0, 10),
    name: String(row.name),
  }));
  return {
    holidays: mergeHolidayLists(statutory?.holidays ?? [], custom),
    prefs,
    source: statutory?.source ?? null,
  };
}
