"use server";

import { refresh } from "next/cache";
import { isPublicHolidayRegion } from "@/domain/public-holidays";
import { cleanName, context, dbMessage, fail, isDate, NO_PERMISSION, type Result } from "./act";

// Company holidays (migration 0033). Every member reads them; owners and admins change them.
// Writes go through the caller's own client, so row-level security decides.

export type HolidayRow = { date: string; name: string };

/** Adds one holiday. A date that already has a holiday is refused. Owner and admin. */
export async function addHoliday(slug: string, date: string, name: string): Promise<Result> {
  const c = await context(slug, "admin");
  if (!c.ok) return c;
  if (!isDate(date)) return fail("Enter a real date.");
  const clean = cleanName(name, "holiday name", 120);
  if (!clean.ok) return clean;
  const { error } = await c.ctx.db
    .from("workspace_holidays")
    .insert({ workspace_id: c.ctx.m.workspaceId, holiday_on: date, name: clean.value });
  if (error) return fail(dbMessage(error, "That date already has a holiday."));
  refresh();
  return { ok: true };
}

/** Removes the holiday on one date. Owner and admin. */
export async function removeHoliday(slug: string, date: string): Promise<Result> {
  const c = await context(slug, "admin");
  if (!c.ok) return c;
  if (!isDate(date)) return fail("Choose a holiday.");
  const { error } = await c.ctx.db.from("workspace_holidays").delete().eq("workspace_id", c.ctx.m.workspaceId).eq("holiday_on", date);
  if (error) return fail(dbMessage(error));
  refresh();
  return { ok: true };
}

/** Shows or hides the German public holidays and picks nationwide or one Bundesland. Owner and admin. */
export async function updatePublicHolidays(slug: string, input: { enabled: boolean; region: string }): Promise<Result> {
  const c = await context(slug, "admin");
  if (!c.ok) return c;
  if (typeof input?.enabled !== "boolean") return fail("Wähle, ob die gesetzlichen Feiertage gezeigt werden.");
  if (!isPublicHolidayRegion(input.region)) return fail("Wähle allgemeine Feiertage oder ein Bundesland.");
  const { data, error } = await c.ctx.db
    .from("workspaces")
    .update({ public_holidays_enabled: input.enabled, public_holiday_region: input.region })
    .eq("id", c.ctx.m.workspaceId)
    .select("id");
  if (error) return fail(dbMessage(error));
  if (!data?.length) return fail(NO_PERMISSION);
  refresh();
  return { ok: true };
}
