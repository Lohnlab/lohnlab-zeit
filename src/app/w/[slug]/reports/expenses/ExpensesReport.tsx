"use client";

// The Expenses report: a date range (this month first), totals with the billable and invoiced
// parts, the expenses grouped by person, project, category or client, and every expense below.

import Link from "next/link";
import type { ExpenseGroupBy } from "@/server/invoicing/expenses";
import { EmptyState } from "@/ui/EmptyState";
import { IconButton } from "@/ui/IconButton";
import { IconCheck, IconExport } from "@/ui/icons";
import { Logo } from "@/ui/Logo";
import { Select } from "@/ui/Select";
import { HeadCell, SizedTable } from "@/ui/columns/SizedTable";
import { Truncate } from "@/ui/columns/Truncate";
import { useColumnSizing, type ColumnSpec } from "@/ui/columns/useColumnSizing";
import { dollars, expenseLock, shortDate, unitText } from "../../expenses/expenseMath";
import type { ExpenseScreenRow } from "../../expenses/ExpensesScreen";
import { RangeControl, ReportQuery, useQueryNav } from "../_parts/controls";
import { rangeName } from "../_parts/format";
import styles from "../reports.module.css";
import exStyles from "../../expenses/expenses.module.css";

export type ExpenseReportGroup = { key: string; name: string; logoUrl: string | null; count: number; cents: number; billableCents: number; invoicedCents: number };

type Props = {
  slug: string;
  from: string;
  to: string;
  today: string;
  weekStartsOn: 0 | 1;
  groupBy: ExpenseGroupBy;
  groups: ExpenseReportGroup[];
  rows: ExpenseScreenRow[];
  csv: string;
};

const GROUP_LABELS: Record<ExpenseGroupBy, string> = {
  project: "Projekt",
  client: "Kunde",
  category: "Kategorie",
  person: "Person",
};

const NO_LOCKS: ReadonlySet<string> = new Set();

export function ExpensesReport(props: Props) {
  return (
    <ReportQuery>
      <Report {...props} />
    </ReportQuery>
  );
}

function Report({ slug, from, to, today, weekStartsOn, groupBy, groups, rows, csv }: Props) {
  const { go } = useQueryNav();
  const total = groups.reduce((s, g) => s + g.cents, 0);
  const billable = groups.reduce((s, g) => s + g.billableCents, 0);
  const invoiced = groups.reduce((s, g) => s + g.invoicedCents, 0);

  function exportCsv() {
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `expenses-${from}-to-${to}.csv`;
    document.body.append(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <section className={styles.report}>
      <header className={styles.head}>
        <div className={styles.titleBlock}>
          <h1 className={styles.title}>Ausgaben</h1>
          <p className={styles.meta}>{rangeName(from, to)}</p>
        </div>
        <div className={styles.controls}>
          <RangeControl from={from} to={to} today={today} weekStartsOn={weekStartsOn} />
          <IconButton size="sm" variant="secondary" label="Ausgaben als CSV exportieren" icon={<IconExport size={16} />} disabled={rows.length === 0} onClick={exportCsv} />
        </div>
      </header>

      <div className={styles.totals}>
        <span className={styles.total}>
          <span className={styles.totalValue}>{dollars(total)}</span>
          <span className={styles.totalLabel}>{rows.length === 1 ? "1 Ausgabe" : `${rows.length.toLocaleString("de-DE")} Ausgaben`}</span>
        </span>
        <span className={styles.total}>
          <span className={styles.totalValue}>{dollars(billable)}</span>
          <span className={styles.totalLabel}>abrechenbar</span>
        </span>
        <span className={styles.total}>
          <span className={styles.totalValue}>{dollars(invoiced)}</span>
          <span className={styles.totalLabel}>auf Rechnungen</span>
        </span>
      </div>

      {rows.length === 0 ? (
        <EmptyState title={`Keine Ausgaben von ${rangeName(from, to)}`} description="In diesem Zeitraum hat niemand eine Ausgabe erfasst. Wähle einen längeren Zeitraum." />
      ) : (
        <>
          <div className={styles.groupControls}>
            <span className={styles.filterLabel}>Gruppieren nach</span>
            <Select
              size="sm"
              aria-label="Gruppieren nach"
              className={styles.filterNarrow}
              value={groupBy}
              options={Object.entries(GROUP_LABELS).map(([value, label]) => ({ value, label }))}
              onChange={(e) => go({ group: e.target.value === "project" ? null : e.target.value })}
            />
          </div>
          <GroupsTable groupBy={groupBy} groups={groups} total={total} billable={billable} invoiced={invoiced} />
          <div className={styles.section}>
            <div className={styles.sectionHead}>
              <h2 className={styles.sectionTitle}>Alle Ausgaben</h2>
              <span className={styles.sectionNote}>Neueste zuerst</span>
            </div>
            <DetailTable slug={slug} rows={rows} />
          </div>
        </>
      )}
    </section>
  );
}

function GroupsTable({ groupBy, groups, total, billable, invoiced }: { groupBy: ExpenseGroupBy; groups: ExpenseReportGroup[]; total: number; billable: number; invoiced: number }) {
  const sizing = useColumnSizing("reports.expenses.groups", [
    { key: "name", min: 180, sticky: true },
    { key: "count", width: 96, hide: "phone" },
    { key: "amount", width: 128, phoneWidth: 96 },
    { key: "billable", width: 128, phoneWidth: 96 },
    { key: "invoiced", width: 128, hide: "phone" },
  ]);
  const td = sizing.cell;
  const withLogo = groupBy === "client" || groupBy === "project";
  return (
    <SizedTable sizing={sizing} cardClassName={styles.card} className={styles.table} caption={`Ausgaben nach ${GROUP_LABELS[groupBy]}`}>
      <thead>
        <tr>
          <HeadCell sizing={sizing} col="name" label={GROUP_LABELS[groupBy]}>
            {GROUP_LABELS[groupBy]}
          </HeadCell>
          <HeadCell sizing={sizing} col="count" label="Ausgaben" className={styles.num}>
            Ausgaben
          </HeadCell>
          <HeadCell sizing={sizing} col="amount" label="Betrag" className={styles.num}>
            Betrag
          </HeadCell>
          <HeadCell sizing={sizing} col="billable" label="Abrechenbar" className={styles.num}>
            Abrechenbar
          </HeadCell>
          <HeadCell sizing={sizing} col="invoiced" label="Auf Rechnungen" className={styles.num}>
            Auf Rechnungen
          </HeadCell>
        </tr>
      </thead>
      <tbody>
        {groups.map((g) => (
          <tr key={g.key}>
            <td {...td("name")}>
              <span className={styles.nameCell}>
                {withLogo ? <Logo name={g.name} src={g.logoUrl} size={20} /> : null}
                <Truncate text={g.name} />
              </span>
            </td>
            <td {...td("count", styles.num)}>{g.count.toLocaleString("de-DE")}</td>
            <td {...td("amount", styles.num)}>{dollars(g.cents)}</td>
            <td {...td("billable", styles.num)}>{g.billableCents ? dollars(g.billableCents) : null}</td>
            <td {...td("invoiced", styles.num)}>{g.invoicedCents ? dollars(g.invoicedCents) : null}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <td {...td("name")}>Summe</td>
          <td {...td("count", styles.num)}>{groups.reduce((s, g) => s + g.count, 0).toLocaleString("de-DE")}</td>
          <td {...td("amount", styles.num)}>{dollars(total)}</td>
          <td {...td("billable", styles.num)}>{dollars(billable)}</td>
          <td {...td("invoiced", styles.num)}>{dollars(invoiced)}</td>
        </tr>
      </tfoot>
    </SizedTable>
  );
}

function DetailTable({ slug, rows }: { slug: string; rows: ExpenseScreenRow[] }) {
  const specs: ColumnSpec[] = [
    { key: "date", width: 112, phoneWidth: 88 },
    { key: "person", width: 144, hide: "narrow" },
    { key: "project", min: 200 },
    { key: "category", width: 148, hide: "tablet" },
    { key: "notes", min: 160, hide: "desktop" },
    { key: "amount", width: 112, phoneWidth: 96 },
    { key: "billable", width: 76, hide: "phone" },
    { key: "invoice", width: 136, hide: "narrow" },
  ];
  const sizing = useColumnSizing("reports.expenses.list", specs);
  const td = sizing.cell;
  return (
    <SizedTable sizing={sizing} cardClassName={styles.card} className={styles.table} caption="Alle Ausgaben">
      <thead>
        <tr>
          <HeadCell sizing={sizing} col="date" label="Datum">
            Datum
          </HeadCell>
          <HeadCell sizing={sizing} col="person" label="Person">
            Person
          </HeadCell>
          <HeadCell sizing={sizing} col="project" label="Kunde und Projekt">
            Kunde und Projekt
          </HeadCell>
          <HeadCell sizing={sizing} col="category" label="Kategorie">
            Kategorie
          </HeadCell>
          <HeadCell sizing={sizing} col="notes" label="Notizen">
            Notizen
          </HeadCell>
          <HeadCell sizing={sizing} col="amount" label="Betrag" className={styles.num}>
            Betrag
          </HeadCell>
          <HeadCell sizing={sizing} col="billable" label="Abrechenbar">
            Abrechenbar
          </HeadCell>
          <HeadCell sizing={sizing} col="invoice" label="Rechnung">
            Rechnung
          </HeadCell>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const lock = expenseLock(r, NO_LOCKS);
          const invoiceText = r.invoice_number ? `${lock ? "Auf" : "Entwurf"} Rechnung ${r.invoice_number}` : null;
          return (
            <tr key={r.id}>
              <td {...td("date")}>{shortDate(r.spent_date)}</td>
              <td {...td("person")}>
                <Truncate text={r.member_name} />
              </td>
              <td {...td("project")}>
                <span className={styles.nameCell}>
                  <Logo name={r.client_name} src={r.client_logo_url} size={20} />
                  <Truncate text={`${r.client_name} / ${r.project_name}`} />
                </span>
              </td>
              <td {...td("category")}>{r.category_name}</td>
              <td {...td("notes")}>{r.notes ? <Truncate text={r.notes} /> : null}</td>
              <td {...td("amount", styles.num)}>
                <span className={exStyles.amount}>
                  <span>{dollars(r.amount_cents)}</span>
                  {r.units !== null && r.unit_name ? <span className={exStyles.units}>{unitText(r.units, r.unit_name)}</span> : null}
                </span>
              </td>
              <td {...td("billable")}>
                {r.billable ? (
                  <span className={exStyles.check} role="img" aria-label="Abrechenbar">
                    <IconCheck size={16} />
                  </span>
                ) : null}
              </td>
              <td {...td("invoice")}>
                {invoiceText && r.invoice_readable && r.invoice_id ? (
                  <Link className={exStyles.link} href={`/w/${slug}/invoices/${r.invoice_id}`}>
                    {invoiceText}
                  </Link>
                ) : invoiceText ? (
                  <span className={exStyles.muted}>{invoiceText}</span>
                ) : null}
              </td>
            </tr>
          );
        })}
      </tbody>
    </SizedTable>
  );
}
