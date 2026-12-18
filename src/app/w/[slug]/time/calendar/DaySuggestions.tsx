"use client";

import { formatDuration } from "@/domain/duration";
import type { Suggestion } from "@/domain/gcal/suggest";
import type { Labels } from "@/server/time-types";
import { Logo } from "@/ui/Logo";
import { Tooltip } from "@/ui/Tooltip";
import { IconCalendarEvent, IconCheck, IconClose } from "@/ui/icons";
import { projectColorStyle } from "@/ui/projectColors";
import { clock } from "../format";
import { MeetingMark } from "./MeetingMark";
import { assignmentText, type SuggestionActions } from "./SuggestionBlock";
import styles from "./calendar.module.css";

/** The selected day's calendar events with nothing logged, under the day's entries. */
export function DaySuggestions({ date, suggestions, labels, actions }: { date: string; suggestions: Suggestion[]; labels: Labels; actions: SuggestionActions }) {
  const rows = suggestions.filter((s) => s.date === date);
  if (rows.length === 0) return null;
  return (
    <section className={styles.dayGroup} aria-label="Aus dem Kalender">
      <h2 className={styles.dayGroupHead}>
        <IconCalendarEvent size={14} aria-hidden="true" />
        Aus dem Kalender
      </h2>
      <ul className={styles.dayGroupList}>
        {rows.map((s) => {
          const a = assignmentText(s, labels);
          return (
            <li key={s.key} className={styles.dayRow} data-remembered={a ? "" : undefined}>
              <span className={styles.dayRowMarker} style={a ? projectColorStyle(a.color) : undefined} aria-hidden="true" />
              <button type="button" className={styles.dayRowOpen} onClick={(e) => actions.onOpen(s, e.currentTarget.closest("li") ?? e.currentTarget)}>
                <span className={styles.dayRowTitle}>
                  {s.meeting ? <MeetingMark kind={s.meeting} /> : null}
                  <span>{s.title}</span>
                </span>
                <span className={styles.dayRowMeta}>
                  {a ? (
                    <>
                      {a.client ? <Logo name={a.client} src={a.logo} size={16} /> : null}
                      <span>
                        {a.project}, {a.task}
                      </span>
                    </>
                  ) : (
                    <span>{s.tentative ? "Einladung nicht angenommen. Wähl ein Projekt." : "Wähl ein Projekt."}</span>
                  )}
                </span>
              </button>
              <span className={styles.dayRowTime}>{s.start !== null && s.end !== null ? `${clock(s.start)} bis ${clock(s.end)}` : "Ganztägig"}</span>
              <span className={styles.dayRowDuration}>{s.minutes !== null ? formatDuration(s.minutes) : ""}</span>
              <span className={styles.dayRowActions}>
                <Tooltip label="Kein Arbeitstermin, ausblenden">
                  <button type="button" className={styles.dismissButton} aria-label={`${s.title} ausblenden, kein Arbeitstermin`} onClick={() => actions.onDismiss(s)}>
                    <IconClose size={14} aria-hidden="true" />
                  </button>
                </Tooltip>
                {a ? (
                  <Tooltip label={`Auf ${a.project}, ${a.task} erfassen`} wrap>
                    <button type="button" className={styles.logButton} aria-label={`${s.title} auf ${a.project}, ${a.task} erfassen`} onClick={() => actions.onLog(s)}>
                      <IconCheck size={14} strokeWidth={2.5} aria-hidden="true" />
                    </button>
                  </Tooltip>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
