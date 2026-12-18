"use client";

import type { invoiceReport, ReportRow } from "@/domain/invoices/report";
import { formatCurrency } from "@/domain/invoices/totals";
import { EmptyState } from "@/ui/EmptyState";
import { Table, type TableColumn } from "@/ui/Table";
import { SplitBar } from "../_parts/charts";
import { MonthRangeControl } from "../_parts/controls";
import { monthName } from "../_parts/format";
import styles from "../reports.module.css";

type Report = ReturnType<typeof invoiceReport>;

export function InvoicesReport({ fromMonth, toMonth, today, currency, report }: { fromMonth: string; toMonth: string; today: string; currency: string; report: Report }) {
  const money = (c: number) => (c ? formatCurrency(c, currency) : "");
  const period = fromMonth === toMonth ? monthName(fromMonth) : `${monthName(fromMonth)} bis ${monthName(toMonth)}`;
  const max = Math.max(1, ...report.months.map((m) => Math.max(m.invoicedCents, m.collectedCents)));
  const maxClient = Math.max(1, ...report.clients.map((m) => Math.max(m.invoicedCents, m.collectedCents)));
  const days = (d: number | null) => (d === null ? "" : `${d.toLocaleString("de-DE")} Tage`);
  const cols = (name: string, bar: number, first: (r: ReportRow) => React.ReactNode): TableColumn<ReportRow>[] => [
    { key: "name", header: name, render: first },
    { key: "invoiced", header: "In Rechnung gestellt", width: 130, numeric: true, render: (r) => money(r.invoicedCents) },
    { key: "collected", header: "Eingezogen", width: 130, numeric: true, render: (r) => money(r.collectedCents) },
    {
      key: "bar",
      header: "Eingezogen vom fakturierten Betrag",
      label: "Eingezogen vom fakturierten Betrag",
      width: 150,
      hide: "tablet",
      render: (r) => <SplitBar total={Math.max(r.invoicedCents, r.collectedCents)} part={Math.min(r.collectedCents, Math.max(r.invoicedCents, r.collectedCents))} max={bar} label={`${money(r.collectedCents) || formatCurrency(0, currency)} eingezogen, ${money(r.invoicedCents) || formatCurrency(0, currency)} in Rechnung gestellt`} />,
    },
    { key: "outstanding", header: "Offen", width: 130, numeric: true, render: (r) => money(r.outstandingCents) },
    { key: "off", header: "Abgeschrieben", width: 120, numeric: true, hide: "desktop", render: (r) => money(r.writtenOffCents) },
    { key: "days", header: "Ø Tage bis zur Zahlung", width: 160, numeric: true, render: (r) => days(r.daysToPay) },
  ];
  const footer = {
    name: "Summe",
    invoiced: money(report.total.invoicedCents),
    collected: money(report.total.collectedCents),
    outstanding: money(report.total.outstandingCents),
    off: money(report.total.writtenOffCents),
    days: days(report.total.daysToPay),
  };
  return (
    <section className={styles.report}>
      <header className={styles.head}>
        <div className={styles.titleBlock}>
          <h1 className={styles.title}>Rechnungen</h1>
          <p className={styles.meta}>{period}</p>
        </div>
        <div className={styles.controls}>
          <MonthRangeControl fromMonth={fromMonth} toMonth={toMonth} today={today} />
        </div>
      </header>
      {report.total.invoices === 0 && report.total.collectedCents === 0 ? (
        <EmptyState title={`Keine versendeten Rechnungen in ${period}`} description={"In Rechnung gestellt zählt Rechnungen nach Rechnungsdatum. Eingezogen zählt Zahlungen nach dem Zahlungseingang."} />
      ) : (
        <>
          <p className={styles.summary}>
            {money(report.total.invoicedCents) || formatCurrency(0, currency)} in Rechnung gestellt und {money(report.total.collectedCents) || formatCurrency(0, currency)} eingezogen in {period}.
            {report.total.outstandingCents ? ` Davon sind noch ${money(report.total.outstandingCents)} offen.` : ""}
            {report.total.daysToPay !== null ? ` Bezahlte Rechnungen wurden im Schnitt nach ${days(report.total.daysToPay)} beglichen.` : ""}
          </p>
          <section className={styles.section} aria-labelledby="inv-months">
            <div className={styles.sectionHead}>
              <h2 id="inv-months" className={styles.sectionTitle}>Nach Monat</h2>
              <p className={styles.sectionNote}>In Rechnung gestellt nach Rechnungsdatum, eingezogen nach Zahlungseingang, offen und abgeschrieben zu den Rechnungen, die in diesem Monat ausgestellt wurden.</p>
            </div>
            <Table tableKey="report-invoices-months" columns={cols("Monat", max, (r) => monthName(r.key))} rows={report.months} rowKey={(r) => r.key} footer={footer} />
          </section>
          <section className={styles.section} aria-labelledby="inv-clients">
            <div className={styles.sectionHead}>
              <h2 id="inv-clients" className={styles.sectionTitle}>Nach Kunde</h2>
            </div>
            <Table tableKey="report-invoices-clients" columns={cols("Kunde", maxClient, (r) => r.label)} rows={report.clients} rowKey={(r) => r.key} footer={footer} />
          </section>
        </>
      )}
    </section>
  );
}
