import type { Metadata } from "next";
import { weekOf, todayIn } from "@/domain/week";
import { isIsoDate } from "@/domain/zoned";
import { requireMember } from "@/lib/session";
import { createServerSupabase } from "@/lib/supabase/server";
import { loadEntries, loadPeople, loadPicker, loadWorkspace } from "@/server/time-data";
import { getCalendarData } from "@/server/calendar/actions";
import { anyCalendarEnabled } from "@/server/calendar/config";
import { readModules } from "@/server/invoicing/context";
import { listExpenseCategories } from "@/server/invoicing/settings";
import { loadWorkspaceHolidays } from "@/server/holiday-calendar";
import { monthGrid } from "./format";
import { TimeScreen, type View } from "./TimeScreen";

export const metadata: Metadata = { title: "Zeit" };

// Reads the session, the workspace slug and the query string, so the page renders per request.
export const instant = false;

export default async function TimePage({ params, searchParams }: PageProps<"/w/[slug]/time">) {
  const { slug } = await params;
  const query = await searchParams;
  const membership = await requireMember(slug);
  const supabase = await createServerSupabase();
  const workspace = await loadWorkspace(supabase, membership.workspaceId);

  const today = todayIn(workspace.timezone);
  const weekParam = typeof query.week === "string" ? query.week : "";
  const date = isIsoDate(weekParam) ? weekParam : today;
  const view: View | null = query.view === "day" || query.view === "work" || query.view === "week" || query.view === "month" ? query.view : null;

  const people = await loadPeople(supabase, workspace.id);
  const canPickPerson = membership.role !== "member";
  const personParam = typeof query.person === "string" ? query.person : "";
  const personId =
    canPickPerson && people.some((p) => p.id === personParam) ? personParam : membership.memberId;

  const days = view === "month" ? monthGrid(date, workspace.weekStartsOn) : weekOf(date, workspace.weekStartsOn);
  // The viewer's own cached calendar events for the week; the screen asks Google for changes after it loads.
  const [entries, picker, calendar] = await Promise.all([
    loadEntries(supabase, workspace, personId, days[0], days[days.length - 1]),
    loadPicker(supabase, workspace.id, personId, membership),
    anyCalendarEnabled() ? getCalendarData(slug, days[0], days[days.length - 1], "none") : Promise.resolve(null),
  ]);
  // Public holidays plus the workspace's own days, wide enough that moving the calendar stays filled.
  const holidayYear = Number(date.slice(0, 4));
  const todayYear = Number(today.slice(0, 4));
  const holidayFrom = `${Math.min(holidayYear, todayYear) - 1}-01-01`;
  const holidayTo = `${Math.max(holidayYear, todayYear) + 5}-12-31`;
  let holidays: Record<string, string> = {};
  try {
    const loaded = await loadWorkspaceHolidays(supabase, workspace.id, holidayFrom, holidayTo);
    holidays = Object.fromEntries(loaded.holidays.map((h) => [h.date, h.name]));
  } catch (error) {
    console.error("Could not read holidays", error instanceof Error ? error.message : error);
  }

  // Add expense for the day, while the Expenses module is on.
  const modules = await readModules(supabase, workspace.id);
  const expenseCategories = modules.expenses
    ? await listExpenseCategories({ db: supabase, workspaceId: workspace.id, memberId: membership.memberId, role: membership.role })
    : null;

  const visiblePeople = canPickPerson ? people : people.filter((p) => p.id === membership.memberId);

  return (
    <TimeScreen
      slug={slug}
      timezone={workspace.timezone}
      weekStartsOn={workspace.weekStartsOn}
      notesRequired={workspace.notesRequired}
      today={today}
      viewerId={membership.memberId}
      people={visiblePeople}
      canPickPerson={canPickPerson}
      initial={{ date, view, personId, entries, picker }}
      holidays={holidays}
      invoicesOn={modules.invoices}
      expenses={expenseCategories ? { categories: expenseCategories, canSetBillableAll: membership.role === "owner" || membership.role === "admin" } : null}
      calendar={calendar === null ? null : calendar.ok ? calendar.data : { status: "disconnected", email: null, lastSyncedAt: null, error: null, events: [], rules: [], prefs: { includeAllDay: false, includeFree: false, titleAsNote: true }, clientDomains: {} }}
    />
  );
}
