"use client";

// Retainer terms: every active retainer's monthly hours, monthly fee and start month, edited in
// place. A field saves when it loses focus or on Enter; Escape puts the saved value back. A row the
// viewer may not edit (a manager's retainer they do not manage) shows its values as text.

import Link from "next/link";
import { useState, useTransition, type KeyboardEvent } from "react";
import { completeMoneyInput, formatHours, formatMoney, moneyInputValue } from "@/domain/money";
import { saveRetainerTerms, type RetainerTermsRow, type RetainerTermsTable as Table } from "@/server/retainer-terms";
import { EmptyState } from "@/ui/EmptyState";
import { Input, MoneyInput } from "@/ui/Field";
import { Logo } from "@/ui/Logo";
import { Select } from "@/ui/Select";
import { useToast } from "@/ui/Toast";
import { useUrlState } from "../../../_lists/parts";
import { monthName } from "../../_parts/format";
import styles from "../../reports.module.css";
import own from "./terms.module.css";

type Values = { hours: string; fee: string; start: string };

function valuesOf(r: RetainerTermsRow, currentMonth: string): Values {
  return {
    hours: r.monthlyMinutes === null ? "" : formatHours(r.monthlyMinutes),
    fee: moneyInputValue(r.monthlyFeeCents),
    start: (r.startMonth ?? currentMonth).slice(0, 7),
  };
}

export function RetainerTermsTable({ slug, table }: { slug: string; table: Table }) {
  const [view, setView] = useUrlState({ show: "" });
  const withoutFee = table.rows.filter((r) => r.monthlyFeeCents === null).length;
  const rows = view.show === "no_fee" ? table.rows.filter((r) => r.monthlyFeeCents === null) : table.rows;

  return (
    <section className={styles.report}>
      <header className={styles.head}>
        <div className={styles.titleBlock}>
          <h1 className={styles.title}>Retainer-Konditionen</h1>
          <p className={styles.meta}>
            {table.rows.length} aktive {table.rows.length === 1 ? "Retainer" : "Retainer"}, {withoutFee} ohne Monatsgebühr
          </p>
        </div>
        <div className={styles.controls}>
          <Select
            size="sm"
            aria-label="Angezeigte Retainer"
            className={styles.filter}
            value={view.show}
            onChange={(e) => setView({ show: e.target.value })}
            options={[
              { value: "", label: "Alle Retainer" },
              { value: "no_fee", label: "Ohne Monatsgebühr" },
            ]}
          />
        </div>
      </header>
      <p className={styles.note}>
        Jede Zeile bearbeitet die Konditionen ab dem Startmonat. Ein Feld wird gespeichert, wenn du es verlässt. Um Konditionen ab einem späteren Monat zu
        ändern und die früheren Monate unverändert zu lassen, nutze „Konditionen ändern“ auf dem Reiter Konditionen des Projekts.
      </p>

      {rows.length === 0 ? (
        <EmptyState
          title={table.rows.length === 0 ? "Keine aktiven Retainer" : "Jeder Retainer hat eine Monatsgebühr"}
          description={
            table.rows.length === 0
              ? "Retainer erscheinen hier, sobald ein Projekt vom Typ Retainer aktiv ist."
              : "Alle Retainer anzeigen, um die Konditionen zu bearbeiten."
          }
        />
      ) : (
        <div className={styles.card}>
          <table className={`${styles.table} ${own.table}`} aria-label="Retainer-Konditionen">
            <colgroup>
              <col />
              <col className={own.hoursCol} />
              <col className={own.feeCol} />
              <col className={own.startCol} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">Kunde und Projekt</th>
                <th scope="col" className={styles.num}>
                  Monatsstunden
                </th>
                <th scope="col" className={styles.num}>
                  Monatsgebühr
                </th>
                <th scope="col">Startmonat</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <TermsRow key={r.projectId} slug={slug} row={r} currentMonth={table.currentMonth} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function TermsRow({ slug, row, currentMonth }: { slug: string; row: RetainerTermsRow; currentMonth: string }) {
  const toast = useToast();
  const [saved, setSaved] = useState<Values>(() => valuesOf(row, currentMonth));
  const [draft, setDraft] = useState<Values>(saved);
  const [invalid, setInvalid] = useState<keyof Values | null>(null);
  const [pending, start] = useTransition();
  const name = `${row.clientName}, ${row.projectName}`;

  function commit(next: Values = draft) {
    if (next.hours === saved.hours && next.fee === saved.fee && next.start === saved.start) return;
    if (next.hours.trim() === "") {
      setInvalid("hours");
      toast.show({ message: `Trag Monatsstunden für ${name} ein.`, tone: "error" });
      return;
    }
    start(async () => {
      const r = await saveRetainerTerms(slug, row.projectId, { monthlyHours: next.hours, monthlyFee: next.fee, startMonth: next.start }).catch(() => ({
        ok: false as const,
        error: "Der Server war nicht erreichbar. Versuch es erneut.",
      }));
      if (!r.ok) {
        setInvalid(r.error.startsWith("Monthly fee") ? "fee" : r.error.startsWith("Monthly hours") ? "hours" : "start");
        toast.show({ message: `${name}: ${r.error}`, tone: "error" });
        return;
      }
      setInvalid(null);
      setSaved(next);
      toast.show({ message: `Konditionen für ${name} gespeichert.` });
    });
  }

  function keys(field: keyof Values) {
    return (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") {
        e.preventDefault();
        commit();
      } else if (e.key === "Escape") {
        setDraft((d) => ({ ...d, [field]: saved[field] }));
        setInvalid(null);
      }
    };
  }

  const field = (key: keyof Values) => ({
    value: draft[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDraft((d) => ({ ...d, [key]: e.target.value })),
    onBlur: () => commit(),
    onKeyDown: keys(key),
    "aria-invalid": invalid === key ? true : undefined,
    disabled: pending,
  });

  return (
    <tr>
      <td>
        <Link href={`/w/${slug}/projects/${row.projectId}?tab=terms`} className={own.name} title={name}>
          <Logo name={row.clientName} src={row.clientLogoUrl} size={20} />
          <span className={own.client}>{row.clientName}</span>
          <span className={own.project}>{row.projectName}</span>
        </Link>
      </td>
      {row.canEdit ? (
        <>
          <td className={own.cell}>
            <Input {...field("hours")} aria-label={`Monatsstunden, ${name}`} inputMode="decimal" autoComplete="off" className={own.numInput} />
          </td>
          <td className={own.cell}>
            <MoneyInput
              value={draft.fee}
              onChange={(fee) => setDraft((d) => ({ ...d, fee }))}
              onBlur={(e) => {
                const fee = completeMoneyInput(e.target.value);
                const next = { ...draft, fee };
                setDraft(next);
                commit(next);
              }}
              onKeyDown={keys("fee")}
              aria-label={`Monatsgebühr, ${name}`}
              aria-invalid={invalid === "fee" ? true : undefined}
              disabled={pending}
              className={own.numInput}
              placeholder="0,00"
            />
          </td>
          <td className={own.cell}>
            <Input
              {...field("start")}
              type="month"
              aria-label={`Startmonat, ${name}`}
              min={row.earliestStart?.slice(0, 7)}
            />
          </td>
        </>
      ) : (
        <>
          <td className={styles.num}>{saved.hours}</td>
          <td className={styles.num}>{row.monthlyFeeCents === null ? null : formatMoney(row.monthlyFeeCents)}</td>
          <td>{row.startMonth ? monthName(row.startMonth.slice(0, 10)) : null}</td>
        </>
      )}
    </tr>
  );
}