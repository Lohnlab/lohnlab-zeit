"use client";

// Set budgets: every active fixed-fee and hourly project's total fee or cap, hours budget and
// dates, edited in place, so an imported workspace can fill its budgets in one sitting. A field
// saves when it loses focus or on Enter; Escape puts the saved value back. Under an empty hours
// budget with a fee, the estimate from the fee and a rate is offered; "Use all estimates" accepts
// every offered estimate at once. Accepted estimates are saved as estimated, never as set.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type KeyboardEvent } from "react";
import { completeMoneyInput, formatHours, parseOptionalMoney } from "@/domain/money";
import { budgetEstimate, estimateRateLabel, type EstimateRate } from "@/domain/projects/budget";
import type { ProjectReportRow } from "@/domain/reports/projects";
import { setProjectBudget } from "@/server/project-budgets";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { Input, MoneyInput } from "@/ui/Field";
import { Logo } from "@/ui/Logo";
import { Select } from "@/ui/Select";
import { Tooltip } from "@/ui/Tooltip";
import { useToast } from "@/ui/Toast";
import { HeadCell, SizedTable } from "@/ui/columns/SizedTable";
import { useColumnSizing, type ColumnSpec } from "@/ui/columns/useColumnSizing";
import { IconBack } from "@/ui/icons";
import { useUrlState } from "../../../_lists/parts";
import { budgetValues, type BudgetValues } from "../../../_budget/BudgetFields";
import { feeWord } from "../../../_budget/status";
import { money } from "../../_parts/format";
import styles from "../../reports.module.css";
import terms from "../../retainers/terms/terms.module.css";
import own from "./budgets.module.css";

const COLUMNS: ColumnSpec[] = [
  { key: "name", min: 200, sticky: true },
  { key: "type", width: 88, hide: "tablet" },
  { key: "fee", width: 132 },
  { key: "hours", width: 236 },
  { key: "start", width: 156 },
  { key: "end", width: 156 },
];

type Row = ProjectReportRow;

function estimateOf(values: BudgetValues, rate: EstimateRate | null) {
  if (values.hours.trim() !== "") return null;
  const fee = parseOptionalMoney(values.fee);
  return fee.ok ? budgetEstimate(fee.value, rate) : null;
}

export function BudgetsTable({ slug, rows, rates, logos }: { slug: string; rows: Row[]; rates: Record<string, EstimateRate | null>; logos: Record<string, string | null> }) {
  const router = useRouter();
  const toast = useToast();
  const sizing = useColumnSizing("reports.projects.budgets", COLUMNS);
  const [view, setView] = useUrlState({ show: "" });
  // Saved values per project, shared with the rows so "Use all estimates" can fill them.
  const [saved, setSaved] = useState<Record<string, BudgetValues>>(() =>
    Object.fromEntries(rows.map((r) => [r.projectId, budgetValues({ ...r, budgetCents: r.feeCents })])),
  );
  const [bulk, startBulk] = useTransition();
  const withoutHours = rows.filter((r) => saved[r.projectId].hours === "").length;
  const offered = rows.filter((r) => estimateOf(saved[r.projectId], rates[r.projectId] ?? null) !== null);
  const shown = view.show === "no_hours" ? rows.filter((r) => saved[r.projectId].hours === "") : rows;

  function useAll() {
    startBulk(async () => {
      let done = 0;
      const failed: string[] = [];
      const next = { ...saved };
      for (const r of offered) {
        const values = saved[r.projectId];
        const est = estimateOf(values, rates[r.projectId] ?? null);
        if (!est) continue;
        const v: BudgetValues = { ...values, hours: String(est.minutes / 60), source: "estimated" };
        const res = await setProjectBudget(slug, r.projectId, { ...v, note: "Estimate from the fee accepted" }).catch(() => ({ ok: false as const, error: "" }));
        if (res.ok) {
          next[r.projectId] = v;
          done++;
        } else failed.push(r.projectName);
      }
      setSaved(next);
      toast.show(
        failed.length
          ? { message: `${done} Schätzungen übernommen. Nicht gespeichert: ${failed.join(", ")}.`, tone: "error" }
          : { message: `${done} ${done === 1 ? "Schätzung" : "Schätzungen"} als Stundenbudget übernommen.` },
      );
      router.refresh();
    });
  }

  return (
    <section className={styles.report}>
      <header className={styles.head}>
        <div className={styles.titleBlock}>
          <Link href={`/w/${slug}/reports/projects`} className={own.back}>
            <IconBack size={16} />
            Projekte
          </Link>
          <h1 className={styles.title}>Budgets festlegen</h1>
          <p className={styles.meta}>
            {rows.length} aktive Pauschal- und Stunden{rows.length === 1 ? "projekt" : "projekte"}, {withoutHours} ohne Stundenbudget
          </p>
        </div>
        <div className={styles.controls}>
          <Select
            size="sm"
            aria-label="Angezeigte Projekte"
            className={styles.filter}
            value={view.show}
            onChange={(e) => setView({ show: e.target.value })}
            options={[
              { value: "", label: "Alle Projekte" },
              { value: "no_hours", label: "Ohne Stundenbudget" },
            ]}
          />
          <Button size="sm" variant="primary" onClick={useAll} loading={bulk} disabled={offered.length === 0}>
            Alle Schätzungen nutzen{offered.length ? ` (${offered.length})` : ""}
          </Button>
        </div>
      </header>
      <p className={styles.note}>
        Ein Feld wird gespeichert, wenn du es verlässt. Die Schätzung unter einem leeren Stundenbudget ist die Gebühr geteilt durch den Projektsatz, die Sätze
        der zugewiesenen Personen oder den Standardsatz in den Einstellungen. Eine genutzte Schätzung bleibt als geschätzt markiert, bis jemand die Stunden
        einträgt.
      </p>

      {shown.length === 0 ? (
        <EmptyState
          title={rows.length === 0 ? "Keine aktiven Pauschal- oder Stundenprojekte" : "Jedes Projekt hat ein Stundenbudget"}
          description={rows.length === 0 ? "Projekte vom Typ Festpreis oder Stundensatz erscheinen hier." : "Alle Projekte anzeigen, um die Budgets zu bearbeiten."}
        />
      ) : (
        <SizedTable sizing={sizing} cardClassName={styles.card} className={`${styles.table} ${own.table}`} caption="Projektbudgets">
          <thead>
            <tr>
              <HeadCell sizing={sizing} col="name" label="Kunde und Projekt">
                Kunde und Projekt
              </HeadCell>
              <HeadCell sizing={sizing} col="type" label="Typ">
                Typ
              </HeadCell>
              <HeadCell sizing={sizing} col="fee" label="Gesamtgebühr oder Obergrenze" className={styles.num}>
                Gesamtgebühr oder Obergrenze
              </HeadCell>
              <HeadCell sizing={sizing} col="hours" label="Stundenbudget" className={styles.num}>
                Stundenbudget
              </HeadCell>
              <HeadCell sizing={sizing} col="start" label="Startdatum">
                Startdatum
              </HeadCell>
              <HeadCell sizing={sizing} col="end" label="Enddatum">
                Enddatum
              </HeadCell>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <BudgetRow
                key={r.projectId}
                slug={slug}
                row={r}
                logo={logos[r.clientId] ?? null}
                rate={rates[r.projectId] ?? null}
                saved={saved[r.projectId]}
                onSaved={(v) => setSaved((s) => ({ ...s, [r.projectId]: v }))}
                td={sizing.cell}
                disabled={bulk}
              />
            ))}
          </tbody>
        </SizedTable>
      )}
    </section>
  );
}

function BudgetRow({
  slug,
  row,
  logo,
  rate,
  saved,
  onSaved,
  td,
  disabled,
}: {
  slug: string;
  row: Row;
  logo: string | null;
  rate: EstimateRate | null;
  saved: BudgetValues;
  onSaved: (v: BudgetValues) => void;
  td: ReturnType<typeof useColumnSizing>["cell"];
  disabled: boolean;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState<BudgetValues>(saved);
  const [lastSaved, setLastSaved] = useState<BudgetValues>(saved);
  const [invalid, setInvalid] = useState<keyof BudgetValues | null>(null);
  const [pending, start] = useTransition();
  const name = `${row.clientName}, ${row.projectName}`;
  const word = feeWord(row.type);

  // A bulk "Use all estimates" changed the saved values: take them.
  if (saved !== lastSaved) {
    setLastSaved(saved);
    setDraft(saved);
  }

  function commit(next: BudgetValues = draft) {
    if (next.fee === saved.fee && next.hours === saved.hours && next.source === saved.source && next.startsOn === saved.startsOn && next.endsOn === saved.endsOn) return;
    start(async () => {
      const r = await setProjectBudget(slug, row.projectId, next).catch(() => ({ ok: false as const, error: "Der Server war nicht erreichbar. Versuch es erneut." }));
      if (!r.ok) {
        setInvalid(r.error.startsWith("Hours budget") ? "hours" : r.error.startsWith(word) ? "fee" : r.error.includes("start") ? "startsOn" : "endsOn");
        toast.show({ message: `${name}: ${r.error}`, tone: "error" });
        return;
      }
      setInvalid(null);
      onSaved(next);
      toast.show({ message: `Budget für ${name} gespeichert.` });
    });
  }

  const keys = (field: keyof BudgetValues) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commit();
    } else if (e.key === "Escape") {
      setDraft((d) => ({ ...d, [field]: saved[field] }));
      setInvalid(null);
    }
  };

  const field = (key: "hours" | "startsOn" | "endsOn") => ({
    value: draft[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDraft((d) => ({ ...d, [key]: e.target.value, ...(key === "hours" ? { source: "set" as const } : {}) })),
    onBlur: () => commit(),
    onKeyDown: keys(key),
    "aria-invalid": invalid === key ? true : undefined,
    disabled: pending || disabled,
  });

  const est = estimateOf(draft, rate);
  return (
    <tr>
      <td {...td("name")}>
        <Link href={`/w/${slug}/projects/${row.projectId}`} className={terms.name} title={name}>
          <Logo name={row.clientName} src={logo} colorKey={row.clientId} size={20} />
          <span className={terms.client}>{row.clientName}</span>
          <span className={terms.project}>{row.projectName}</span>
        </Link>
      </td>
      <td {...td("type")}>
        <span className={styles.faint}>{row.type === "hourly" ? "Stundensatz" : "Festpreis"}</span>
      </td>
      <td {...td("fee", `${terms.cell} ${own.cell}`)}>
        <MoneyInput
          value={draft.fee}
          onChange={(fee) => setDraft((d) => ({ ...d, fee }))}
          onBlur={(e) => {
            const fee = completeMoneyInput(e.target.value);
            if (fee !== draft.fee) setDraft((d) => ({ ...d, fee }));
            commit({ ...draft, fee });
          }}
          onKeyDown={keys("fee")}
          aria-invalid={invalid === "fee" ? true : undefined}
          disabled={pending || disabled}
          aria-label={`${word}, ${name}`}
          className={terms.numInput}
          placeholder="0,00"
        />
      </td>
      <td {...td("hours", `${terms.cell} ${own.cell}`)}>
        <span className={own.hoursCell}>
          {est ? (
            <Tooltip label={`Etwa ${formatHours(est.minutes)} Stunden zu ${money(est.rate.rateCents)} pro Stunde (${estimateRateLabel(est.rate)})`}>
              <button
                type="button"
                className={own.use}
                disabled={pending || disabled}
                onClick={() => {
                  const next = { ...draft, hours: String(est.minutes / 60), source: "estimated" as const };
                  setDraft(next);
                  commit(next);
                }}
              >
                {formatHours(est.minutes)} Stunden nutzen
              </button>
            </Tooltip>
          ) : draft.source === "estimated" && draft.hours ? (
            <span className={own.estimated}>Geschätzt</span>
          ) : null}
          <Input {...field("hours")} aria-label={`Stundenbudget, ${name}`} inputMode="decimal" autoComplete="off" className={`${terms.numInput} ${own.hoursInput}`} />
        </span>
      </td>
      <td {...td("start", `${terms.cell} ${own.cell}`)}>
        <Input {...field("startsOn")} type="date" aria-label={`Startdatum, ${name}`} />
      </td>
      <td {...td("end", `${terms.cell} ${own.cell}`)}>
        <Input {...field("endsOn")} type="date" aria-label={`Enddatum, ${name}`} />
      </td>
    </tr>
  );
}