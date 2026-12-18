"use client";

import { formatDuration } from "@/domain/duration";
import type { ActivitySuggestionView } from "@/server/activity/actions";
import type { Labels, PickerProject } from "@/server/time-types";
import { Button } from "@/ui/Button";
import { IconButton } from "@/ui/IconButton";
import { IconCheck, IconClose, IconOpenToAll } from "@/ui/icons";
import { clock } from "../format";
import styles from "../calendar/calendar.module.css";
import banner from "./activity.module.css";

export function ActivityBanner({
  suggestions,
  segmentCount,
  trackedMinutes,
  day,
  labels,
  projects,
  aiBusy,
  logBusy,
  onSummarize,
  onLog,
  onLogReady,
  onDismiss,
  onOpen,
}: {
  suggestions: ActivitySuggestionView[];
  segmentCount: number;
  trackedMinutes: number;
  day: string;
  labels: Labels;
  projects: PickerProject[];
  aiBusy: boolean;
  logBusy?: boolean;
  onSummarize: () => void;
  onLog: (s: ActivitySuggestionView) => void;
  onLogReady: () => void;
  onDismiss: (s: ActivitySuggestionView) => void;
  onOpen: (s: ActivitySuggestionView, el: HTMLElement) => void;
}) {
  const dayRows = suggestions.filter((s) => s.date === day);
  if (segmentCount === 0 && dayRows.length === 0) return null;
  const readyCount = dayRows.filter((s) => s.projectId && s.taskId && projects.some((p) => p.id === s.projectId)).length;

  return (
    <section id="activity-review" className={banner.wrap} aria-label="Aus dem Browser">
      <div className={banner.head}>
        <div className={banner.title}>
          <IconOpenToAll size={14} aria-hidden="true" />
          <span>Aus dem Browser</span>
          <span className={banner.meta}>
            {segmentCount} Segmente · {formatDuration(trackedMinutes)}
          </span>
        </div>
        <div className={banner.actions}>
          {readyCount >= 2 ? (
            <Button type="button" variant="quiet" size="sm" disabled={logBusy} onClick={onLogReady}>
              {logBusy ? "Speichert…" : `Empfohlene übernehmen (${readyCount})`}
            </Button>
          ) : null}
          <Button type="button" variant="secondary" size="sm" disabled={aiBusy || segmentCount === 0} onClick={onSummarize}>
            {aiBusy ? "KI arbeitet…" : "Mit KI zusammenfassen"}
          </Button>
        </div>
      </div>
      {dayRows.length === 0 ? (
        <p className={banner.empty}>Noch keine Vorschläge für diesen Tag. Segmente sind da. Mit KI zusammenfassen oder Domain-Regeln in der Extension speichern.</p>
      ) : (
        <ul className={styles.dayGroupList}>
          {dayRows.map((s) => {
            const project = s.projectId ? labels.projects[s.projectId] : null;
            const taskName = s.taskId ? labels.tasks[s.taskId] : null;
            const ready = Boolean(s.projectId && s.taskId && projects.some((p) => p.id === s.projectId));
            return (
              <li key={s.key} className={styles.dayRow}>
                <span className={styles.dayRowMarker} aria-hidden="true" />
                <button type="button" className={styles.dayRowOpen} onClick={(e) => onOpen(s, e.currentTarget.closest("li") ?? e.currentTarget)}>
                  <span className={styles.dayRowTitle}>
                    <span>{s.title || s.host}</span>
                    {s.origin === "ai" ? <span className={banner.badge}>KI</span> : null}
                  </span>
                  <span className={styles.dayRowMeta}>
                    {project && taskName ? (
                      <span>
                        {project.name}, {taskName}
                      </span>
                    ) : (
                      <span>Projekt wählen · {s.host}</span>
                    )}
                  </span>
                </button>
                <span className={styles.dayRowTime}>
                  {clock(s.start)} bis {clock(s.end)}
                </span>
                <span className={styles.dayRowDuration}>{formatDuration(s.minutes)}</span>
                <span className={styles.dayRowActions}>
                  <IconButton label={`${s.title} verwerfen`} icon={<IconClose size={14} aria-hidden="true" />} onClick={() => onDismiss(s)} />
                  {ready ? (
                    <IconButton label={`${s.title} erfassen`} icon={<IconCheck size={14} strokeWidth={2.5} aria-hidden="true" />} onClick={() => onLog(s)} />
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
