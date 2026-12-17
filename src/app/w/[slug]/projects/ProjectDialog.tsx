"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { changeProjectType, createProject, updateProject, type ProjectType } from "@/server/projects";
import { BudgetFields, budgetValues, type BudgetValues } from "../_budget/BudgetFields";
import { useEstimateRate } from "../_budget/BudgetDialog";
import { CLIENT_WORK_TYPES } from "@/domain/projects/type-change";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { Field, Input } from "@/ui/Field";
import { Select } from "@/ui/Select";
import { Check, FormError, TYPE_LABELS, useRun } from "../_manage/shared";
import styles from "../_manage/manage.module.css";
import { setProjectGroups, setProjectTeams } from "@/server/groups";
import { InlineChecks } from "../_groups/Checklist";

type GroupChoice = { all: { id: string; name: string; color: number; archived: boolean }[]; ids: string[] };

export type ProjectFormValues = {
  id: string;
  clientId: string;
  name: string;
  type: ProjectType;
  openToAll: boolean;
  budgetMinutes: number | null;
  budgetSource?: "set" | "estimated" | null;
  budgetCents: number | null;
  startsOn: string | null;
  endsOn: string | null;
};

export const ROLLOVER_OPTIONS = [
  { value: "0", label: "Keine" },
  { value: "1", label: "1 Monat" },
  { value: "2", label: "2 Monate" },
  { value: "3", label: "3 Monate" },
];

function thisMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * New project, or Edit details of an existing one. An owner or admin can change an existing
 * project's type between retainer, fixed fee and hourly (changeProjectType).
 */
export function ProjectDialog({
  slug,
  open,
  onClose,
  clients,
  project,
  defaultClientId,
  groups,
  teams,
  canChangeType = false,
}: {
  slug: string;
  open: boolean;
  onClose: () => void;
  clients: { id: string; name: string; archived: boolean }[];
  project?: ProjectFormValues;
  defaultClientId?: string;
  /** The project's groups and the workspace's groups, when editing. */
  groups?: GroupChoice;
  /** Owner and admin: the Type field stays when editing a retainer, fixed-fee or hourly project. */
  canChangeType?: boolean;
  /** The project's teams and the workspace's teams, when editing. */
  teams?: GroupChoice;
}) {
  const router = useRouter();
  const { run, pending } = useRun();
  const editing = Boolean(project);
  const [clientId, setClientId] = useState(project?.clientId ?? defaultClientId ?? "");
  const [name, setName] = useState(project?.name ?? "");
  const [type, setType] = useState<ProjectType>(project?.type ?? "retainer");
  const [openToAll, setOpenToAll] = useState(project?.openToAll ?? false);
  const [budget, setBudget] = useState<BudgetValues>(() =>
    budgetValues({
      budgetCents: project?.budgetCents ?? null,
      budgetMinutes: project?.budgetMinutes ?? null,
      budgetSource: project?.budgetSource ?? null,
      startsOn: project?.startsOn ?? null,
      endsOn: project?.endsOn ?? null,
    }),
  );
  const rate = useEstimateRate(slug, project?.id ?? null, open);
  const [monthlyHours, setMonthlyHours] = useState("");
  const [monthlyFee, setMonthlyFee] = useState("");
  const [startMonth, setStartMonth] = useState(thisMonth());
  const [rollover, setRollover] = useState("0");
  const [error, setError] = useState<string | null>(null);
  const [groupIds, setGroupIds] = useState(groups?.ids ?? []);
  const [teamIds, setTeamIds] = useState(teams?.ids ?? []);
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

  const clientOptions = clients
    .filter((c) => !c.archived || c.id === project?.clientId)
    .map((c) => ({ value: c.id, label: c.name }));
  const dated = type === "fixed_fee" || type === "hourly";
  const typeChangeable = canChangeType && project !== undefined && (CLIENT_WORK_TYPES as readonly string[]).includes(project.type);

  function save() {
    setError(null);
    const base = {
      clientId,
      name,
      openToAll,
      fee: budget.fee,
      budgetHours: budget.hours,
      budgetSource: budget.source,
      startsOn: budget.startsOn,
      endsOn: budget.endsOn,
    };
    if (project) {
      run(
        async () => {
          if (type !== project.type) {
            const t = await changeProjectType(slug, project.id, type);
            if (!t.ok) return t;
          }
          const r = await updateProject(slug, project.id, base);
          if (!r.ok) return r;
          if (groups && !same(groupIds, groups.ids)) {
            const g = await setProjectGroups(slug, project.id, groupIds);
            if (!g.ok) return g;
          }
          if (teams && !same(teamIds, teams.ids)) {
            const t = await setProjectTeams(slug, project.id, teamIds);
            if (!t.ok) return t;
          }
          return r;
        },
        { success: "Projekt gespeichert.", onOk: onClose, onError: setError },
      );
      return;
    }
    run(
      () =>
        createProject(slug, {
          ...base,
          type,
          terms: type === "retainer" ? { startMonth, monthlyHours, monthlyFee, rolloverMonths: Number(rollover) } : undefined,
        }),
      {
        success: `${name.trim()} angelegt.`,
        onOk: (r) => {
          onClose();
          router.push(`/w/${slug}/projects/${r.id}`);
        },
        onError: setError,
      },
    );
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={editing ? "Projekt bearbeiten" : "Neues Projekt"}
      footer={
        <>
          <Button variant="quiet" onClick={onClose}>
            Abbrechen
          </Button>
          <Button variant="primary" type="submit" form="project-form" loading={pending}>
            {editing ? "Projekt speichern" : "Projekt anlegen"}
          </Button>
        </>
      }
    >
      <form
        id="project-form"
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="Kunde">
          <Select
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            placeholder="Kunde wählen"
            options={clientOptions}
          />
        </Field>
        <Field label="Projektname">
          <Input value={name} onChange={(e) => setName(e.target.value)} data-autofocus autoComplete="off" />
        </Field>
        {!editing ? (
          <Field label="Typ">
            <Select
              value={type}
              onChange={(e) => setType(e.target.value as ProjectType)}
              options={Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label }))}
            />
          </Field>
        ) : typeChangeable ? (
          <Field
            label="Typ"
            hint={
              type === project?.type
                ? undefined
                : type === "retainer"
                  ? "Trag nach dem Speichern monatliche Stunden und Honorar auf dem Tab Konditionen ein."
                  : project?.type === "retainer"
                    ? "Die Retainer-Konditionen bleiben gespeichert, zählen aber nicht mehr."
                    : undefined
            }
          >
            <Select
              value={type}
              onChange={(e) => setType(e.target.value as ProjectType)}
              options={CLIENT_WORK_TYPES.map((value) => ({ value, label: TYPE_LABELS[value] }))}
            />
          </Field>
        ) : null}

        {type === "retainer" && !editing ? (
          <>
            <div className={styles.formRow}>
              <Field label="Monatliche Stunden">
                <Input value={monthlyHours} onChange={(e) => setMonthlyHours(e.target.value)} inputMode="decimal" placeholder="20" />
              </Field>
              <Field label="Monatliches Honorar" hint="Optional.">
                <Input value={monthlyFee} onChange={(e) => setMonthlyFee(e.target.value)} inputMode="decimal" placeholder="0,00 €" />
              </Field>
            </div>
            <div className={styles.formRow}>
              <Field label="Startmonat">
                <Input type="month" value={startMonth} onChange={(e) => setStartMonth(e.target.value)} />
              </Field>
              <Field label="Übertrag" hint="Nicht genutzte Stunden werden auf spätere Monate angerechnet.">
                <Select value={rollover} onChange={(e) => setRollover(e.target.value)} options={ROLLOVER_OPTIONS} />
              </Field>
            </div>
          </>
        ) : null}

        {dated ? <BudgetFields type={type as "fixed_fee" | "hourly"} values={budget} onChange={setBudget} rate={rate} idPrefix="project-budget" /> : null}

        {editing && groups && groups.all.length ? (
          <Field label="Projektgruppen">
            <InlineChecks
              label="Projektgruppen"
              items={groups.all.filter((g) => !g.archived || groupIds.includes(g.id)).map((g) => ({ id: g.id, label: g.name, color: g.color }))}
              chosen={groupIds}
              onChange={setGroupIds}
            />
          </Field>
        ) : null}
        {editing && teams && teams.all.length ? (
          <Field label="Teams" hint="Personen jedes Teams können hier Zeit buchen, auch nachträglich hinzugefügte Personen.">
            <InlineChecks
              label="Teams"
              items={teams.all.filter((t) => !t.archived || teamIds.includes(t.id)).map((t) => ({ id: t.id, label: t.name, color: t.color }))}
              chosen={teamIds}
              onChange={setTeamIds}
            />
          </Field>
        ) : null}

        <Check
          label="Für den gesamten Workspace offen"
          hint="Jede Person im Workspace kann hier Zeit buchen, nicht nur zugewiesene Personen."
          checked={openToAll}
          onChange={setOpenToAll}
        />
        <FormError error={error} />
      </form>
    </Dialog>
  );
}
