import { DAY_MINUTES, formatDuration } from "../domain/duration";
import { isIsoDate } from "../domain/zoned";
import type { SaveEntryInput } from "./time-types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const NOTE_MAX = 2000;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

export type CleanEntry = {
  id?: string;
  memberId: string;
  projectId: string | null;
  taskId: string | null;
  entryDate: string;
  minutes: number;
  note: string;
  startsAt: string | null;
  endsAt: string | null;
};

function isBlankId(value: unknown): boolean {
  return value === null || value === undefined || value === "";
}

/**
 * Project and task must both be set or both be empty. A project without a task (or the reverse)
 * is refused.
 */
export function cleanProjectTaskPair(
  projectId: unknown,
  taskId: unknown,
): { ok: true; projectId: string | null; taskId: string | null } | { ok: false; error: string } {
  const hasProject = isUuid(projectId);
  const hasTask = isUuid(taskId);
  if (hasProject && hasTask) return { ok: true, projectId, taskId };
  if (isBlankId(projectId) && isBlankId(taskId)) return { ok: true, projectId: null, taskId: null };
  if (hasProject && !hasTask) return { ok: false, error: "Wähl eine Tätigkeit." };
  if (!hasProject && hasTask) return { ok: false, error: "Wähl ein Projekt." };
  if (!isBlankId(projectId) && !hasProject) return { ok: false, error: "Wähl ein Projekt." };
  if (!isBlankId(taskId) && !hasTask) return { ok: false, error: "Wähl eine Tätigkeit." };
  return { ok: false, error: "Wähl ein Projekt." };
}

/**
 * Checks a saveEntry input from the browser. Returns the cleaned input or a plain-language error.
 * `maxMinutes` is DAY_MINUTES except when the caller has checked that the entry being updated is
 * an imported entry over one day (see maxMinutesFor in domain/duration).
 */
export function validateEntryInput(
  input: SaveEntryInput,
  notesRequired: boolean,
  maxMinutes: number = DAY_MINUTES,
): { ok: true; entry: CleanEntry } | { ok: false; error: string } {
  if (!input || typeof input !== "object") return { ok: false, error: "The entry is incomplete." };
  if (input.id !== undefined && !isUuid(input.id)) return { ok: false, error: "That entry was not found." };
  if (!isUuid(input.memberId)) return { ok: false, error: "Choose a person." };
  const pair = cleanProjectTaskPair(input.projectId, input.taskId);
  if (!pair.ok) return pair;
  if (typeof input.entryDate !== "string" || !isIsoDate(input.entryDate)) {
    return { ok: false, error: "Enter a real date." };
  }
  if (!Number.isInteger(input.minutes) || input.minutes < 1 || input.minutes > maxMinutes) {
    return { ok: false, error: `Enter a duration from 0:01 to ${formatDuration(maxMinutes)}.` };
  }
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length > NOTE_MAX) return { ok: false, error: `Keep the note under ${NOTE_MAX} characters.` };
  if (notesRequired && note === "") return { ok: false, error: "Add a note. This workspace requires one." };

  const hasStart = input.startsAt !== undefined && input.startsAt !== null && input.startsAt !== "";
  const hasEnd = input.endsAt !== undefined && input.endsAt !== null && input.endsAt !== "";
  if (hasStart !== hasEnd) return { ok: false, error: "Enter both a start and an end time, or neither." };
  let startsAt: string | null = null;
  let endsAt: string | null = null;
  if (hasStart && hasEnd) {
    const s = Date.parse(String(input.startsAt));
    const e = Date.parse(String(input.endsAt));
    if (!Number.isFinite(s) || !Number.isFinite(e)) return { ok: false, error: "Enter a real start time." };
    if (e <= s) return { ok: false, error: "The end time must be after the start time." };
    if ((e - s) / 60_000 !== input.minutes) {
      return { ok: false, error: "The duration must match the start and end times." };
    }
    startsAt = new Date(s).toISOString();
    endsAt = new Date(e).toISOString();
  }

  return {
    ok: true,
    entry: {
      id: input.id,
      memberId: input.memberId,
      projectId: pair.projectId,
      taskId: pair.taskId,
      entryDate: input.entryDate,
      minutes: input.minutes,
      note,
      startsAt,
      endsAt,
    },
  };
}

/** Turns a database error into a sentence for the person. */
export function friendlyDbError(error: { message?: string; code?: string } | null, fallback: string): string {
  if (!error) return fallback;
  // The public demo (migration 0057) refuses every write with this message.
  if (error.message === "Die Demo ist schreibgeschützt." || error.message === "The demo is read-only.") return error.message === "The demo is read-only." ? "Die Demo ist schreibgeschützt." : error.message;
  if (error.message === "month_locked") return "This month is closed.";
  if (error.message === "project_archived") return "This project is archived. Choose another project.";
  if (error.code === "42501" || /row-level security/i.test(error.message ?? "")) {
    return "You do not have access to that project.";
  }
  if (error.code === "23503") return "That project, task or person is not in this workspace.";
  return fallback;
}
