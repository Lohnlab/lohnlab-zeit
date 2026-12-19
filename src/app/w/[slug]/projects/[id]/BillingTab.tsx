"use client";

import { useState } from "react";
import { formatMoney, moneyInputValue, parseOptionalMoney } from "@/domain/money";
import { setProjectBilling, type ProjectBillingMonth } from "@/server/billings";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { Input, MoneyInput } from "@/ui/Field";
import { IconButton } from "@/ui/IconButton";
import { IconCheck, IconClose, IconEdit } from "@/ui/icons";
import { Table, type TableColumn } from "@/ui/Table";
import { FormError, useRun } from "../../_manage/shared";
import styles from "../../_manage/manage.module.css";

function monthLabel(month: string): string {
  return new Date(`${month}T00:00:00Z`).toLocaleDateString("de-DE", { timeZone: "UTC", month: "long", year: "numeric" });
}

/**
 * The project's billed amounts by month, newest first. A retainer lists each month of its terms
 * with the standing fee beside the billed amount; the reports use the billed amount where there
 * is one. Owners and admins add and change amounts in place; a managing manager reads them.
 */
export function BillingTab({
  slug,
  projectId,
  isRetainer,
  months,
  currentMonth,
  canEdit,
}: {
  slug: string;
  projectId: string;
  isRetainer: boolean;
  months: ProjectBillingMonth[];
  currentMonth: string;
  canEdit: boolean;
}) {
  const { run, pending } = useRun();
  const [editing, setEditing] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [newMonth, setNewMonth] = useState(currentMonth.slice(0, 7));
  const [newAmount, setNewAmount] = useState("");
  const [newNote, setNewNote] = useState("");
  const [addError, setAddError] = useState<string | null>(null);

  const startEdit = (m: ProjectBillingMonth) => {
    setEditing(m.month);
    setAmount(moneyInputValue(m.cents));
    setNote(m.note);
    setError(null);
  };
  const save = (month: string, amountText: string, noteText: string, onError: (e: string) => void, onOk: () => void) => {
    const parsed = parseOptionalMoney(amountText);
    if (!parsed.ok) {
      onError(parsed.error);
      return;
    }
    run(() => setProjectBilling(slug, { projectId, month, amountCents: parsed.value, note: noteText }), {
      success: parsed.value === null ? `Abgerechneter Betrag für ${monthLabel(month)} entfernt.` : `${formatMoney(parsed.value)} für ${monthLabel(month)} gespeichert.`,
      onOk,
      onError,
    });
  };

  const columns: TableColumn<ProjectBillingMonth>[] = [
    { key: "month", header: "Monat", render: (m) => <span className={styles.nameText}>{monthLabel(m.month)}</span> },
    {
      key: "billed",
      header: "Abgerechnet",
      width: 148,
      numeric: true,
      render: (m) =>
        editing === m.month ? (
          <MoneyInput
            className={styles.cellInput}
            value={amount}
            onChange={setAmount}
            aria-label={`Abgerechneter Betrag für ${monthLabel(m.month)}`}
            placeholder={m.standingCents !== null ? moneyInputValue(m.standingCents) : "0,00"}
            data-autofocus
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") save(m.month, amount, note, setError, () => setEditing(null));
              if (e.key === "Escape") setEditing(null);
            }}
          />
        ) : m.cents !== null ? (
          formatMoney(m.cents)
        ) : null,
    },
    ...(isRetainer
      ? [
          {
            key: "standing",
            header: "Monatsgebühr",
            width: 128,
            numeric: true,
            hideOnMobile: true,
            render: (m: ProjectBillingMonth) => (m.standingCents !== null ? <span className={styles.faint}>{formatMoney(m.standingCents)}</span> : null),
          },
        ]
      : []),
    {
      key: "note",
      header: "Notiz",
      hide: "narrow",
      render: (m) =>
        editing === m.month ? (
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            aria-label={`Notiz für ${monthLabel(m.month)}`}
            maxLength={500}
            onKeyDown={(e) => {
              if (e.key === "Enter") save(m.month, amount, note, setError, () => setEditing(null));
              if (e.key === "Escape") setEditing(null);
            }}
          />
        ) : (
          <span className={styles.muted}>{m.note}</span>
        ),
    },
    ...(canEdit
      ? [
          {
            key: "actions",
            header: <span className="visually-hidden">Aktionen</span>,
            label: "Aktionen",
            fixed: true,
            width: 88,
            render: (m: ProjectBillingMonth) =>
              editing === m.month ? (
                <div className={styles.rowActions}>
                  <IconButton size="sm" label="Sichern" icon={<IconCheck size={16} />} loading={pending} onClick={() => save(m.month, amount, note, setError, () => setEditing(null))} />
                  <IconButton size="sm" label="Abbrechen" icon={<IconClose size={16} />} onClick={() => setEditing(null)} />
                </div>
              ) : (
                <div className={styles.rowActions}>
                  <IconButton size="sm" label={`Abgerechneten Betrag für ${monthLabel(m.month)} bearbeiten`} icon={<IconEdit size={16} />} onClick={() => startEdit(m)} />
                </div>
              ),
          },
        ]
      : []),
  ];

  return (
    <div className={styles.stack}>
      {months.length ? (
        <Table tableKey={isRetainer ? "project.billing.retainer" : "project.billing"} caption="Abgerechnete Beträge nach Monat" columns={columns} rows={months} rowKey={(m) => m.month} />
      ) : (
        <EmptyState title="Noch keine Beträge" description={canEdit ? "Trage unten den Monat und den Betrag ein." : "Noch keine abgerechneten Beträge."} />
      )}
      <FormError error={error} />
      {canEdit ? (
        <form
          className={styles.addRow}
          onSubmit={(e) => {
            e.preventDefault();
            setAddError(null);
            if (!/^\d{4}-\d{2}$/.test(newMonth)) {
              setAddError("Wähle einen Monat.");
              return;
            }
            if (newAmount.trim() === "") {
              setAddError("Gib den abgerechneten Betrag ein.");
              return;
            }
            save(`${newMonth}-01`, newAmount, newNote, setAddError, () => {
              setNewAmount("");
              setNewNote("");
            });
          }}
        >
          <Input type="month" value={newMonth} onChange={(e) => setNewMonth(e.target.value)} aria-label="Monat" />
          <MoneyInput className={styles.cellInput} value={newAmount} onChange={setNewAmount} placeholder="0,00" aria-label="Abgerechneter Betrag" />
          <Input value={newNote} onChange={(e) => setNewNote(e.target.value)} placeholder="Notiz" aria-label="Notiz" maxLength={500} />
          <Button type="submit" size="sm" loading={pending}>
            Betrag eintragen
          </Button>
          <FormError error={addError} />
        </form>
      ) : null}
    </div>
  );
}
