// The timesheet reminder's words. Plain and literal: hours logged against capacity, the days with
// no time, a link to the week, and how to turn it off. The subject holds only numbers; the
// workspace name (chosen by its owner) sits on a labeled line in the body, cleaned like the
// invitation's names. No "server-only" import, so tests run it.

import { formatHours } from "@/domain/money";
import { plainHtml } from "@/server/email/send";
import { cleanEmailName } from "@/server/invitations/email";

export type ReminderInput = {
  workspaceName: string;
  weekStart: string;
  loggedMinutes: number;
  capacityMinutes: number;
  missingDays: string[];
  /** Absolute link to the week on the Time screen. */
  link: string;
};

const day = (d: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("de-DE", { timeZone: "UTC", ...opts });

function list(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} und ${items.at(-1)}`;
}

/** Absolute link to a week on the Time screen. */
export function weekLink(origin: string, slug: string, weekStart: string): string {
  return `${origin.replace(/\/+$/, "")}/w/${slug}/time?view=week&date=${weekStart}`;
}

export function reminderEmail(r: ReminderInput): { subject: string; text: string; html: string } {
  const logged = formatHours(r.loggedMinutes);
  const capacity = formatHours(r.capacityMinutes);
  const subject = `Deine Zeiten diese Woche: ${logged} von ${capacity} Stunden`;
  const end = new Date(Date.parse(`${r.weekStart}T00:00:00Z`) + 6 * 86_400_000).toISOString().slice(0, 10);
  const lines = [
    `Du hast ${logged} von ${capacity} Stunden in der Woche vom ${day(r.weekStart, { day: "numeric", month: "long" })} bis ${day(end, { day: "numeric", month: "long" })} erfasst. Die Kapazität lässt Feiertage und Abwesenheit außen vor.`,
    `Workspace: ${cleanEmailName(r.workspaceName) || "(ohne Namen)"}`,
  ];
  if (r.missingDays.length) {
    lines.push(
      `Tage ohne Zeit: ${list(r.missingDays.map((d) => day(d, { weekday: "long", day: "numeric", month: "long" })))}.`,
    );
  }
  const tail = "Um diese Erinnerungen zu beenden, schalte den Zeitenerinnerer im Kontomenü aus.";
  const text = [...lines, "", `Woche öffnen: ${r.link}`, "", tail, ""].join("\n");
  return { subject, text, html: plainHtml(lines, { href: r.link, label: "Woche öffnen" }, [tail]) };
}
