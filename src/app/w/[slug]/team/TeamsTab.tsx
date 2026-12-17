"use client";

// The Team screen's Teams tab: the workspace's teams on the left, the chosen team on the right
// with its people and the projects it is assigned to. Owners and admins create, rename, color,
// archive and fill teams; everyone else reads them. A person added to a team joins its projects,
// and a person taken off a team leaves the projects they reached only through it.

import Link from "next/link";
import { useState } from "react";
import type { TeamListRow } from "@/server/lists";
import { addTeamMembers, archiveTeam, createTeam, removeTeamMember, updateTeam } from "@/server/groups";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { EmptyState } from "@/ui/EmptyState";
import { Field, Input } from "@/ui/Field";
import { ColorSquare } from "@/ui/GroupTag";
import { IconButton } from "@/ui/IconButton";
import { IconAdd, IconArchive, IconEdit, IconInvite, IconRemovePerson, IconRestore } from "@/ui/icons";
import { Logo } from "@/ui/Logo";
import { FormError, ROLE_LABELS, useRun } from "../_manage/shared";
import { AddPeopleDialog, ColorChoice, nextColor } from "../_groups/Checklist";
import styles from "../_groups/groups.module.css";

export type TeamView = {
  id: string;
  name: string;
  color: number;
  archived: boolean;
  memberIds: string[];
  projects: { id: string; name: string; clientName: string; clientLogoUrl: string | null; archived: boolean }[];
};

export function TeamsTab({
  slug,
  teams,
  people,
  canManage,
  selected,
  onSelect,
}: {
  slug: string;
  teams: TeamView[];
  people: TeamListRow[];
  canManage: boolean;
  selected: string;
  onSelect: (id: string) => void;
}) {
  const [creating, setCreating] = useState<number | null>(null);
  const active = teams.filter((t) => !t.archived);
  const archived = teams.filter((t) => t.archived);
  const team = teams.find((t) => t.id === selected) ?? active[0] ?? archived[0] ?? null;

  if (!teams.length) {
    return (
      <>
        <EmptyState
          title="Keine Teams"
          description="Ein Team fasst Personen zusammen, zum Beispiel SEO oder Content. Weise einem Projekt ein Team zu, dann werden dessen Personen dem Projekt zugeordnet; später hinzugefügte Personen ebenfalls."
          action={
            canManage ? (
              <Button variant="primary" icon={<IconAdd />} onClick={() => setCreating(Date.now())}>
                Neues Team
              </Button>
            ) : undefined
          }
        />
        {creating !== null ? <TeamDialog key={creating} slug={slug} defaultColor={1} onClose={() => setCreating(null)} onCreated={onSelect} /> : null}
      </>
    );
  }

  const item = (t: TeamView) => (
    <li key={t.id}>
      <button
        type="button"
        className={styles.teamItem}
        aria-current={team?.id === t.id ? "true" : undefined}
        data-archived={t.archived ? "" : undefined}
        onClick={() => onSelect(t.id)}
      >
        <ColorSquare color={t.color} size={12} />
        <span className={styles.teamName}>{t.name}</span>
        <span className={styles.teamCount} aria-label={`${t.memberIds.length} Personen`}>
          {t.memberIds.length}
        </span>
      </button>
    </li>
  );

  return (
    <div className={styles.teams}>
      <div>
        <ul className={styles.teamList} aria-label="Teams">
          {active.map(item)}
          {archived.length ? (
            <li aria-hidden="true">
              <p className={styles.listHeading}>Archiviert</p>
            </li>
          ) : null}
          {archived.map(item)}
        </ul>
        {canManage ? (
          <div style={{ marginTop: "var(--space-3)" }}>
            <Button size="sm" icon={<IconAdd size={16} />} onClick={() => setCreating(Date.now())}>
              Neues Team
            </Button>
          </div>
        ) : null}
      </div>
      {team ? <TeamPanel key={team.id} slug={slug} team={team} people={people} canManage={canManage} /> : null}
      {creating !== null ? (
        <TeamDialog
          key={creating}
          slug={slug}
          defaultColor={nextColor(teams.map((t) => t.color))}
          onClose={() => setCreating(null)}
          onCreated={onSelect}
        />
      ) : null}
    </div>
  );
}

function TeamPanel({ slug, team, people, canManage }: { slug: string; team: TeamView; people: TeamListRow[]; canManage: boolean }) {
  const { run, pending } = useRun();
  const [editing, setEditing] = useState<number | null>(null);
  const [adding, setAdding] = useState<number | null>(null);
  const byId = new Map(people.map((p) => [p.id, p]));
  const members = team.memberIds
    .map((id) => byId.get(id))
    .filter((p): p is TeamListRow => Boolean(p))
    .sort((a, b) => a.name.localeCompare(b.name));
  const addable = people.filter((p) => !p.archived && !team.memberIds.includes(p.id));

  return (
    <section className={styles.panel} aria-labelledby={`team-${team.id}`}>
      <div className={styles.panelHead}>
        <ColorSquare color={team.color} size={16} />
        <h2 className={styles.panelTitle} id={`team-${team.id}`}>
          {team.name}
        </h2>
        {team.archived ? <span className={styles.rowMeta}>Archiviert</span> : null}
        {canManage ? (
          <div className={styles.panelActions}>
            <IconButton size="sm" variant="secondary" label="Team bearbeiten" icon={<IconEdit size={16} />} onClick={() => setEditing(Date.now())} />
            <IconButton
              size="sm"
              variant="secondary"
              label={team.archived ? "Team wiederherstellen" : "Team archivieren"}
              icon={team.archived ? <IconRestore size={16} /> : <IconArchive size={16} />}
              disabled={pending}
              onClick={() => {
                if (
                  !team.archived &&
                  team.projects.length > 0 &&
                  !window.confirm(
                    `${team.name} archivieren? Die Personen verlassen ${team.projects.length === 1 ? "das Projekt" : `die ${team.projects.length} Projekte`}, die sie nur über dieses Team erreichen. Beim Wiederherstellen des Teams werden sie erneut zugeordnet.`,
                  )
                ) {
                  return;
                }
                run(() => archiveTeam(slug, team.id, !team.archived), { success: team.archived ? "Team wiederhergestellt." : "Team archiviert." });
              }}
            />
          </div>
        ) : null}
      </div>
      {team.archived ? <p className={styles.note}>Ein archiviertes Team gewährt niemandem Zugriff auf seine Projekte. Stell es wieder her, um die Personen erneut zuzuordnen.</p> : null}

      <div className={styles.panelSection}>
        <div className={styles.sectionHead}>
          <h3 className={styles.sectionTitle}>
            Personen <span className={styles.figure}>{members.length}</span>
          </h3>
          {canManage ? (
            <span className={styles.sectionAction}>
              <Button size="sm" icon={<IconInvite size={16} />} disabled={!addable.length} onClick={() => setAdding(Date.now())}>
                Personen hinzufügen
              </Button>
            </span>
          ) : null}
        </div>
        {members.length ? (
          <ul className={styles.rows}>
            {members.map((p) => (
              <li key={p.id} className={styles.row}>
                <Avatar name={p.name} src={p.avatarUrl} size={20} />
                <span className={styles.rowName}>{p.name}</span>
                <span className={styles.rowMeta}>{ROLE_LABELS[p.role]}</span>
                {p.archived ? <span className={styles.rowMeta}>Archiviert</span> : null}
                {canManage ? (
                  <span className={styles.rowEnd}>
                    <IconButton
                      size="sm"
                      label={`${p.name} aus ${team.name} entfernen`}
                      icon={<IconRemovePerson size={16} />}
                      disabled={pending}
                      onClick={() => run(() => removeTeamMember(slug, team.id, p.id), { success: `${p.name} aus ${team.name} entfernt.` })}
                    />
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.note}>Keine Personen in diesem Team.</p>
        )}
      </div>

      <div className={styles.panelSection}>
        <div className={styles.sectionHead}>
          <h3 className={styles.sectionTitle}>
            Projekte <span className={styles.figure}>{team.projects.length}</span>
          </h3>
        </div>
        {team.projects.length ? (
          <ul className={styles.rows}>
            {team.projects.map((p) => (
              <li key={p.id} className={styles.row}>
                <Logo name={p.clientName} src={p.clientLogoUrl} size={20} />
                <Link href={`/w/${slug}/projects/${p.id}?tab=people`} className={styles.rowName}>
                  {p.clientName}
                  <span className={styles.rowMeta}> {p.name}</span>
                </Link>
                {p.archived ? <span className={styles.rowMeta}>Archiviert</span> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.note}>Keinem Projekt zugewiesen. Ordne das Team auf dem Tab Personen eines Projekts zu.</p>
        )}
      </div>

      {editing !== null ? <TeamDialog key={editing} slug={slug} team={team} onClose={() => setEditing(null)} /> : null}
      {adding !== null ? (
        <AddPeopleDialog
          title={`Personen zu ${team.name} hinzufügen`}
          description={
            team.projects.length
              ? `Die Personen werden auch ${team.projects.length === 1 ? "dem Projekt" : `den ${team.projects.length} Projekten`} zugeordnet, an denen dieses Team beteiligt ist.`
              : undefined
          }
          people={addable.map((p) => ({ id: p.id, label: p.name, meta: ROLE_LABELS[p.role], avatarUrl: p.avatarUrl, person: true }))}
          pending={pending}
          onClose={() => setAdding(null)}
          onAdd={(ids) =>
            run(() => addTeamMembers(slug, team.id, ids), {
              success: ids.length === 1 ? "Person hinzugefügt." : `${ids.length} Personen hinzugefügt.`,
              onOk: () => setAdding(null),
            })
          }
        />
      ) : null}
    </section>
  );
}

function TeamDialog({
  slug,
  team,
  defaultColor = 1,
  onClose,
  onCreated,
}: {
  slug: string;
  team?: TeamView;
  defaultColor?: number;
  onClose: () => void;
  onCreated?: (id: string) => void;
}) {
  const { run, pending } = useRun();
  const [name, setName] = useState(team?.name ?? "");
  const [color, setColor] = useState(team?.color ?? defaultColor);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog
      open
      onClose={onClose}
      width="sm"
      title={team ? "Team bearbeiten" : "Neues Team"}
      footer={
        <>
          <Button variant="quiet" onClick={onClose}>
            Abbrechen
          </Button>
          <Button variant="primary" type="submit" form="team-form" loading={pending}>
            {team ? "Team speichern" : "Team anlegen"}
          </Button>
        </>
      }
    >
      <form
        id="team-form"
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          if (team) {
            run(() => updateTeam(slug, team.id, { name, color }), { success: "Team gespeichert.", onError: setError, onOk: onClose });
          } else {
            run(() => createTeam(slug, { name, color }), {
              success: `${name.trim()} angelegt.`,
              onError: setError,
              onOk: (r) => {
                onClose();
                onCreated?.(r.id);
              },
            });
          }
        }}
      >
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="SEO" autoFocus />
        </Field>
        <Field label="Farbe">
          <ColorChoice value={color} onChange={setColor} name="Team" />
        </Field>
        <FormError error={error} />
      </form>
    </Dialog>
  );
}
