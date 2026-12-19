"use client";

// Projektgruppen aus der Werkzeugleiste der Projektliste (Inhaber und Administratoren).

import { useState } from "react";
import {
  addProjectsToGroup,
  archiveProjectGroup,
  createProjectGroup,
  reorderProjectGroups,
  updateProjectGroup,
} from "@/server/groups";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { Field, Input } from "@/ui/Field";
import { ColorSquare } from "@/ui/GroupTag";
import { IconButton } from "@/ui/IconButton";
import { IconAdd, IconArchive, IconEdit, IconMoveDown, IconMoveUp, IconRestore } from "@/ui/icons";
import { Tooltip } from "@/ui/Tooltip";
import { FormError, useRun } from "../_manage/shared";
import { ColorChoice, CheckList, nextColor } from "../_groups/Checklist";
import styles from "../_groups/groups.module.css";

export type ProjectGroupRow = { id: string; name: string; color: number; archived: boolean; sortOrder: number; projectIds: string[] };

type ProjectChoice = { id: string; name: string; clientName: string };

export function ProjectGroupsDialog({
  slug,
  groups,
  projects,
  onClose,
  onShow,
}: {
  slug: string;
  groups: ProjectGroupRow[];
  projects: ProjectChoice[];
  onClose: () => void;
  /** Shows the Projects screen filtered by the group. */
  onShow: (groupId: string) => void;
}) {
  const { run, pending } = useRun();
  const [mode, setMode] = useState<{ kind: "list" } | { kind: "edit"; group: ProjectGroupRow | null } | { kind: "fill"; group: ProjectGroupRow }>({
    kind: "list",
  });
  const active = groups.filter((g) => !g.archived);
  const archived = groups.filter((g) => g.archived);

  if (mode.kind === "edit") {
    return (
      <GroupForm
        slug={slug}
        group={mode.group}
        defaultColor={nextColor(groups.map((g) => g.color))}
        onDone={() => setMode({ kind: "list" })}
        onClose={onClose}
      />
    );
  }
  if (mode.kind === "fill") {
    return <FillGroup slug={slug} group={mode.group} projects={projects} onDone={() => setMode({ kind: "list" })} onClose={onClose} />;
  }

  const move = (index: number, by: -1 | 1) => {
    const ids = active.map((g) => g.id);
    const [id] = ids.splice(index, 1);
    ids.splice(index + by, 0, id);
    run(() => reorderProjectGroups(slug, ids), { success: "Reihenfolge gespeichert." });
  };

  const row = (g: ProjectGroupRow, index: number | null) => (
    <li key={g.id} className={styles.row}>
      <ColorSquare color={g.color} size={12} />
      <Tooltip label={`Projekte in ${g.name} zeigen`}>
        <button type="button" className={styles.nameButton} onClick={() => onShow(g.id)}>
          {g.name}
        </button>
      </Tooltip>
      <span className={styles.rowMeta}>{g.projectIds.length === 1 ? "1 Projekt" : `${g.projectIds.length} Projekte`}</span>
      <span className={styles.rowEnd}>
        {index !== null ? (
          <>
            <IconButton size="sm" label={`${g.name} nach oben`} icon={<IconMoveUp size={16} />} disabled={pending || index === 0} onClick={() => move(index, -1)} />
            <IconButton
              size="sm"
              label={`${g.name} nach unten`}
              icon={<IconMoveDown size={16} />}
              disabled={pending || index === active.length - 1}
              onClick={() => move(index, 1)}
            />
          </>
        ) : null}
        {!g.archived ? <IconButton size="sm" label={`Projekte zu ${g.name} hinzufügen`} icon={<IconAdd size={16} />} onClick={() => setMode({ kind: "fill", group: g })} /> : null}
        <IconButton size="sm" label={`${g.name} bearbeiten`} icon={<IconEdit size={16} />} onClick={() => setMode({ kind: "edit", group: g })} />
        <IconButton
          size="sm"
          label={g.archived ? `${g.name} wiederherstellen` : `${g.name} archivieren`}
          icon={g.archived ? <IconRestore size={16} /> : <IconArchive size={16} />}
          disabled={pending}
          onClick={() => run(() => archiveProjectGroup(slug, g.id, !g.archived), { success: g.archived ? "Gruppe wiederhergestellt." : "Gruppe archiviert." })}
        />
      </span>
    </li>
  );

  return (
    <Dialog
      open
      onClose={onClose}
      title="Projektgruppen"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Schließen
          </Button>
          {groups.length ? (
            <Button variant="primary" icon={<IconAdd />} onClick={() => setMode({ kind: "edit", group: null })}>
              Neue Gruppe
            </Button>
          ) : null}
        </>
      }
    >
      {groups.length ? (
        <div className={styles.panelSection}>
          <ul className={styles.rows} aria-label="Projektgruppen">
            {active.map((g, i) => row(g, i))}
          </ul>
          {archived.length ? (
            <>
              <h3 className={styles.sectionTitle}>Archiviert</h3>
              <ul className={styles.rows} aria-label="Archivierte Projektgruppen">
                {archived.map((g) => row(g, null))}
              </ul>
            </>
          ) : null}
        </div>
      ) : (
        <p className={styles.note}>
          Noch keine Projektgruppen.{" "}
          <button type="button" className={styles.nameButton} onClick={() => setMode({ kind: "edit", group: null })}>
            Neue Gruppe
          </button>
        </p>
      )}
    </Dialog>
  );
}

function GroupForm({
  slug,
  group,
  defaultColor,
  onDone,
  onClose,
}: {
  slug: string;
  group: ProjectGroupRow | null;
  defaultColor: number;
  onDone: () => void;
  onClose: () => void;
}) {
  const { run, pending } = useRun();
  const [name, setName] = useState(group?.name ?? "");
  const [color, setColor] = useState(group?.color ?? defaultColor);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog
      open
      onClose={onClose}
      width="sm"
      title={group ? "Projektgruppe bearbeiten" : "Neue Projektgruppe"}
      footer={
        <>
          <Button variant="secondary" onClick={onDone}>
            Zurück
          </Button>
          <Button variant="primary" type="submit" form="project-group-form" loading={pending}>
            {group ? "Sichern" : "Anlegen"}
          </Button>
        </>
      }
    >
      <form
        id="project-group-form"
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          run(() => (group ? updateProjectGroup(slug, group.id, { name, color }) : createProjectGroup(slug, { name, color })), {
            success: group ? "Gruppe gespeichert." : `${name.trim()} angelegt.`,
            onError: setError,
            onOk: onDone,
          });
        }}
      >
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Websites" autoFocus />
        </Field>
        <Field label="Farbe">
          <ColorChoice value={color} onChange={setColor} name="Gruppe" />
        </Field>
        <FormError error={error} />
      </form>
    </Dialog>
  );
}

function FillGroup({
  slug,
  group,
  projects,
  onDone,
  onClose,
}: {
  slug: string;
  group: ProjectGroupRow;
  projects: ProjectChoice[];
  onDone: () => void;
  onClose: () => void;
}) {
  const { run, pending } = useRun();
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const items = projects
    .filter((p) => !group.projectIds.includes(p.id))
    .sort((a, b) => a.clientName.localeCompare(b.clientName) || a.name.localeCompare(b.name))
    .map((p) => ({ id: p.id, label: `${p.clientName} / ${p.name}` }));
  return (
    <Dialog
      open
      onClose={onClose}
      width="sm"
      title={`Projekte zu ${group.name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onDone}>
            Zurück
          </Button>
          <Button
            variant="primary"
            loading={pending}
            disabled={chosen.size === 0}
            onClick={() =>
              run(() => addProjectsToGroup(slug, group.id, [...chosen]), {
                success: chosen.size === 1 ? "Projekt hinzugefügt." : `${chosen.size} Projekte hinzugefügt.`,
                onOk: onDone,
              })
            }
          >
            Hinzufügen
          </Button>
        </>
      }
    >
      <CheckList
        items={items}
        chosen={chosen}
        label="Projekte"
        empty="Alle aktiven Projekte sind in dieser Gruppe."
        onToggle={(id, on) =>
          setChosen((s) => {
            const n = new Set(s);
            if (on) n.add(id);
            else n.delete(id);
            return n;
          })
        }
      />
    </Dialog>
  );
}
