"use client";

import { useState } from "react";
import { sortTasks } from "@/domain/tasks/picker";
import type { TaskKind } from "@/domain/tasks/standard";
import Link from "next/link";
import { TASK_TEMPLATES } from "@/domain/tasks/templates";
import { applyStandardList, archiveTask, chooseTaskTemplate, createTask, moveTask, updateTask } from "@/server/tasks";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { EmptyState } from "@/ui/EmptyState";
import { Field, Input, Textarea } from "@/ui/Field";
import { IconButton } from "@/ui/IconButton";
import { IconAdd, IconDelete, IconDrag, IconEdit, IconMoveDown, IconMoveUp, IconRestore } from "@/ui/icons";
import { createTaskGroup, deleteTaskGroup, moveTaskToGroup, renameTaskGroup, reorderTaskGroups } from "@/server/groups";
import { Truncate } from "@/ui/columns/Truncate";
import { Select } from "@/ui/Select";
import { Table, type TableColumn } from "@/ui/Table";
import { Tabs } from "@/ui/Tabs";
import { Check, FormError, useEditing, useRun } from "../_manage/shared";
import manage from "../_manage/manage.module.css";
import styles from "./tasks.module.css";

export type TaskRow = {
  id: string;
  name: string;
  description: string | null;
  group: string | null;
  groupId: string | null;
  groupOrder: number | null;
  sortOrder: number | null;
  billableDefault: boolean;
  standard: boolean;
  archived: boolean;
  /** The name of the standard task this task's entries moved to. */
  mergedInto: string | null;
  projects: number;
  minutes90: number;
};

export type TaskGroupRow = { id: string; name: string; kind: "client_work" | "internal" | "time_off"; sortOrder: number };

const KIND_OF: Record<TaskGroupRow["kind"], TaskKind> = { client_work: "client", internal: "internal", time_off: "time_off" };
const KIND_LABEL: Record<TaskGroupRow["kind"], string> = { client_work: "Kundenarbeit", internal: "Intern", time_off: "Abwesenheit" };

/** An active project whose task list is not the standard list for its kind. */
export type OffListProject = { id: string; name: string; clientName: string; missing: number; extra: number };

const KINDS: { kind: TaskKind; title: string; lead: (n: number) => string }[] = [
  { kind: "client", title: "Kundenarbeit", lead: (n) => `Jedes Kundenprojekt listet diese ${n} Aufgaben.` },
  { kind: "internal", title: "Intern", lead: (n) => `Jedes interne Projekt listet diese ${n} Aufgaben.` },
  { kind: "time_off", title: "Abwesenheit", lead: (n) => `Das Abwesenheitsprojekt listet diese ${n} Aufgaben.` },
];

const NOTICE_ROWS = 5;

const hours = (minutes: number) =>
  (minutes / 60).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function TasksScreen({
  slug,
  rows,
  groups,
  offList,
  canManageGroups,
  unmappedImported = 0,
  isOwner = false,
  template = null,
}: {
  slug: string;
  rows: TaskRow[];
  groups: TaskGroupRow[];
  offList: OffListProject[];
  /** Owners and admins add, rename, reorder and delete groups and move tasks between them. */
  canManageGroups: boolean;
  /** Imported Harvest tasks not yet mapped onto the standard list. */
  unmappedImported?: number;
  isOwner?: boolean;
  /** For an owner: the named list the client work tasks match, and whether it can be swapped now. */
  template?: { current: string | null; canSwap: boolean } | null;
}) {
  const [templateOpen, setTemplateOpen] = useState(false);
  const [tab, setTab] = useState("standard");
  const [groupDialog, setGroupDialog] = useState<{ key: number; group: TaskGroupRow | null } | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const ordered = [...groups].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  const groupKind = (id: string | null) => KIND_OF[groups.find((g) => g.id === id)?.kind ?? "client_work"];

  const moveGroup = (id: string, to: number) => {
    const ids = ordered.map((g) => g.id).filter((x) => x !== id);
    ids.splice(Math.max(0, Math.min(ids.length, to)), 0, id);
    run(() => reorderTaskGroups(slug, ids), { success: "Gruppenreihenfolge gespeichert." });
  };
  const onDrop = (e: React.DragEvent, target: TaskGroupRow) => {
    e.preventDefault();
    setDragOver(null);
    const data = e.dataTransfer.getData("text/plain");
    if (data.startsWith("task:")) {
      const task = rows.find((r) => r.id === data.slice(5));
      if (task && task.groupId !== target.id) {
        run(() => moveTaskToGroup(slug, task.id, target.id), { success: `${task.name} nach ${target.name} verschoben.` });
      }
    } else if (data.startsWith("group:")) {
      const id = data.slice(6);
      if (id !== target.id) moveGroup(id, ordered.findIndex((g) => g.id === target.id));
    }
  };
  const editing = useEditing<TaskRow | null>();
  const { run, pending } = useRun();

  const listed = sortTasks(rows.filter((r) => !r.archived).map((r) => ({ ...r })));
  const standard = listed.filter((r) => r.standard);
  const other = listed.filter((r) => !r.standard);
  const archived = rows.filter((r) => r.archived).sort((a, b) => a.name.localeCompare(b.name));

  const move = (r: TaskRow, direction: "up" | "down") =>
    run(() => moveTask(slug, r.id, direction), { success: `${r.name} ${direction === "up" ? "nach oben" : "nach unten"} verschoben.` });

  const archivedColumns: TableColumn<TaskRow>[] = [
    { key: "name", header: "Aufgabe", render: (r) => <Truncate text={r.name} /> },
    {
      key: "merged",
      header: "Zusammengeführt in",
      width: "200px",
      render: (r) => (r.mergedInto ? <Truncate text={r.mergedInto} /> : <span className={manage.faint}>Nicht zusammengeführt</span>),
    },
    { key: "projects", header: "Projekte", width: "96px", numeric: true, hideOnMobile: true, render: (r) => r.projects },
    {
      key: "actions",
      header: <span className="visually-hidden">Aktionen</span>,
      label: "Aktionen",
      fixed: true,
      width: "64px",
      render: (r) => (
        <div className={manage.rowActions}>
          <IconButton
            size="sm"
            label={`${r.name} wiederherstellen`}
            icon={<IconRestore size={16} />}
            disabled={pending}
            onClick={() => run(() => archiveTask(slug, r.id, false), { success: `${r.name} wiederhergestellt.` })}
          />
        </div>
      ),
    },
  ];

  return (
    <div className={manage.page}>
      <div className={manage.head}>
        <div className={manage.titleBlock}>
          <h1 className={manage.title}>Aufgaben</h1>
          <p className={manage.subtitle}>
            Arten der Arbeit, für die Zeit gebucht wird. Jede Aufgabe beschreibt, was dazugehört, damit dieselbe Arbeit
            immer derselben Aufgabe zugeordnet wird.
          </p>
        </div>
        <div className={manage.actions}>
          {template?.canSwap ? (
            <Button onClick={() => setTemplateOpen(true)}>Andere Standardliste verwenden</Button>
          ) : null}
          {canManageGroups ? (
            <Button icon={<IconAdd />} onClick={() => setGroupDialog({ key: Date.now(), group: null })}>
              Gruppe hinzufügen
            </Button>
          ) : null}
          <Button variant="primary" icon={<IconAdd />} onClick={() => editing.start(null)}>
            Aufgabe hinzufügen
          </Button>
        </div>
      </div>

      {unmappedImported > 0 ? (
        <section className={styles.notice} aria-labelledby="unmapped-title">
          <div className={styles.noticeHead}>
            <div>
              <h2 id="unmapped-title" className={styles.noticeTitle}>
                {unmappedImported === 1 ? "1 Aufgabe aus Harvest ist nicht in der Standardliste" : `${unmappedImported} Aufgaben aus Harvest sind nicht in der Standardliste`}
              </h2>
              <p className={styles.noticeText}>
                {isOwner
                  ? "Ordne sie Standardaufgaben zu, damit Berichte dieselbe Arbeit einheitlich gruppieren. Einträge behalten Stunden, Abrechenbarkeit und Sätze."
                  : "Ein Inhaber kann sie unter Einstellungen, Import aus Harvest, Standardaufgaben zuordnen."}
              </p>
            </div>
            {isOwner ? (
              <Link href={`/w/${slug}/settings/import#step-4`} className={manage.actionLink}>
                Importierte Aufgaben zuordnen
              </Link>
            ) : null}
          </div>
        </section>
      ) : null}

      {offList.length > 0 ? <OffListNotice slug={slug} projects={offList} /> : null}

      <div className={manage.toolbar}>
        <Tabs
          aria-label="Aufgabenlisten"
          value={tab}
          onChange={setTab}
          items={[
            { value: "standard", label: "Standardliste", count: standard.length },
            { value: "archived", label: "Archiviert und zusammengeführt", count: archived.length },
          ]}
        />
      </div>

      {tab === "standard" ? (
        standard.length > 0 || other.length > 0 ? (
          <div className={styles.kinds}>
            {KINDS.map(({ kind, title, lead }) => {
              const tasks = standard.filter((t) => groupKind(t.groupId) === kind);
              const kindGroups = ordered.filter((g) => KIND_OF[g.kind] === kind);
              if (tasks.length === 0 && kindGroups.length === 0) return null;
              return (
                <section key={kind} className={styles.kind} aria-labelledby={`kind-${kind}`}>
                  <div className={styles.kindHead}>
                    <h2 id={`kind-${kind}`} className={styles.kindTitle}>
                      {title}
                    </h2>
                    <p className={styles.kindLead}>{lead(tasks.length)}</p>
                  </div>
                  <div className={styles.columns} aria-hidden="true">
                    <span>Aufgabe</span>
                    <span>Standard abrechenbar</span>
                    <span className={styles.right}>Stunden, 90 Tage</span>
                    <span />
                  </div>
                  {kindGroups.map((g) => {
                    const inGroup = tasks.filter((t) => t.groupId === g.id);
                    const index = ordered.findIndex((x) => x.id === g.id);
                    if (inGroup.length === 0 && !canManageGroups) return null;
                    return (
                      <div
                        key={g.id}
                        role="group"
                        aria-label={g.name}
                        className={styles.group}
                        data-drop={dragOver === g.id ? "" : undefined}
                        onDragOver={canManageGroups ? (e) => {
                          e.preventDefault();
                          setDragOver(g.id);
                        } : undefined}
                        onDragLeave={canManageGroups ? () => setDragOver((x) => (x === g.id ? null : x)) : undefined}
                        onDrop={canManageGroups ? (e) => onDrop(e, g) : undefined}
                      >
                        <div className={styles.groupHead}>
                          {canManageGroups ? (
                            <span
                              className={styles.handle}
                              draggable
                              onDragStart={(e) => e.dataTransfer.setData("text/plain", `group:${g.id}`)}
                              aria-hidden="true"
                              title="Zum Umsortieren ziehen"
                            >
                              <IconDrag size={14} />
                            </span>
                          ) : null}
                          <h3 className={styles.groupTitle}>{g.name}</h3>
                          <span className={styles.groupCount}>{inGroup.length === 1 ? "1 Aufgabe" : `${inGroup.length} Aufgaben`}</span>
                          {canManageGroups ? (
                            <span className={styles.groupActions}>
                              <IconButton size="sm" label={`${g.name} nach oben`} icon={<IconMoveUp size={16} />} disabled={pending || index === 0} onClick={() => moveGroup(g.id, index - 1)} />
                              <IconButton
                                size="sm"
                                label={`${g.name} nach unten`}
                                icon={<IconMoveDown size={16} />}
                                disabled={pending || index === ordered.length - 1}
                                onClick={() => moveGroup(g.id, index + 1)}
                              />
                              <IconButton size="sm" label={`${g.name} umbenennen`} icon={<IconEdit size={16} />} onClick={() => setGroupDialog({ key: Date.now(), group: g })} />
                              {inGroup.length === 0 && !rows.some((r) => r.groupId === g.id) ? (
                                <IconButton
                                  size="sm"
                                  label={`${g.name} löschen`}
                                  icon={<IconDelete size={16} />}
                                  disabled={pending}
                                  onClick={() => run(() => deleteTaskGroup(slug, g.id), { success: `${g.name} gelöscht.` })}
                                />
                              ) : null}
                            </span>
                          ) : null}
                        </div>
                        {inGroup.length === 0 ? <p className={styles.groupEmpty}>Keine Aufgaben. Zieh eine Aufgabe hierher oder wähl diese Gruppe in einer Aufgabe.</p> : null}
                        <ul className={styles.rows}>
                          {inGroup.map((t, i) => (
                            <TaskLine
                              key={t.id}
                              task={t}
                              first={i === 0}
                              last={i === inGroup.length - 1}
                              pending={pending}
                              onMove={(d) => move(t, d)}
                              onEdit={() => editing.start(t)}
                              draggable={canManageGroups}
                            />
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </section>
              );
            })}
            {other.length > 0 ? (
              <section className={styles.kind} aria-labelledby="kind-other">
                <div className={styles.kindHead}>
                  <h2 id="kind-other" className={styles.kindTitle}>
                    Nicht in der Standardliste
                  </h2>
                  <p className={styles.kindLead}>
                    Projekte können diese weiterhin listen. Bearbeit eine Aufgabe und wähl eine Gruppe, um sie in die Standardliste aufzunehmen, oder archivier sie.
                  </p>
                </div>
                <ul className={styles.rows}>
                  {other.map((t) => (
                    <TaskLine key={t.id} task={t} pending={pending} onEdit={() => editing.start(t)} />
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        ) : (
          <EmptyState
            title="Keine Aufgaben"
            description="Füg eine Aufgabe hinzu, zum Beispiel Content writing, damit Zeit darauf gebucht werden kann."
            action={
              <Button variant="primary" size="sm" onClick={() => editing.start(null)}>
                Aufgabe hinzufügen
              </Button>
            }
          />
        )
      ) : archived.length > 0 ? (
        <Table tableKey="tasks.archived" caption="Archivierte und zusammengeführte Aufgaben" columns={archivedColumns} rows={archived} rowKey={(r) => r.id} />
      ) : (
        <EmptyState title="Keine archivierten Aufgaben" description="Aufgaben, die du archivierst, und Aufgaben, die in die Standardliste zusammengeführt wurden, erscheinen hier." />
      )}

      <TaskDialog
        key={editing.open ? (editing.item?.id ?? "new") : "closed"}
        slug={slug}
        open={editing.open}
        task={editing.item ?? null}
        groups={ordered}
        onClose={editing.close}
      />
      {templateOpen && template ? (
        <TemplateDialog slug={slug} current={template.current} onClose={() => setTemplateOpen(false)} />
      ) : null}
      {groupDialog ? <GroupDialog key={groupDialog.key} slug={slug} group={groupDialog.group} onClose={() => setGroupDialog(null)} /> : null}
    </div>
  );
}

function TaskLine({
  task,
  first,
  last,
  pending,
  onMove,
  onEdit,
  draggable,
}: {
  task: TaskRow;
  first?: boolean;
  last?: boolean;
  pending: boolean;
  onMove?: (direction: "up" | "down") => void;
  onEdit: () => void;
  /** Drag the task onto another group to move it there. */
  draggable?: boolean;
}) {
  return (
    <li
      className={styles.row}
      draggable={draggable}
      onDragStart={draggable ? (e) => e.dataTransfer.setData("text/plain", `task:${task.id}`) : undefined}
    >
      <div className={styles.main}>
        <span className={styles.name}>{task.name}</span>
        {task.description ? (
          <span className={styles.description}>{task.description}</span>
        ) : (
          <span className={styles.missing}>Keine Beschreibung. Ergänz eine, damit klar ist, was hierher gehört.</span>
        )}
      </div>
      <span className={task.billableDefault ? styles.billable : styles.notBillable}>
        {task.billableDefault ? "Abrechenbar" : "Nicht abrechenbar"}
      </span>
      <span className={task.minutes90 ? styles.hours : `${styles.hours} ${styles.zero}`}>
        {hours(task.minutes90)}
        <span className={styles.hoursUnit}> Stunden in 90 Tagen</span>
      </span>
      <div className={styles.actions}>
        {onMove ? (
          <>
            <IconButton
              size="sm"
              label={`${task.name} nach oben`}
              icon={<IconMoveUp size={16} />}
              disabled={pending || first}
              onClick={() => onMove("up")}
            />
            <IconButton
              size="sm"
              label={`${task.name} nach unten`}
              icon={<IconMoveDown size={16} />}
              disabled={pending || last}
              onClick={() => onMove("down")}
            />
          </>
        ) : null}
        <IconButton size="sm" label={`${task.name} bearbeiten`} icon={<IconEdit size={16} />} onClick={onEdit} />
      </div>
    </li>
  );
}

function OffListNotice({ slug, projects }: { slug: string; projects: OffListProject[] }) {
  const { run, pending } = useRun();
  const [all, setAll] = useState(false);
  const shown = all ? projects : projects.slice(0, NOTICE_ROWS);
  const n = projects.length;
  return (
    <section className={styles.notice} aria-labelledby="off-list-title">
      <div className={styles.noticeHead}>
        <div>
          <h2 id="off-list-title" className={styles.noticeTitle}>
            {n === 1 ? "1 Projekt nutzt eine andere Liste" : `${n} Projekte nutzen eine andere Liste`}
          </h2>
          <p className={styles.noticeText}>
            Die Standardliste ersetzt die Aufgaben des Projekts durch die Liste für seine Art. Einträge behalten ihre Aufgabe.
          </p>
        </div>
        {n > 1 ? (
          <Button
            variant="secondary"
            size="sm"
            loading={pending}
            onClick={() =>
              run(() => applyStandardList(slug, projects.map((p) => p.id)), {
                success: `Standardliste auf ${plural(n, "Projekt", "Projekte")} angewendet.`,
              })
            }
          >
            Auf alle {n} anwenden
          </Button>
        ) : null}
      </div>
      <ul className={styles.noticeRows}>
        {shown.map((p) => (
          <li key={p.id} className={styles.noticeRow}>
            <span className={styles.noticeProject}>
              <span className={styles.name}>{p.name}</span>
              <span className={styles.noticeClient}>{p.clientName}</span>
            </span>
            <span className={styles.noticeDiff}>
              {[
                p.missing ? (p.missing === 1 ? "1 Standardaufgabe fehlt" : `${p.missing} Standardaufgaben fehlen`) : null,
                p.extra ? plural(p.extra, "andere Aufgabe", "andere Aufgaben") : null,
              ]
                .filter(Boolean)
                .join(", ")}
            </span>
            <Button
              variant="quiet"
              size="sm"
              disabled={pending}
              onClick={() =>
                run(() => applyStandardList(slug, [p.id]), { success: `Standardliste auf ${p.name} angewendet.` })
              }
            >
              Standardliste anwenden
            </Button>
          </li>
        ))}
      </ul>
      {n > NOTICE_ROWS ? (
        <Button variant="quiet" size="sm" onClick={() => setAll((x) => !x)}>
          {all ? "Weniger anzeigen" : `Alle ${n} anzeigen`}
        </Button>
      ) : null}
    </section>
  );
}

function GroupDialog({ slug, group, onClose }: { slug: string; group: TaskGroupRow | null; onClose: () => void }) {
  const [name, setName] = useState(group?.name ?? "");
  const [kind, setKind] = useState<TaskGroupRow["kind"]>(group?.kind ?? "client_work");
  const [error, setError] = useState<string | null>(null);
  const { run, pending } = useRun();
  return (
    <Dialog
      open
      onClose={onClose}
      width="sm"
      title={group ? "Aufgabengruppe umbenennen" : "Aufgabengruppe hinzufügen"}
      footer={
        <>
          <Button variant="quiet" onClick={onClose}>
            Abbrechen
          </Button>
          <Button variant="primary" type="submit" form="task-group-form" loading={pending}>
            {group ? "Gruppe speichern" : "Gruppe hinzufügen"}
          </Button>
        </>
      }
    >
      <form
        id="task-group-form"
        className={manage.form}
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          run(() => (group ? renameTaskGroup(slug, group.id, name) : createTaskGroup(slug, { name, kind })), {
            success: group ? "Gruppe gespeichert." : `${name.trim()} hinzugefügt.`,
            onOk: onClose,
            onError: setError,
          });
        }}
      >
        <Field label="Gruppenname" hint="Überschrift in der Aufgabenauswahl, zum Beispiel Planen oder Erstellen.">
          <Input value={name} onChange={(e) => setName(e.target.value)} data-autofocus autoComplete="off" maxLength={40} />
        </Field>
        {group ? null : (
          <Field label="Art" hint="Welche Projekte die Aufgaben listen: Kundenprojekte, interne Projekte oder das Abwesenheitsprojekt.">
            <Select
              value={kind}
              onChange={(e) => setKind(e.target.value as TaskGroupRow["kind"])}
              options={(Object.keys(KIND_LABEL) as TaskGroupRow["kind"][]).map((k) => ({ value: k, label: KIND_LABEL[k] }))}
            />
          </Field>
        )}
        <FormError error={error} />
      </form>
    </Dialog>
  );
}

function TaskDialog({
  slug,
  open,
  task,
  groups,
  onClose,
}: {
  slug: string;
  open: boolean;
  task: TaskRow | null;
  groups: TaskGroupRow[];
  onClose: () => void;
}) {
  const [name, setName] = useState(task?.name ?? "");
  const [group, setGroup] = useState(task?.groupId ?? "");
  const groupOptions = groups.map((g) => ({ value: g.id, label: g.kind === "client_work" ? `${g.name} (Kundenarbeit)` : `${g.name} (${KIND_LABEL[g.kind]})` }));
  const [description, setDescription] = useState(task?.description ?? "");
  const [billable, setBillable] = useState(task?.billableDefault ?? true);
  const [error, setError] = useState<string | null>(null);
  const { run, pending } = useRun();

  function save() {
    setError(null);
    const input = { name, groupId: group, description, billableDefault: billable };
    run(() => (task ? updateTask(slug, task.id, input) : createTask(slug, input)), {
      success: task ? "Aufgabe gespeichert." : `${name.trim()} hinzugefügt. Wende die Standardliste an, um sie Projekten hinzuzufügen.`,
      onOk: onClose,
      onError: setError,
    });
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={task ? "Aufgabe bearbeiten" : "Aufgabe hinzufügen"}
      width="sm"
      footer={
        <div className={manage.footerSplit}>
          {task ? (
            <Button
              variant="quiet"
              disabled={pending}
              onClick={() => {
                setError(null);
                run(() => archiveTask(slug, task.id, true), {
                  success: `${task.name} archiviert.`,
                  onOk: onClose,
                  onError: setError,
                });
              }}
            >
              Aufgabe archivieren
            </Button>
          ) : (
            <span />
          )}
          <div className={manage.footerEnd}>
            <Button variant="quiet" onClick={onClose}>
              Abbrechen
            </Button>
            <Button variant="primary" type="submit" form="task-form" loading={pending}>
              {task ? "Aufgabe speichern" : "Aufgabe hinzufügen"}
            </Button>
          </div>
        </div>
      }
    >
      <form
        id="task-form"
        className={manage.form}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="Aufgabenname" hint="Zwei oder drei einfache Wörter, zum Beispiel Inhaltserstellung.">
          <Input value={name} onChange={(e) => setName(e.target.value)} data-autofocus autoComplete="off" maxLength={80} />
        </Field>
        <Field label="Gruppe" hint="Überschrift unter der die Aufgabe in der Auswahl erscheint. Die Gruppe legt fest, welche Projekte sie listen.">
          <Select
            options={groupOptions}
            placeholder="Gruppe wählen"
            value={group}
            onChange={(e) => setGroup(e.target.value)}
          />
        </Field>
        <Field
          label="Beschreibung"
          hint={`Was zur Aufgabe gehört und welche Aufgabe sie verwechselt wird: „Briefings gehören zur Inhaltsplanung.“ ${description.length} von 300 Zeichen.`}
        >
          <Textarea rows={3} value={description} maxLength={300} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Check
          label="Standard abrechenbar"
          hint="Jedes Projekt kann dies für seine eigene Liste ändern."
          checked={billable}
          onChange={setBillable}
        />
        <FormError error={error} />
      </form>
    </Dialog>
  );
}

/** Replaces the client work standard tasks with a named list. Shown while no time uses the current list. */
function TemplateDialog({ slug, current, onClose }: { slug: string; current: string | null; onClose: () => void }) {
  const { run, pending } = useRun();
  const [choice, setChoice] = useState<string>(TASK_TEMPLATES.find((t) => t.key !== current)?.key ?? TASK_TEMPLATES[0].key);
  const [error, setError] = useState<string | null>(null);
  const chosen = TASK_TEMPLATES.find((t) => t.key === choice)!;
  return (
    <Dialog
      open
      onClose={onClose}
      width="sm"
      title="Andere Standardliste verwenden"
      description="Ersetzt die Kundenarbeit-Aufgaben, solange noch keine Zeit darauf gebucht ist. Interne Aufgaben und Abwesenheit bleiben gleich."
      footer={
        <>
          <Button variant="quiet" onClick={onClose}>
            Abbrechen
          </Button>
          <Button
            variant="primary"
            loading={pending}
            disabled={choice === current}
            onClick={() =>
              run(() => chooseTaskTemplate(slug, choice), { success: `Standardliste geändert zu ${chosen.name}.`, onOk: onClose, onError: setError })
            }
          >
            {chosen.name} verwenden
          </Button>
        </>
      }
    >
      <div className={manage.form}>
        <Field label="Liste">
          <Select
            value={choice}
            onChange={(e) => setChoice(e.target.value)}
            options={TASK_TEMPLATES.map((t) => ({ value: t.key, label: t.key === current ? `${t.name} (aktuell)` : t.name }))}
          />
        </Field>
        <p className={manage.note}>{chosen.summary}</p>
        <ul className={`${manage.note} ${styles.templateList}`}>
          {chosen.tasks.map((t) => (
            <li key={t.key}>
              {t.name} ({t.group})
            </li>
          ))}
        </ul>
        <FormError error={error} />
      </div>
    </Dialog>
  );
}
