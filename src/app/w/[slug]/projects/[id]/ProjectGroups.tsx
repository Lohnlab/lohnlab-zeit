"use client";

// Groups on the project page: the project's groups under its name, the teams on the People tab,
// the task groups with a switch each on the Tasks tab, and hours by task group for one month.

import Link from "next/link";
import { useState } from "react";
import { formatHours } from "@/domain/money";
import { setProjectGroups, setProjectTeams, setTaskGroupHidden } from "@/server/groups";
import { GroupTag, GroupTags } from "@/ui/GroupTag";
import { IconButton } from "@/ui/IconButton";
import { IconAddTeam, IconClose, IconGroups, IconNext, IconPrevious } from "@/ui/icons";
import { Select } from "@/ui/Select";
import { Switch } from "@/ui/Switch";
import { useToast } from "@/ui/Toast";
import { Tooltip } from "@/ui/Tooltip";
import { useRun } from "../../_manage/shared";
import { ChecklistPopover } from "../../_groups/Checklist";
import styles from "./groups.module.css";

type Group = { id: string; name: string; color: number; archived: boolean };
type Team = Group & { memberIds: string[] };
type TaskGroup = { id: string; name: string; kind: string; sortOrder: number };

/** The project's groups as small colored squares with names, and a control to change them. */
export function GroupsLine({
  slug,
  projectId,
  groups,
  groupIds,
  canEdit,
}: {
  slug: string;
  projectId: string;
  groups: Group[];
  groupIds: string[];
  canEdit: boolean;
}) {
  const { run, pending } = useRun();
  const [open, setOpen] = useState(0);
  const mine = groups.filter((g) => groupIds.includes(g.id));
  if (!mine.length && (!canEdit || !groups.length)) return null;
  return (
    <div className={styles.groupsLine}>
      {mine.length ? <GroupTags groups={mine} max={6} /> : <span className={styles.faint}>Keine Gruppen</span>}
      {canEdit && groups.length ? (
        <ChecklistPopover
          key={open}
          open={open > 0}
          onClose={() => setOpen(0)}
          label="Projektgruppen"
          items={groups.filter((g) => !g.archived || groupIds.includes(g.id)).map((g) => ({ id: g.id, label: g.name, color: g.color }))}
          initial={groupIds}
          empty="Noch keine Projektgruppen."
          pending={pending}
          onApply={(ids) => run(() => setProjectGroups(slug, projectId, ids), { success: "Gruppen gespeichert.", onOk: () => setOpen(0) })}
          anchor={
            <IconButton size="sm" label="Projektgruppen ändern" icon={<IconGroups size={16} />} onClick={() => setOpen(open > 0 ? 0 : Date.now())} />
          }
        />
      ) : null}
    </div>
  );
}

/** The teams assigned to the project, each removable. */
export function TeamsOnProject({
  slug,
  projectId,
  teams,
  teamIds,
  canEdit,
}: {
  slug: string;
  projectId: string;
  teams: Team[];
  teamIds: string[];
  canEdit: boolean;
}) {
  const { run, pending } = useRun();
  const on = teams.filter((t) => teamIds.includes(t.id));
  if (!on.length) return null;
  return (
    <div className={styles.teamsBlock}>
      {on.length ? (
        <ul className={styles.teamRows} aria-label="Teams im Projekt">
          {on.map((t) => (
            <li key={t.id} className={styles.teamRow}>
              <GroupTag name={t.name} color={t.color} />
              <span className={styles.faint}>
                {t.memberIds.length === 1 ? "1 Person" : `${t.memberIds.length} Personen`}
                {t.archived ? ", archiviert" : ""}
              </span>
              {canEdit ? (
                <IconButton
                  size="sm"
                  label={`${t.name} aus dem Projekt entfernen`}
                  icon={<IconClose size={16} />}
                  disabled={pending}
                  onClick={() =>
                    run(() => setProjectTeams(slug, projectId, teamIds.filter((id) => id !== t.id)), {
                      success: `${t.name} entfernt.`,
                    })
                  }
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** "Add a team": a team's people join the project through it, and people added to the team later too. */
export function AddTeam({ slug, projectId, teams, teamIds }: { slug: string; projectId: string; teams: Team[]; teamIds: string[] }) {
  const { run, pending } = useRun();
  const [adding, setAdding] = useState("");
  const available = teams.filter((t) => !t.archived && !teamIds.includes(t.id));
  if (!teams.length) return null;
  const people = (n: number) => (n === 1 ? "1 Person" : `${n} Personen`);
  return (
    <span className={styles.inlineAdd}>
      <Select
        size="sm"
        aria-label="Team hinzufügen"
        value={adding}
        onChange={(e) => setAdding(e.target.value)}
        placeholder={available.length ? "Team hinzufügen" : "Alle Teams sind hinzugefügt"}
        options={available.map((t) => ({ value: t.id, label: `${t.name}, ${people(t.memberIds.length)}` }))}
        disabled={!available.length}
      />
      <IconButton
        size="sm"
        variant="primary"
        label="Team hinzufügen"
        icon={<IconAddTeam size={16} />}
        disabled={!adding || pending}
        onClick={() => {
          const t = teams.find((x) => x.id === adding);
          if (!t) return;
          run(() => setProjectTeams(slug, projectId, [...teamIds, t.id]), {
            success: `${t.name} hinzugefügt.`,
            onOk: () => setAdding(""),
          });
        }}
      />
    </span>
  );
}

/** The project's tasks under their groups, with a switch per group for the task picker. */
export function TasksByGroup({
  slug,
  projectId,
  rows,
  taskName,
  taskArchived,
  taskGroups,
  taskGroupOf,
  taskOrder,
  hiddenGroupIds,
  canEdit,
  pending,
  onBillable,
  onRemove,
}: {
  slug: string;
  projectId: string;
  rows: { taskId: string; billable: boolean }[];
  taskName: (id: string) => string;
  taskArchived: (id: string) => boolean;
  taskGroups: TaskGroup[];
  taskGroupOf: Record<string, string | null>;
  taskOrder: Record<string, number>;
  hiddenGroupIds: string[];
  canEdit: boolean;
  pending: boolean;
  onBillable: (taskId: string, billable: boolean) => void;
  onRemove: (taskId: string) => void;
}) {
  const { run, pending: switching } = useRun();
  const toast = useToast();
  const [hidden, setHidden] = useState(() => new Set(hiddenGroupIds));
  const sections = [...taskGroups, { id: "", name: "Ohne Gruppe", kind: "client_work", sortOrder: Number.MAX_SAFE_INTEGER }]
    .map((g) => ({
      group: g,
      rows: rows
        .filter((r) => (taskGroupOf[r.taskId] ?? "") === g.id)
        .sort((a, b) => (taskOrder[a.taskId] ?? 999) - (taskOrder[b.taskId] ?? 999) || taskName(a.taskId).localeCompare(taskName(b.taskId))),
    }))
    .filter((s) => s.rows.length > 0);

  return (
    <div className={styles.taskGroups}>
      {sections.map(({ group, rows: list }) => {
        const isHidden = group.id !== "" && hidden.has(group.id);
        return (
          <section key={group.id || "none"} className={styles.taskGroup} data-hidden={isHidden ? "" : undefined} aria-label={group.name}>
            <div className={styles.taskGroupHead}>
              <h3 className={styles.taskGroupName}>{group.name}</h3>
              <span className={styles.faint}>{list.length === 1 ? "1 Aufgabe" : `${list.length} Aufgaben`}</span>
              {group.id ? (
                <span className={styles.groupSwitch}>
                  <Switch
                    checked={!isHidden}
                    disabled={!canEdit || switching}
                    label={`${group.name} in der Aufgabenauswahl dieses Projekts`}
                    text={isHidden ? "Ausgeblendet" : "Sichtbar"}
                    onChange={(show) => {
                      const next = new Set(hidden);
                      if (show) next.delete(group.id);
                      else next.add(group.id);
                      setHidden(next);
                      run(() => setTaskGroupHidden(slug, projectId, group.id, !show), {
                        success: show ? `${group.name} ist sichtbar.` : `${group.name} ist ausgeblendet.`,
                        onError: (e) => {
                          setHidden(hidden);
                          toast.show({ message: e, tone: "error" });
                        },
                      });
                    }}
                  />
                </span>
              ) : null}
            </div>
            <ul className={styles.taskRows}>
              {list.map((r) => (
                <li key={r.taskId} className={styles.taskRow}>
                  <span className={styles.taskName}>{taskName(r.taskId)}</span>
                  {taskArchived(r.taskId) ? <span className={styles.faint}>Archiviert</span> : null}
                  <label className={styles.billable}>
                    <input
                      type="checkbox"
                      checked={r.billable}
                      disabled={!canEdit || pending}
                      onChange={(e) => onBillable(r.taskId, e.target.checked)}
                    />
                    Abrechenbar
                  </label>
                  {canEdit ? (
                    <IconButton
                      size="sm"
                      label={`${taskName(r.taskId)} aus dem Projekt entfernen`}
                      icon={<IconClose size={16} />}
                      disabled={pending}
                      onClick={() => onRemove(r.taskId)}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

const SEGMENT_FILLS = [
  "var(--ll-blue-hover)",
  "var(--ll-blue)",
  "var(--ll-blue-pastel)",
  "var(--ll-blue-fg)",
  "var(--accent-soft)",
  "var(--accent-faint)",
  "var(--gray-200)",
];

function monthLabel(month: string): string {
  return new Date(`${month}T00:00:00Z`).toLocaleDateString("de-DE", { timeZone: "UTC", month: "long", year: "numeric" });
}

function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Hours by task group for one month: one compact bar, each segment labelled with its group and hours. */
export function TaskGroupHours({
  slug,
  projectId,
  month,
  rows,
  taskGroups,
  seesAll,
}: {
  slug: string;
  projectId: string;
  month: string;
  rows: { groupId: string | null; minutes: number }[];
  taskGroups: TaskGroup[];
  seesAll: boolean;
}) {
  const total = rows.reduce((s, r) => s + r.minutes, 0);
  const order = new Map(taskGroups.map((g, i) => [g.id, i]));
  const name = new Map(taskGroups.map((g) => [g.id, g.name]));
  const segments = rows
    .filter((r) => r.minutes > 0)
    .sort((a, b) => (order.get(a.groupId ?? "") ?? 999) - (order.get(b.groupId ?? "") ?? 999))
    .map((r, i) => ({ ...r, name: r.groupId ? (name.get(r.groupId) ?? "Sonstige") : "Ohne Gruppe", fill: SEGMENT_FILLS[Math.min(i, SEGMENT_FILLS.length - 1)] }));
  const base = `/w/${slug}/projects/${projectId}`;
  return (
    <section className={styles.hours} aria-labelledby="hours-by-group">
      <div className={styles.hoursHead}>
        <h2 className={styles.hoursTitle} id="hours-by-group">
          {seesAll ? "Stunden nach Aufgabengruppe" : "Deine Stunden nach Aufgabengruppe"}, {monthLabel(month)}
        </h2>
        <span className={styles.hoursTotal}>{formatHours(total)} h</span>
        <span className={styles.monthNav}>
          <Tooltip label="Vorheriger Monat">
            <Link href={`${base}?month=${shiftMonth(month, -1)}`} className={styles.monthLink} aria-label="Vorheriger Monat" scroll={false}>
              <IconPrevious size={16} />
            </Link>
          </Tooltip>
          <Tooltip label="Nächster Monat">
            <Link href={`${base}?month=${shiftMonth(month, 1)}`} className={styles.monthLink} aria-label="Nächster Monat" scroll={false}>
              <IconNext size={16} />
            </Link>
          </Tooltip>
        </span>
      </div>
      {total > 0 ? (
        <>
          <div className={styles.bar} role="img" aria-label={segments.map((s) => `${s.name} ${formatHours(s.minutes)}`).join(", ")}>
            {segments.map((s) => (
              <span key={s.groupId ?? "none"} className={styles.segment} style={{ flexGrow: s.minutes, background: s.fill }} />
            ))}
          </div>
          <ul className={styles.segmentLabels}>
            {segments.map((s) => (
              <li key={s.groupId ?? "none"}>
                <span className={styles.segmentSquare} style={{ background: s.fill }} aria-hidden="true" />
                <span className={styles.segmentName}>{s.name}</span>
                <span className={styles.segmentFigure}>{formatHours(s.minutes)} h</span>
                <span className={styles.faint}>{Math.round((s.minutes / total) * 100)}%</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className={styles.note}>Keine Zeit in {monthLabel(month)}.</p>
      )}
    </section>
  );
}
