"use client";

import type { CSSProperties } from "react";
import { formatDuration } from "@/domain/duration";
import type { Suggestion } from "@/domain/gcal/suggest";
import { meetingLabel } from "@/domain/gcal/meeting";
import type { Labels } from "@/server/time-types";
import { Logo } from "@/ui/Logo";
import { Tooltip } from "@/ui/Tooltip";
import { IconCalendarEvent, IconCheck, IconClose } from "@/ui/icons";
import { MeetingMark } from "./MeetingMark";
import { projectColorStyle } from "@/ui/projectColors";
import { clock } from "../format";
import styles from "./calendar.module.css";

export type SuggestionActions = {
  /** Opens the panel for the suggestion beside `el`. */
  onOpen: (s: Suggestion, el: HTMLElement) => void;
  /** Logs a suggestion with a remembered assignment in one click. */
  onLog: (s: Suggestion) => void;
  /** "Not work": hides this one event. */
  onDismiss: (s: Suggestion) => void;
};

/** What the suggestion will log to, or null: "Search retainer, Client meetings". */
export function assignmentText(
  s: Suggestion,
  labels: Labels,
): { project: string; client: string; logo: string | null | undefined; task: string; color: number } | null {
  if (!s.rule) return null;
  const p = labels.projects[s.rule.projectId];
  return { project: p?.name ?? "Projekt", client: p?.clientName ?? "", logo: p?.clientLogoUrl, task: labels.tasks[s.rule.taskId] ?? "Tätigkeit", color: p?.color ?? 10 };
}

function accessibleName(s: Suggestion, labels: Labels): string {
  const a = assignmentText(s, labels);
  const when = s.start !== null && s.end !== null ? `${clock(s.start)} bis ${clock(s.end)}` : "ganztägig";
  const kind = s.meeting ? `, ${meetingLabel(s.meeting)}` : "";
  return `Termin ${s.title}${kind}, ${when}${s.tentative ? ", Einladung nicht angenommen" : ""}${a ? `, erfasst als ${a.project}, ${a.task}` : ", noch kein Projekt"}`;
}

function eventTip(s: Suggestion): string {
  return s.meeting ? `${s.title} (${meetingLabel(s.meeting)})` : s.title;
}

function EventMark({ s, assigned, color }: { s: Suggestion; assigned: boolean; color?: number }) {
  if (s.meeting) return <MeetingMark kind={s.meeting} />;
  if (assigned && color !== undefined) return <span className={styles.suggestionMarker} style={projectColorStyle(color)} aria-hidden="true" />;
  return <IconCalendarEvent size={12} aria-hidden="true" className={styles.suggestionGlyph} />;
}

/**
 * A calendar event that nothing is logged for, drawn as an outline at its time. A remembered
 * event has a check button that logs it in one click; the x hides it ("Not work"); the block
 * itself opens the panel. `narrow` is the thin strip drawn beside entries that overlap it.
 */
export function SuggestionBlock({
  s,
  labels,
  style,
  height,
  narrow,
  actions,
}: {
  s: Suggestion;
  labels: Labels;
  style: CSSProperties;
  height: number;
  narrow: boolean;
  actions: SuggestionActions;
}) {
  const a = assignmentText(s, labels);
  const name = accessibleName(s, labels);
  const size = height < 20 ? "xs" : height < 36 ? "sm" : undefined;

  if (narrow) {
    return (
      <div className={styles.suggestion} data-narrow="" data-remembered={a ? "" : undefined} data-tentative={s.tentative ? "" : undefined} style={style}>
        <Tooltip label={`${eventTip(s)}${a ? `\n${a.project}, ${a.task}` : ""}`} side="bottom" wrap>
          <button type="button" className={styles.suggestionOpen} aria-label={name} onClick={(e) => actions.onOpen(s, e.currentTarget)}>
            {s.meeting ? <MeetingMark kind={s.meeting} size={12} /> : a ? null : <IconCalendarEvent size={12} aria-hidden="true" />}
          </button>
        </Tooltip>
        {a ? (
          <Tooltip label={`Auf ${a.project}, ${a.task} erfassen`} side="bottom" wrap>
            <button type="button" className={styles.logButton} aria-label={`${s.title} auf ${a.project}, ${a.task} erfassen`} onClick={() => actions.onLog(s)}>
              <IconCheck size={12} strokeWidth={2.5} aria-hidden="true" />
            </button>
          </Tooltip>
        ) : null}
      </div>
    );
  }

  return (
    <div className={styles.suggestion} data-size={size} data-remembered={a ? "" : undefined} data-tentative={s.tentative ? "" : undefined} style={style}>
      <Tooltip label={eventTip(s)} side="bottom" wrap>
        <button
          type="button"
          className={styles.suggestionOpen}
          aria-label={name}
          onClick={(e) => actions.onOpen(s, e.currentTarget)}
        >
          <span className={styles.suggestionTop}>
            <EventMark s={s} assigned={Boolean(a)} color={a?.color} />
            <span className={styles.suggestionTitle}>{s.title}</span>
          </span>
          {size === undefined && (a || s.minutes !== null) ? (
            <span className={styles.suggestionMeta}>
              {a?.client ? <Logo name={a.client} src={a.logo} size={16} letter={false} /> : null}
              <span className={styles.suggestionMetaText}>
                {a ? a.project : ""}
                {a && s.minutes !== null ? ", " : ""}
                {s.minutes !== null ? formatDuration(s.minutes) : ""}
              </span>
            </span>
          ) : null}
        </button>
      </Tooltip>
      <span className={styles.suggestionActions}>
        <Tooltip label="Kein Arbeitstermin, ausblenden">
          <button type="button" className={styles.dismissButton} aria-label={`${s.title} ausblenden, kein Arbeitstermin`} onClick={() => actions.onDismiss(s)}>
            <IconClose size={12} aria-hidden="true" />
          </button>
        </Tooltip>
        {a ? (
          <Tooltip label={`${s.minutes !== null ? `${formatDuration(s.minutes)} ` : ""}auf ${a.project}, ${a.task} erfassen`} wrap>
            <button type="button" className={styles.logButton} aria-label={`${s.title} auf ${a.project}, ${a.task} erfassen`} onClick={() => actions.onLog(s)}>
              <IconCheck size={12} strokeWidth={2.5} aria-hidden="true" />
            </button>
          </Tooltip>
        ) : null}
      </span>
    </div>
  );
}

/** An all-day suggestion. The week grid does not reserve a row for it. */
export function SuggestionChip({ s, labels, actions }: { s: Suggestion; labels: Labels; actions: SuggestionActions }) {
  const a = assignmentText(s, labels);
  return (
    <div className={styles.suggestionChip}>
      <Tooltip label={eventTip(s)} side="bottom" wrap>
        <button
          type="button"
          className={styles.suggestionOpen}
          aria-label={accessibleName(s, labels)}
          onClick={(e) => actions.onOpen(s, e.currentTarget)}
        >
          <EventMark s={s} assigned={Boolean(a)} color={a?.color} />
          <span className={styles.suggestionTitle}>{s.title}</span>
        </button>
      </Tooltip>
      <Tooltip label="Kein Arbeitstermin, ausblenden">
        <button type="button" className={styles.dismissButton} aria-label={`${s.title} ausblenden, kein Arbeitstermin`} onClick={() => actions.onDismiss(s)}>
          <IconClose size={12} aria-hidden="true" />
        </button>
      </Tooltip>
    </div>
  );
}
