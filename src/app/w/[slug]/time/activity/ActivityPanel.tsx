"use client";

import { useMemo, useState } from "react";
import { formatDuration, parseDuration } from "@/domain/duration";
import type { ActivitySuggestionView } from "@/server/activity/actions";
import type { PickerProject } from "@/server/time-types";
import { Button } from "@/ui/Button";
import { Combobox } from "@/ui/Combobox";
import { Field, Input } from "@/ui/Field";
import { IconButton } from "@/ui/IconButton";
import { IconClose } from "@/ui/icons";
import { projectOptions } from "../projectOptions";
import { TaskPicker, taskForProject } from "../TaskPicker";
import { Floating } from "../calendar/Floating";
import { clock, weekdayShort } from "../format";
import styles from "./activity.module.css";
import { rawSuggestionMinutes } from "./source";

export type ActivityLogValues = {
  projectId: string;
  taskId: string;
  minutes: number;
  note: string;
  remember: boolean;
};

export function ActivityPanel({
  suggestion: s,
  anchor,
  returnFocus,
  projects,
  notesRequired,
  onClose,
  onLog,
  onDismiss,
  onHideHost,
}: {
  suggestion: ActivitySuggestionView;
  anchor: DOMRect;
  returnFocus: HTMLElement | null;
  projects: PickerProject[];
  notesRequired: boolean;
  onClose: () => void;
  onLog: (values: ActivityLogValues) => void;
  onDismiss: () => void;
  onHideHost: () => void;
}) {
  const ordered = useMemo(() => {
    if (s.projectId) {
      const first = projects.find((p) => p.id === s.projectId);
      return first ? [first, ...projects.filter((p) => p.id !== s.projectId)] : projects;
    }
    return projects;
  }, [projects, s.projectId]);
  const [projectId, setProjectId] = useState<string | null>(s.projectId);
  const project = projects.find((p) => p.id === projectId) ?? null;
  const [taskId, setTaskId] = useState<string | null>(s.taskId ?? (project ? taskForProject(project, null) : null));
  const rawMinutes = rawSuggestionMinutes(s.startsAt, s.endsAt);
  const [duration, setDuration] = useState(formatDuration(rawMinutes));
  const [note, setNote] = useState(s.note);
  const [remember, setRemember] = useState(true);
  const parsed = parseDuration(duration);
  const canSave = Boolean(projectId && taskId && parsed.ok && (!notesRequired || note.trim()));

  const when = `${weekdayShort(s.date)} ${Number(s.date.slice(8, 10))}, ${clock(s.start)} bis ${clock(s.start + rawMinutes)}`;

  return (
    <Floating anchor={anchor} returnFocus={returnFocus} onClose={onClose} label="Aktivität erfassen">
      <div className={styles.panel}>
        <div className={styles.panelHead}>
          <div>
            <div className={styles.panelTitle}>{s.title || s.host}</div>
            <div className={styles.panelWhen}>
              {when} · {s.host}
            </div>
          </div>
          <IconButton label="Schließen" icon={<IconClose size={16} aria-hidden="true" />} onClick={onClose} />
        </div>
        <Field label="Projekt">
          <Combobox
            options={projectOptions(ordered)}
            value={projectId}
            onChange={(id) => {
              setProjectId(id);
              const p = projects.find((x) => x.id === id) ?? null;
              setTaskId(p ? taskForProject(p, taskId) : null);
            }}
            placeholder="Projekt wählen"
          />
        </Field>
        <Field label="Aufgabe">
          <TaskPicker project={project} value={taskId} onChange={setTaskId} />
        </Field>
        <Field label="Dauer">
          <Input value={duration} onChange={(e) => setDuration(e.target.value)} />
        </Field>
        <Field label="Notiz">
          <Input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          Domain {s.host} merken
        </label>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
          <Button type="button" variant="quiet" size="sm" onClick={onHideHost}>
            Domain nie vorschlagen
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={onDismiss}>
            Verwerfen
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={!canSave}
            onClick={() => {
              if (!projectId || !taskId || !parsed.ok) return;
              onLog({ projectId, taskId, minutes: parsed.minutes, note: note.trim(), remember });
            }}
          >
            Übernehmen
          </Button>
        </div>
      </div>
    </Floating>
  );
}
