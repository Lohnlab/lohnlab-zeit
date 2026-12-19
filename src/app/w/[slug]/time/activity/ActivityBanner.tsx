"use client";

import { useSyncExternalStore } from "react";
import { formatDuration } from "@/domain/duration";
import type { ActivitySuggestionView } from "@/server/activity/actions";
import type { Labels, PickerProject } from "@/server/time-types";
import { Button } from "@/ui/Button";
import { IconButton } from "@/ui/IconButton";
import { IconCheck, IconClose, IconOpenToAll } from "@/ui/icons";
import { clock } from "../format";
import styles from "../calendar/calendar.module.css";
import banner from "./activity.module.css";
import { activitySourceLabel, rawSuggestionMinutes } from "./source";

const HIDE_KEY = "lohnlab.zeit.activityBanner";

type HideState = { day: string; count: number };

function readHidden(slug: string): HideState | null {
  try {
    const raw = window.localStorage.getItem(`${HIDE_KEY}.${slug}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as HideState;
    if (!parsed?.day || typeof parsed.count !== "number") return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeHidden(slug: string, value: HideState | null) {
  try {
    if (!value) window.localStorage.removeItem(`${HIDE_KEY}.${slug}`);
    else window.localStorage.setItem(`${HIDE_KEY}.${slug}`, JSON.stringify(value));
    window.dispatchEvent(new Event("lohnlab-activity-banner"));
  } catch {
    /* private mode */
  }
}

function subscribeHidden(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener("lohnlab-activity-banner", onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener("lohnlab-activity-banner", onStoreChange);
  };
}

export function ActivityBanner({
  slug,
  suggestions,
  segmentCount,
  trackedMinutes,
  clients,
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
  slug: string;
  suggestions: ActivitySuggestionView[];
  segmentCount: number;
  trackedMinutes: number;
  clients: string[];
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
  const source = activitySourceLabel(clients);
  const hidden = useSyncExternalStore(
    subscribeHidden,
    () => {
      const stored = readHidden(slug);
      return Boolean(stored && stored.day === day && stored.count >= segmentCount && segmentCount > 0);
    },
    () => false,
  );

  if (segmentCount === 0 && dayRows.length === 0) return null;
  const readyCount = dayRows.filter((s) => s.projectId && s.taskId && projects.some((p) => p.id === s.projectId)).length;

  if (hidden) {
    return (
      <button
        type="button"
        className={banner.restore}
        onClick={() => {
          writeHidden(slug, null);
        }}
      >
        {source} wieder einblenden · {segmentCount} Segmente
      </button>
    );
  }

  return (
    <section id="activity-review" className={banner.wrap} aria-label={source}>
      <div className={banner.head}>
        <div className={banner.title}>
          <IconOpenToAll size={14} aria-hidden="true" />
          <span>{source}</span>
          <span className={banner.meta}>
            {segmentCount} Segmente · {formatDuration(trackedMinutes)} heute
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
          <IconButton
            label="Aktivität ausblenden"
            icon={<IconClose size={14} aria-hidden="true" />}
            onClick={() => {
              writeHidden(slug, { day, count: segmentCount });
            }}
          />
        </div>
      </div>
      {dayRows.length === 0 ? (
        <p className={banner.empty}>Noch keine Vorschläge für diesen Tag. Die Segmente sind erfasst. Mit KI zusammenfassen.</p>
      ) : (
        <ul className={`${styles.dayGroupList} ${banner.list}`}>
          {dayRows.map((s) => {
            const project = s.projectId ? labels.projects[s.projectId] : null;
            const taskName = s.taskId ? labels.tasks[s.taskId] : null;
            const ready = Boolean(s.projectId && s.taskId && projects.some((p) => p.id === s.projectId));
            const minutes = rawSuggestionMinutes(s.startsAt, s.endsAt);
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
                  {clock(s.start)} bis {clock(s.start + minutes)}
                </span>
                <span className={styles.dayRowDuration}>{formatDuration(minutes)}</span>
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
