"use client";

import Link from "next/link";
import { useOptimistic, useState } from "react";
import { completeMoneyInput, formatHours, formatMoney, moneyInputValue, parseOptionalMoney, sanitizeMoneyInput } from "@/domain/money";
import {
  addRetainerTerms,
  archiveProject,
  setProjectMembers,
  setProjectTasks,
  updateRetainerTerms,
  type ProjectType,
} from "@/server/projects";
import { setProjectRate } from "@/server/rates";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { IconButton } from "@/ui/IconButton";
import { Logo } from "@/ui/Logo";
import { IconAdd, IconArchive, IconBack, IconEdit, IconInvite, IconRemovePerson, IconRestore } from "@/ui/icons";
import { Dialog } from "@/ui/Dialog";
import { EmptyState } from "@/ui/EmptyState";
import { Field, Input, MoneyInput } from "@/ui/Field";
import { Select } from "@/ui/Select";
import { Table, type TableColumn } from "@/ui/Table";
import { Truncate } from "@/ui/columns/Truncate";
import { Tabs } from "@/ui/Tabs";
import {
  FormError,
  ROLE_LABELS,
  TYPE_LABELS,
  formatDate,
  formatMonth,
  rolloverText,
  useRun,
} from "../../_manage/shared";
import styles from "../../_manage/manage.module.css";
import { ProjectDialog, ROLLOVER_OPTIONS } from "../ProjectDialog";
import type { Contract, ContractPerson } from "../../_contracts/ContractDialog";
import { ContractTab } from "./ContractTab";
import { BillingTab } from "./BillingTab";
import type { ProjectBillingMonth } from "@/server/billings";
import { AddTeam, GroupsLine, TaskGroupHours, TasksByGroup, TeamsOnProject } from "./ProjectGroups";
import { AsanaLinksRow, AsanaTaskHoursSection, type ProjectAsanaData } from "./ProjectAsana";
import { ProjectUsageLine, type ProjectUsage } from "./ProjectUsage";
import { BudgetSummary } from "../../_budget/BudgetSummary";
import type { ProjectReportRow } from "@/domain/reports/projects";

type Terms = { id: string; startsOn: string; monthlyMinutes: number; monthlyFeeCents: number | null; rolloverMonths: number };
type Person = { id: string; name: string; email: string; role: string; archived: boolean; avatarUrl: string | null };
type PersonRow = { memberId: string; isManager: boolean; rateCents: number | null; direct?: boolean };
type TeamOption = { id: string; name: string; color: number; archived: boolean; memberIds: string[] };
type GroupOption = { id: string; name: string; color: number; archived: boolean };
type TaskGroupOption = { id: string; name: string; kind: string; sortOrder: number };
type TaskRow = { taskId: string; billable: boolean };
type TaskOption = { id: string; name: string; billableDefault: boolean; archived: boolean };

export type ProjectData = {
  /** Billed amounts by month: owner, admin and a managing manager on client work; null otherwise. */
  billing: { months: ProjectBillingMonth[]; currentMonth: string; canEdit: boolean } | null;
  project: {
    id: string;
    name: string;
    type: ProjectType;
    clientId: string;
    openToAll: boolean;
    archived: boolean;
    budgetMinutes: number | null;
    budgetSource: "set" | "estimated" | null;
    budgetCents: number | null;
    startsOn: string | null;
    endsOn: string | null;
  };
  clients: { id: string; name: string; archived: boolean; logoUrl?: string | null }[];
  tasks: TaskRow[];
  allTasks: TaskOption[];
  people: PersonRow[];
  allPeople: Person[];
  projectRateCents: number | null;
  terms: Terms[];
  contracts: Contract[];
  contractPeople: ContractPerson[];
  /** Today in the workspace's time zone. */
  today: string;
  /** The project's row of the Projects report: fixed fee and hourly, for owner, admin and its managers. */
  budget: ProjectReportRow | null;
  teams: TeamOption[];
  /** Teams assigned to the project. */
  teamIds: string[];
  projectGroups: GroupOption[];
  /** The project's groups. */
  groupIds: string[];
  taskGroups: TaskGroupOption[];
  /** Task id to its group id. */
  taskGroupOf: Record<string, string | null>;
  /** Task id to its order inside its group. */
  taskOrder: Record<string, number>;
  hiddenGroupIds: string[];
  /** First day of the month the hours by task group cover. */
  month: string;
  monthByGroup: { groupId: string | null; minutes: number }[];
  /** The hours count every person's entries; false when they count only the caller's own. */
  seesAllEntries: boolean;
  /** Linked Asana projects and hours by Asana task for the month. */
  asana: ProjectAsanaData;
  hubspot?: { dealId: string; name: string; url: string | null }[];
};

export function ProjectScreen({
  slug,
  data,
  canEdit,
  canSetManager,
  seesMoney,
  showContract,
  initialTab,
  usage,
  seesCost = false,
}: {
  slug: string;
  data: ProjectData;
  /** Owner only: margin in the budget block. */
  seesCost?: boolean;
  canEdit: boolean;
  canSetManager: boolean;
  seesMoney: boolean;
  /** Owner, admin or a managing manager, on a billable project. */
  showContract: boolean;
  initialTab?: string;
  /** AI usage on the project in the month shown. */
  usage?: ProjectUsage | null;
}) {
  const { project } = data;
  const showTerms = seesMoney && project.type === "retainer";
  const allowed = [...(showTerms ? ["terms"] : []), ...(showContract ? ["contract"] : []), ...(data.billing ? ["billing"] : []), "tasks", "people"];
  const [tab, setTab] = useState(initialTab && allowed.includes(initialTab) ? initialTab : showTerms ? "terms" : "tasks");
  const [editing, setEditing] = useState(false);
  const [editKey, setEditKey] = useState(0);
  const { run, pending } = useRun();
  const client = data.clients.find((c) => c.id === project.clientId);

  const dates =
    project.startsOn || project.endsOn
      ? `${project.startsOn ? formatDate(project.startsOn) : "Kein Beginn"} bis ${project.endsOn ? formatDate(project.endsOn) : "kein Ende"}`
      : null;
  const current = currentOf(data.terms);

  const tabs = [
    ...(showTerms ? [{ value: "terms", label: "Konditionen", count: data.terms.length }] : []),
    ...(showContract ? [{ value: "contract", label: "Vertrag" }] : []),
    ...(data.billing ? [{ value: "billing", label: "Abrechnung", count: data.billing.months.filter((x) => x.cents !== null).length }] : []),
    { value: "tasks", label: "Aufgaben", count: data.tasks.length },
    { value: "people", label: "Personen", count: data.people.length },
  ];

  return (
    <div className={`${styles.page} ${styles.narrow}`}>
      <Link href={`/w/${slug}/projects`} className={styles.back}>
        <IconBack />
        Projekte
      </Link>

      <div className={styles.head}>
        <div className={styles.titleBlock}>
          <h1 className={styles.title}>{project.name}</h1>
          <p className={`${styles.subtitle} ${styles.subtitleWithMark}`}>
            {client ? <Logo name={client.name} src={client.logoUrl} size={16} /> : null}
            <span>
              {client?.name ?? "Unbekannter Kunde"}, {TYPE_LABELS[project.type]}
              {project.archived ? ", archiviert" : ""}
            </span>
          </p>
          <GroupsLine slug={slug} projectId={project.id} groups={data.projectGroups} groupIds={data.groupIds} canEdit={canEdit} />
          {(data.hubspot ?? []).map((deal) =>
            deal.url ? (
              <p key={deal.dealId} className={styles.subtitle}>
                <a href={deal.url} target="_blank" rel="noreferrer">
                  In HubSpot öffnen: {deal.name}
                </a>
              </p>
            ) : null,
          )}
        </div>
        {canEdit ? (
          <div className={styles.actions}>
            <IconButton
              variant="secondary"
              label="Projekt bearbeiten"
              icon={<IconEdit />}
              onClick={() => {
                setEditKey((k) => k + 1);
                setEditing(true);
              }}
            />
            <IconButton
              variant="secondary"
              label={project.archived ? "Projekt wiederherstellen" : "Projekt archivieren"}
              icon={project.archived ? <IconRestore /> : <IconArchive />}
              disabled={pending}
              onClick={() =>
                run(() => archiveProject(slug, project.id, !project.archived), {
                  success: project.archived ? "Projekt wiederhergestellt." : "Projekt archiviert.",
                })
              }
            />
          </div>
        ) : null}
      </div>

      {data.budget ? <BudgetSummary slug={slug} row={data.budget} canEdit={canEdit} seesCost={seesCost} /> : null}

      <dl className={styles.details}>
        <Detail label="Wer Zeit erfasst">{project.openToAll ? "Alle im Workspace" : "Zugewiesene Personen"}</Detail>
        {showTerms ? (
          <Detail label="Dieser Monat">
            {current ? (
              <>
                {formatHours(current.monthlyMinutes)}
                {current.monthlyFeeCents !== null ? <span className={styles.muted}> für {formatMoney(current.monthlyFeeCents)}</span> : null}
              </>
            ) : (
              <span className={styles.faint}>Keine Konditionen</span>
            )}
          </Detail>
        ) : null}
        {!data.budget && (project.type === "fixed_fee" || project.type === "hourly") ? (
          <Detail label="Zeitraum">{dates ?? <span className={styles.faint}>Keiner</span>}</Detail>
        ) : null}
        <AsanaLinksRow slug={slug} projectId={project.id} data={data.asana} />
      </dl>

      <TaskGroupHours
        slug={slug}
        projectId={project.id}
        month={data.month}
        rows={data.monthByGroup}
        taskGroups={data.taskGroups}
        seesAll={data.seesAllEntries}
      />
      {usage ? (
        <ProjectUsageLine
          slug={slug}
          projectId={project.id}
          monthLabel={new Date(`${data.month}T00:00:00Z`).toLocaleDateString("de-DE", { timeZone: "UTC", month: "long", year: "numeric" })}
          usage={usage}
        />
      ) : null}
      <AsanaTaskHoursSection
        monthLabel={new Date(`${data.month}T00:00:00Z`).toLocaleDateString("de-DE", { timeZone: "UTC", month: "long", year: "numeric" })}
        rows={data.asana.hours}
        hasEstimates={data.asana.hasEstimates}
        seesAll={data.seesAllEntries}
        entriesHref={(gid) => asanaEntriesHref(slug, project.id, data.month, gid)}
      />

      <Tabs aria-label="Projektbereiche" value={tab} onChange={setTab} items={tabs}>
        {tab === "terms" ? (
          <TermsTab slug={slug} projectId={project.id} terms={data.terms} canEdit={canEdit} />
        ) : tab === "contract" ? (
          <ContractTab slug={slug} projectId={project.id} contracts={data.contracts} people={data.contractPeople} today={data.today} />
        ) : tab === "billing" && data.billing ? (
          <BillingTab
            slug={slug}
            projectId={project.id}
            isRetainer={project.type === "retainer"}
            months={data.billing.months}
            currentMonth={data.billing.currentMonth}
            canEdit={data.billing.canEdit}
          />
        ) : tab === "tasks" ? (
          <TasksTab slug={slug} projectId={project.id} rows={data.tasks} options={data.allTasks} canEdit={canEdit} data={data} />
        ) : (
          <PeopleTab
            slug={slug}
            data={data}
            projectId={project.id}
            rows={data.people}
            people={data.allPeople}
            projectRateCents={data.projectRateCents}
            canEdit={canEdit}
            canSetManager={canSetManager}
            seesMoney={seesMoney}
          />
        )}
      </Tabs>

      {canEdit ? (
        <ProjectDialog
          key={editKey}
          slug={slug}
          open={editing}
          onClose={() => setEditing(false)}
          clients={data.clients}
          project={project}
          canChangeType={canSetManager}
        />
      ) : null}
    </div>
  );
}

/** The Time report's entries for one Asana task on this project in the month. */
function asanaEntriesHref(slug: string, projectId: string, month: string, gid: string): string {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const params = new URLSearchParams({ from: month, to: last, project: projectId, view: "entries", asana: gid });
  return `/w/${slug}/reports/time?${params.toString()}`;
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className={styles.detail}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function currentOf(terms: Terms[]): Terms | null {
  if (!terms.length) return null;
  const d = new Date();
  const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
  return terms.filter((t) => t.startsOn <= month).at(-1) ?? terms[0];
}

/* Tasks */

function TasksTab({
  slug,
  projectId,
  rows: serverRows,
  options,
  canEdit,
  data,
}: {
  slug: string;
  projectId: string;
  rows: TaskRow[];
  options: TaskOption[];
  canEdit: boolean;
  data: ProjectData;
}) {
  const { run, pending } = useRun();
  const [adding, setAdding] = useState("");
  const [rows, setRows] = useOptimistic(serverRows);
  const byId = new Map(options.map((t) => [t.id, t]));
  const sorted = [...rows].sort((a, b) => (byId.get(a.taskId)?.name ?? "").localeCompare(byId.get(b.taskId)?.name ?? ""));
  const available = options.filter((t) => !t.archived && !rows.some((r) => r.taskId === t.id));

  const save = (next: TaskRow[], success: string) =>
    run(() => setProjectTasks(slug, projectId, next), { success, optimistic: () => setRows(next) });

  return (
    <div className={styles.stack}>
      {sorted.length ? (
        <TasksByGroup
          slug={slug}
          projectId={projectId}
          rows={sorted}
          taskName={(id) => byId.get(id)?.name ?? "Unbekannte Aufgabe"}
          taskArchived={(id) => byId.get(id)?.archived ?? false}
          taskGroups={data.taskGroups}
          taskGroupOf={data.taskGroupOf}
          taskOrder={data.taskOrder}
          hiddenGroupIds={data.hiddenGroupIds}
          canEdit={canEdit}
          pending={pending}
          onBillable={(taskId, billable) => save(rows.map((x) => (x.taskId === taskId ? { ...x, billable } : x)), "Aufgabe gespeichert.")}
          onRemove={(taskId) => save(rows.filter((x) => x.taskId !== taskId), "Aufgabe entfernt.")}
        />
      ) : (
        <EmptyState title="Noch keine Aufgaben" description={canEdit ? "Wähle unten eine Aufgabe." : "Keine Aufgaben."} />
      )}
      {canEdit ? (
        <div className={styles.addRow}>
          <Select
            size="sm"
            aria-label="Aufgabe hinzufügen"
            value={adding}
            onChange={(e) => setAdding(e.target.value)}
            placeholder={available.length ? "Aufgabe wählen" : "Alle Aufgaben sind hinzugefügt"}
            options={available.map((t) => ({ value: t.id, label: t.name }))}
            disabled={!available.length}
          />
          <IconButton
            size="sm"
            variant="primary"
            label="Aufgabe hinzufügen"
            icon={<IconAdd size={16} />}
            disabled={!adding || pending}
            onClick={() => {
              const t = byId.get(adding);
              if (!t) return;
              save([...rows, { taskId: t.id, billable: t.billableDefault }], `${t.name} hinzugefügt.`);
              setAdding("");
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

/* People */

function PeopleTab({
  slug,
  data,
  projectId,
  rows: serverRows,
  people,
  projectRateCents,
  canEdit,
  canSetManager,
  seesMoney,
}: {
  slug: string;
  data: ProjectData;
  projectId: string;
  rows: PersonRow[];
  people: Person[];
  projectRateCents: number | null;
  canEdit: boolean;
  canSetManager: boolean;
  seesMoney: boolean;
}) {
  const { run, pending } = useRun();
  const [adding, setAdding] = useState("");
  const [rows, setRows] = useOptimistic(serverRows);
  const [projectRate, setProjectRateText] = useState(moneyInputValue(projectRateCents));
  const [rateError, setRateError] = useState<string | null>(null);
  const byId = new Map(people.map((p) => [p.id, p]));
  const sorted = [...rows].sort((a, b) => (byId.get(a.memberId)?.name ?? "").localeCompare(byId.get(b.memberId)?.name ?? ""));
  const available = people.filter((p) => !p.archived && !rows.some((r) => r.memberId === p.id));
  const editRates = canEdit && seesMoney;
  const projectTeams = data.teams.filter((t) => data.teamIds.includes(t.id));
  const teamsOf = (memberId: string) => projectTeams.filter((t) => !t.archived && t.memberIds.includes(memberId)).map((t) => t.name);

  const save = (next: PersonRow[], success: string) =>
    run(() => setProjectMembers(slug, projectId, next), { success, optimistic: () => setRows(next) });

  function saveRate(r: PersonRow, text: string) {
    const parsed = parseOptionalMoney(text);
    if (!parsed.ok) {
      run(async () => ({ ok: false as const, error: parsed.error }));
      return;
    }
    if (parsed.value === r.rateCents) return;
    save(
      rows.map((x) => (x.memberId === r.memberId ? { ...x, rateCents: parsed.value } : x)),
      "Satz gespeichert.",
    );
  }

  const columns: TableColumn<PersonRow>[] = [
    {
      key: "name",
      header: "Person",
      render: (r) => {
        const p = byId.get(r.memberId);
        return (
          <span className={styles.nameCell}>
            <Avatar name={p?.name ?? "?"} src={p?.avatarUrl ?? null} size={20} />
            <Truncate text={p?.name ?? "Unbekannte Person"} />
            {p?.archived ? <span className={styles.tag}>Archiviert</span> : null}
            {teamsOf(r.memberId).length ? <span className={styles.faint} style={{ fontSize: "var(--text-xs)" }}>{teamsOf(r.memberId).join(", ")}</span> : null}
          </span>
        );
      },
    },
    {
      key: "role",
      header: "Rolle",
      width: "96px",
      hideOnMobile: true,
      render: (r) => <span className={styles.muted}>{ROLE_LABELS[byId.get(r.memberId)?.role ?? ""] ?? ""}</span>,
    },
    {
      key: "manager",
      header: "Verwaltet",
      width: "88px",
      render: (r) => (
        <input
          type="checkbox"
          className={styles.checkbox}
          aria-label={`${byId.get(r.memberId)?.name ?? "Person"} verwaltet dieses Projekt`}
          checked={r.isManager}
          disabled={!canSetManager || pending}
          title={canSetManager ? undefined : "Nur Inhaber oder Administrator können das ändern."}
          onChange={(e) =>
            save(
              rows.map((x) => (x.memberId === r.memberId ? { ...x, isManager: e.target.checked } : x)),
              e.target.checked ? "Verwaltung gesetzt." : "Verwaltung entfernt.",
            )
          }
        />
      ),
    },
    ...(seesMoney
      ? [
          {
            key: "rate",
            header: "Satz im Projekt",
            width: "168px",
            numeric: true,
            hideOnMobile: true,
            render: (r: PersonRow) =>
              editRates ? (
                <Input
                  key={`${r.memberId}-${r.rateCents}`}
                  className={styles.cellInput}
                  aria-label={`${byId.get(r.memberId)?.name ?? "Person"} Satz im Projekt`}
                  defaultValue={moneyInputValue(r.rateCents)}
                  placeholder={projectRateCents !== null ? moneyInputValue(projectRateCents) : "Standard"}
                  inputMode="decimal"
                  disabled={pending}
                  onChange={(e) => {
                    const next = sanitizeMoneyInput(e.target.value);
                    if (next !== e.target.value) e.target.value = next;
                  }}
                  onBlur={(e) => {
                    e.target.value = completeMoneyInput(e.target.value);
                    saveRate(r, e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                  }}
                />
              ) : r.rateCents !== null ? (
                formatMoney(r.rateCents)
              ) : (
                <span className={styles.faint}>Standard</span>
              ),
          },
        ]
      : []),
    ...(canEdit
      ? [
          {
            key: "actions",
            header: <span className="visually-hidden">Aktionen</span>,
            label: "Aktionen",
            fixed: true,
            width: "64px",
            render: (r: PersonRow) => (
              <div className={styles.rowActions}>
                <IconButton
                  size="sm"
                  label={
                    r.direct === false
                      ? `${byId.get(r.memberId)?.name ?? "Diese Person"} ist über ${teamsOf(r.memberId).join(" und ") || "ein Team"} im Projekt. Entferne das Team oder nimm die Person dort heraus.`
                      : `${byId.get(r.memberId)?.name ?? "Person"} aus dem Projekt entfernen`
                  }
                  icon={<IconRemovePerson size={16} />}
                  disabled={pending || (r.isManager && !canSetManager) || r.direct === false}
                  onClick={() => save(rows.filter((x) => x.memberId !== r.memberId), "Person entfernt.")}
                />
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className={styles.stack}>
      {editRates ? (
        <form
          className={styles.rateForm}
          onSubmit={(e) => {
            e.preventDefault();
            setRateError(null);
            const parsed = parseOptionalMoney(projectRate);
            if (!parsed.ok) {
              setRateError(parsed.error);
              return;
            }
            run(() => setProjectRate(slug, projectId, parsed.value), {
              success: parsed.value === null ? "Projektsatz entfernt." : "Projektsatz gespeichert.",
              onError: setRateError,
            });
          }}
        >
          <Field
            label="Projektsatz"
            error={rateError ?? undefined}
          >
            <MoneyInput value={projectRate} onChange={setProjectRateText} placeholder="0,00" />
          </Field>
          <Button type="submit" disabled={pending}>
            Satz sichern
          </Button>
        </form>
      ) : null}

      {sorted.length ? (
        <Table tableKey="project.people" caption="Personen im Projekt" columns={columns} rows={sorted} rowKey={(r) => r.memberId} />
      ) : (
        <EmptyState
          title="Noch keine Personen"
          description={canEdit ? "Weise unten eine Person oder ein Team zu." : "Keine Personen zugewiesen."}
        />
      )}
      <TeamsOnProject slug={slug} projectId={projectId} teams={data.teams} teamIds={data.teamIds} canEdit={canEdit} />
      {canEdit ? (
        <div className={styles.addRow}>
          <Select
            size="sm"
            aria-label="Person zuweisen"
            value={adding}
            onChange={(e) => setAdding(e.target.value)}
            placeholder={available.length ? "Person wählen" : "Alle sind zugewiesen"}
            options={available.map((p) => ({ value: p.id, label: p.name }))}
            disabled={!available.length}
          />
          <IconButton
            size="sm"
            variant="primary"
            label="Person zuweisen"
            icon={<IconInvite size={16} />}
            disabled={!adding || pending}
            onClick={() => {
              const p = byId.get(adding);
              if (!p) return;
              save([...rows, { memberId: p.id, isManager: false, rateCents: null }], `${p.name} zugewiesen.`);
              setAdding("");
            }}
          />
          <AddTeam slug={slug} projectId={projectId} teams={data.teams} teamIds={data.teamIds} />
        </div>
      ) : null}
    </div>
  );
}

/* Terms */

function TermsTab({ slug, projectId, terms, canEdit }: { slug: string; projectId: string; terms: Terms[]; canEdit: boolean }) {
  const [dialog, setDialog] = useState<{ mode: "add" | "edit"; key: number } | null>(null);
  const sorted = [...terms].sort((a, b) => b.startsOn.localeCompare(a.startsOn));
  const current = currentOf(terms);
  const latest = sorted[0] ?? null;

  const columns: TableColumn<Terms>[] = [
    {
      key: "start",
      header: "Beginn",
      render: (t) => (
        <span className={styles.nameCell}>
          <span className={styles.nameText}>{formatMonth(t.startsOn, true)}</span>
          {current?.id === t.id ? <span className={`${styles.tag} ${styles.tagAccent} ${styles.hideOnPhone}`}>Aktuell</span> : null}
        </span>
      ),
    },
    { key: "hours", header: "Stunden im Monat", width: "120px", numeric: true, render: (t) => formatHours(t.monthlyMinutes) },
    {
      key: "fee",
      header: "Gebühr im Monat",
      width: "120px",
      numeric: true,
      render: (t) => (t.monthlyFeeCents !== null ? formatMoney(t.monthlyFeeCents) : null),
    },
    { key: "rollover", header: "Übertrag", width: "112px", hideOnMobile: true, render: (t) => (t.rolloverMonths ? rolloverText(t.rolloverMonths) : null) },
    ...(canEdit && terms.length === 1
      ? [
          {
            key: "actions",
            header: <span className="visually-hidden">Aktionen</span>,
            label: "Aktionen",
            fixed: true,
            width: "64px",
            render: () => (
              <div className={styles.rowActions}>
                <IconButton size="sm" label="Konditionen bearbeiten" icon={<IconEdit size={16} />} onClick={() => setDialog({ mode: "edit", key: Date.now() })} />
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className={styles.stack}>
      {canEdit && sorted.length ? (
        <div className={styles.head}>
          <Button size="sm" onClick={() => setDialog({ mode: "add", key: Date.now() })}>
            Konditionen ändern
          </Button>
        </div>
      ) : null}
      {sorted.length ? (
        <Table tableKey="project.terms" caption="Retainer-Konditionen" columns={columns} rows={sorted} rowKey={(t) => t.id} />
      ) : (
        <EmptyState
          title="Noch keine Konditionen"
          description={canEdit ? "Lege Stunden und Gebühr fest." : "Keine Konditionen."}
          action={
            canEdit ? (
              <Button variant="primary" onClick={() => setDialog({ mode: "add", key: Date.now() })}>
                Konditionen festlegen
              </Button>
            ) : undefined
          }
        />
      )}
      {dialog ? (
        <TermsDialog
          key={dialog.key}
          slug={slug}
          projectId={projectId}
          mode={dialog.mode}
          base={dialog.mode === "edit" ? sorted[0] : latest}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </div>
  );
}

function nextMonth(after: string | null): string {
  const d = new Date();
  let y = d.getFullYear();
  let m = d.getMonth() + 2; // next calendar month, 1-based
  if (after) {
    const [ay, am] = after.split("-").map(Number);
    if (ay * 12 + am >= y * 12 + m) {
      y = ay;
      m = am + 1;
    }
  }
  if (m > 12) {
    y += Math.floor((m - 1) / 12);
    m = ((m - 1) % 12) + 1;
  }
  return `${y}-${String(m).padStart(2, "0")}`;
}

function TermsDialog({
  slug,
  projectId,
  mode,
  base,
  onClose,
}: {
  slug: string;
  projectId: string;
  mode: "add" | "edit";
  base: Terms | null;
  onClose: () => void;
}) {
  const { run, pending } = useRun();
  const [startMonth, setStartMonth] = useState(mode === "edit" && base ? base.startsOn.slice(0, 7) : nextMonth(base?.startsOn ?? null));
  const [hours, setHours] = useState(base ? formatHours(base.monthlyMinutes).replace(/,/g, "") : "");
  const [fee, setFee] = useState(moneyInputValue(base?.monthlyFeeCents));
  const [rollover, setRollover] = useState(String(base?.rolloverMonths ?? 0));
  const [error, setError] = useState<string | null>(null);

  function save() {
    setError(null);
    const input = { startMonth, monthlyHours: hours, monthlyFee: fee, rolloverMonths: Number(rollover) };
    run(() => (mode === "edit" && base ? updateRetainerTerms(slug, base.id, input) : addRetainerTerms(slug, projectId, input)), {
      success: mode === "edit" ? "Konditionen gespeichert." : "Konditionen geändert.",
      onOk: onClose,
      onError: setError,
    });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={mode === "edit" ? "Konditionen bearbeiten" : base ? "Konditionen ändern" : "Konditionen festlegen"}
      description={
        mode === "add" && base
          ? `Ab dem Startmonat gelten die neuen Werte. Davor bleiben ${formatHours(base.monthlyMinutes)} Stunden.`
          : undefined
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Abbrechen
          </Button>
          <Button variant="primary" type="submit" form="terms-form" loading={pending}>
            {mode === "edit" ? "Sichern" : base ? "Ändern" : "Festlegen"}
          </Button>
        </>
      }
    >
      <form
        id="terms-form"
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="Startmonat">
          <Input type="month" value={startMonth} onChange={(e) => setStartMonth(e.target.value)} data-autofocus />
        </Field>
        <div className={styles.formRow}>
          <Field label="Stunden im Monat">
            <Input value={hours} onChange={(e) => setHours(e.target.value)} inputMode="decimal" placeholder="20" />
          </Field>
          <Field label="Gebühr im Monat">
            <MoneyInput value={fee} onChange={setFee} placeholder="0,00" />
          </Field>
        </div>
        <Field label="Übertrag">
          <Select value={rollover} onChange={(e) => setRollover(e.target.value)} options={ROLLOVER_OPTIONS} />
        </Field>
        <FormError error={error} />
      </form>
    </Dialog>
  );
}
