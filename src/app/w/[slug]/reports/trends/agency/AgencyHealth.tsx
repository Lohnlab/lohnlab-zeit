"use client";

import Link from "next/link";
import type { AgencyTrends } from "@/server/reports/trends/agency";
import type { AgencyMonth } from "@/domain/trends/agency";
import { quarterLabel } from "@/domain/trends/changes";
import { quarterEnd, TERMS_HISTORY_FROM } from "@/domain/trends/range";
import type { Role } from "@/lib/session";
import { EmptyState } from "@/ui/EmptyState";
import { IconProjectedOver, IconUnder } from "@/ui/icons";
import { entriesHref, groupsHref, hoursWhole, money, moneyShort, monthName, monthShort, percent } from "../../_parts/format";
import { GroupFilters, ReportQuery, useQueryNav } from "../../_parts/controls";
import { Tabs } from "@/ui/Tabs";
import { CompareGroups } from "./CompareGroups";
import { ColumnChart, FigureRow, Legend, LineChart, Sparkline, type Column } from "../_parts/TrendCharts";
import { TrendsHead } from "../_parts/TrendsHead";
import styles from "../../reports.module.css";
import own from "../trends.module.css";
import { monthEndOf } from "@/domain/reports/dates";
import { aiMoney, formatTokens, usageHref } from "../../../_usage/format";

export function AgencyHealth(props: { slug: string; role: Role; trends: AgencyTrends; view: "health" | "compare" }) {
  return (
    <ReportQuery>
      <Agency {...props} />
    </ReportQuery>
  );
}

const yearOf = (month: string, i: number) => (i === 0 || month.slice(5, 7) === "01" ? month.slice(0, 4) : undefined);

function monthColumn(slug: string, m: { month: string; partial: boolean }, i: number, href: string, aria: string, lines: string[]): Column {
  const title = `${monthName(m.month)}${m.partial ? ", bis heute" : ""}`;
  return { key: m.month, label: monthShort(m.month), year: yearOf(m.month, i), partial: m.partial, href, aria: `${title}: ${aria}`, tooltip: { title, lines } };
}

function Agency({ slug, role, trends, view }: { slug: string; role: Role; trends: AgencyTrends; view: "health" | "compare" }) {
  const { go } = useQueryNav();
  const activeGroups = trends.groups.filter((g) => !g.archived);
  const { health, range } = trends;
  const months = health.months;
  const first = months[0];
  const lastComplete = [...months].reverse().find((m) => !m.partial) ?? null;
  const current = months.at(-1)!;
  const imported = health.importedMonths.some((m) => m < TERMS_HISTORY_FROM);
  const hasData = months.some((m) => m.loggedMinutes > 0);

  const meta = `${monthName(first.month)} bis ${monthName(current.month)} nach Monat. ${monthName(current.month, true).split(" ")[0]} ist bis heute.`;

  return (
    <section className={`${styles.report} ${styles.vizScope}`}>
      <TrendsHead
        slug={slug}
        screen="agency"
        role={role}
        title="Agenturstatus"
        meta={meta}
        range={range}
        extra={
          activeGroups.length > 0 ? (
            <>
              <Tabs
                size="sm"
                aria-label="Ansicht"
                value={view}
                onChange={(v) => go({ view: v === "compare" ? "compare" : null, pgroup: null })}
                items={[
                  { value: "health", label: "Überblick" },
                  { value: "compare", label: "Gruppen vergleichen" },
                ]}
              />
              {view === "health" ? <GroupFilters projectGroups={trends.groups} value={{ pgroup: trends.projectGroup }} /> : null}
            </>
          ) : null
        }
      />
      {view === "compare" && trends.compare ? (
        trends.compare.length === 0 ? (
          <EmptyState title="Keine Projektgruppen" description="Lege Projektgruppen auf dem Bildschirm Projekte an, um sie hier zu vergleichen." />
        ) : (
          <CompareGroups slug={slug} series={trends.compare} showFees />
        )
      ) : !hasData ? (
        <EmptyState title="Keine Zeit in diesem Zeitraum" description="Der Agenturstatus zeigt Stunden, Gebühren und Retainer nach Monat, sobald Zeit erfasst ist. Wähle einen längeren Zeitraum." />
      ) : (
        <>
          <WhatChanged slug={slug} trends={trends} />
          <div className={own.grid}>
            <HoursPanel slug={slug} months={months} lastComplete={lastComplete} />
            <DeliveryPanel slug={slug} trends={trends} imported={imported} />
            <FeesPanel slug={slug} months={months} lastComplete={lastComplete} costVisible={health.costVisible} />
            {health.teamVisible ? <UtilizationPanel slug={slug} months={months} lastComplete={lastComplete} targetPct={health.targetPct} /> : null}
            <ConcentrationPanel slug={slug} trends={trends} />
            {months.some((m) => m.aiRequests > 0) ? <AiUsagePanel slug={slug} months={months} lastComplete={lastComplete} costVisible={health.costVisible} /> : null}
            <InternalPanel slug={slug} trends={trends} />
          </div>
        </>
      )}
    </section>
  );
}

function WhatChanged({ slug, trends }: { slug: string; trends: AgencyTrends }) {
  const { changes } = trends;
  return (
    <section className={own.changes} aria-labelledby="what-changed">
      <h2 id="what-changed" className={own.changesTitle}>
        Was hat sich geändert
      </h2>
      {changes.length === 0 ? (
        <p className={own.change}>Keine Kennzahl hat sich zwischen den letzten zwei abgeschlossenen Monaten um 10 % oder 3 Punkte bewegt.</p>
      ) : (
        <ul className={own.changeList}>
          {changes.map((c) => (
            <li key={c.measure} className={own.change}>
              {c.direction === "up" ? <IconProjectedOver size={16} aria-label="Gestiegen" /> : <IconUnder size={16} aria-label="Gefallen" />}
              {c.filter ? (
                <Link className={own.changeLink} href={entriesHref(slug, c.filter)}>
                  {c.text}
                </Link>
              ) : (
                <span>{c.text}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Panel({ title, figure, children, wide }: { title: string; figure?: React.ReactNode; children: React.ReactNode; wide?: boolean }) {
  return (
    <section className={`${own.panel} ${wide ? own.panelWide : ""}`} aria-label={title}>
      <div className={own.panelHead}>
        <h2 className={own.panelTitle}>{title}</h2>
        {figure ? <p className={own.panelFigure}>{figure}</p> : null}
      </div>
      {children}
    </section>
  );
}

function HoursPanel({ slug, months, lastComplete }: { slug: string; months: AgencyMonth[]; lastComplete: AgencyMonth | null }) {
  const columns = months.map((m, i) =>
    monthColumn(
      slug,
      m,
      i,
      entriesHref(slug, m.filters.logged),
      `${hoursWhole(m.loggedMinutes)} Stunden erfasst, ${m.billableShare === null ? "none" : percent(m.billableShare)} abrechenbar`,
      [`${hoursWhole(m.loggedMinutes)} Stunden erfasst`, `${hoursWhole(m.billableMinutes)} abrechenbar, ${m.billableShare === null ? "0%" : percent(m.billableShare)}`, `${hoursWhole(m.nonBillableMinutes)} nicht abrechenbar`],
    ),
  );
  return (
    <Panel
      title="Erfasste Stunden"
      figure={
        lastComplete ? (
          <>
            {monthName(lastComplete.month)}: <strong>{hoursWhole(lastComplete.loggedMinutes)} Stunden</strong>,{" "}
            <strong>{lastComplete.billableShare === null ? "0%" : percent(lastComplete.billableShare)}</strong> abrechenbar. Abwesenheit ist ausgeschlossen.
          </>
        ) : null
      }
    >
      <ColumnChart
        label="Erfasste Stunden nach Monat, abrechenbar und nicht abrechenbar, mit dem abrechenbaren Anteil über jedem Monat"
        columns={columns}
        stacks={months.map((m) => [
          { value: m.billableMinutes, tone: "billable" },
          { value: m.nonBillableMinutes, tone: "other" },
        ])}
        tops={months.map((m) => (m.billableShare === null ? null : percent(m.billableShare)))}
      />
      <Legend
        items={[
          { label: "Abrechenbare Stunden", swatch: "billable" },
          { label: "Nicht abrechenbare Stunden", swatch: "other" },
        ]}
      />
      <p className={own.caveat}>Der Prozentwert über jedem Monat ist der abrechenbare Anteil. Öffne einen Monat für die Einträge.</p>
    </Panel>
  );
}

function UtilizationPanel({ slug, months, lastComplete, targetPct }: { slug: string; months: AgencyMonth[]; lastComplete: AgencyMonth | null; targetPct: number }) {
  const columns = months.map((m, i) =>
    monthColumn(
      slug,
      m,
      i,
      `/w/${slug}/reports/capacity?period=month&from=${m.month}&to=${m.filters.logged.to}`,
      `${m.utilization === null ? "keine verfügbaren Stunden" : `${percent(m.utilization)} Auslastung`}`,
      [
        `${m.utilization === null ? "Keine verfügbaren Stunden" : `${percent(m.utilization)} Auslastung`}`,
        `${hoursWhole(m.availableMinutes ?? 0)} hours available${m.partial ? " bis heute" : ""}`,
        `Ziel ${targetPct} %`,
      ],
    ),
  );
  // The axis reaches past the target and the highest month, so the target line is always drawn.
  const max = Math.max(targetPct / 100, ...months.map((m) => m.utilization ?? 0));
  return (
    <Panel
      title="Teamauslastung"
      figure={
        lastComplete && lastComplete.utilization !== null ? (
          <>
            {monthName(lastComplete.month)}: <strong>{percent(lastComplete.utilization)}</strong> der verfügbaren Stunden waren abrechenbar, gegen ein Ziel von {targetPct} %.
          </>
        ) : null
      }
    >
      <LineChart
        label={`Teamauslastung nach Monat gegen das Ziel von ${targetPct} %`}
        columns={columns}
        series={[{ key: "u", values: months.map((m) => m.utilization) }]}
        yMax={Math.ceil(max * 10 + 0.5) / 10}
        format={(v) => percent(v)}
        reference={{ value: targetPct / 100, label: `Ziel ${targetPct} %` }}
      />
      <p className={own.caveat}>Abrechenbare Stunden geteilt durch verfügbare Stunden: Wochenstunden auf Montag bis Freitag verteilt, abzüglich Firmenfeiertage und Abwesenheit. Öffne einen Monat für den Kapazitätsbericht.</p>
    </Panel>
  );
}

function FeesPanel({ slug, months, lastComplete, costVisible }: { slug: string; months: AgencyMonth[]; lastComplete: AgencyMonth | null; costVisible: boolean }) {
  const columns = months.map((m, i) =>
    monthColumn(
      slug,
      m,
      i,
      `/w/${slug}/reports/efficiency?from=${m.month.slice(0, 7)}&to=${m.month.slice(0, 7)}`,
      `${money(m.feeCents)} Gebühren${m.feePerHourCents !== null ? `, ${money(m.feePerHourCents)} pro geleisteter Stunde` : ""}`,
      [
        `${money(m.feeCents)} Gebühren`,
        `${money(m.retainerFeeCents)} Retainer-Gebühren, ${money(m.hourlyFeeCents)} stundenbasiert`,
        m.feePerHourCents !== null ? `${money(m.feePerHourCents)} per hour worked` : "Gebühr pro Stunde nach Monatsende",
        ...(costVisible && m.costCents !== null ? [`${money(m.costCents)} Kosten${m.marginCents !== null ? `, ${money(m.marginCents)} Marge` : ""}`] : []),
      ],
    ),
  );
  return (
    <Panel
      title="Gebühren und Gebühr pro geleisteter Stunde"
      figure={
        lastComplete ? (
          <>
            {monthName(lastComplete.month)}: <strong>{money(lastComplete.feeCents)}</strong> Gebühren,{" "}
            <strong>{lastComplete.feePerHourCents !== null ? money(lastComplete.feePerHourCents) : "keine Stunden"}</strong> pro Stunde an Kundenarbeit
            {costVisible && lastComplete.marginCents !== null ? (
              <>
                , <strong>{money(lastComplete.marginCents)}</strong> Marge
              </>
            ) : null}
            .
          </>
        ) : null
      }
    >
      <ColumnChart
        label="Gebühren nach Monat: Retainer-Gebühren und stundenbasierte Beträge"
        columns={columns}
        stacks={months.map((m) => [
          { value: m.retainerFeeCents, tone: "billable" },
          { value: m.hourlyFeeCents, tone: "other" },
        ])}
        tops={months.map((m) => (m.feeCents > 0 ? moneyShort(m.feeCents) : null))}
        height={120}
      />
      <FigureRow label="Gebühr pro geleisteter Stunde" values={months.map((m) => (m.feePerHourCents === null ? null : moneyShort(m.feePerHourCents)))} />
      {costVisible ? (
        <>
          <FigureRow label="Kosten" values={months.map((m) => (m.costCents === null || m.partial ? null : moneyShort(m.costCents)))} muted={months.map(() => true)} />
          <FigureRow label="Marge" values={months.map((m) => (m.marginCents === null ? null : moneyShort(m.marginCents)))} />
        </>
      ) : null}
      <Legend
        items={[
          { label: "Retainer-Gebühren", swatch: "billable" },
          { label: "Stundenbasierter Betrag", swatch: "other" },
        ]}
      />
    </Panel>
  );
}

/** AI usage by month beside the hours: cost and its share of cost for an owner; requests and tokens for others. */
function AiUsagePanel({ slug, months, lastComplete, costVisible }: { slug: string; months: AgencyMonth[]; lastComplete: AgencyMonth | null; costVisible: boolean }) {
  const href = (m: AgencyMonth) => usageHref(slug, { from: m.month, to: monthEndOf(m.month) });
  const value = (m: AgencyMonth) => (costVisible ? (m.aiCostCents ?? 0) : m.aiRequests);
  const text = (m: AgencyMonth) => (costVisible ? aiMoney(m.aiCostCents ?? 0) : `${m.aiRequests.toLocaleString("de-DE")} Anfragen`);
  const columns = months.map((m, i) =>
    monthColumn(slug, m, i, href(m), `${text(m)} KI-Nutzung`, [
      costVisible ? `${aiMoney(m.aiCostCents ?? 0)} KI-Kosten` : `${m.aiRequests.toLocaleString("de-DE")} Anfragen`,
      ...(costVisible && m.aiCostShare !== null ? [`${percent(m.aiCostShare)} der Kosten an Kundenarbeit`] : []),
      `${formatTokens(m.aiTokensIn)} Token rein, ${formatTokens(m.aiTokensOut)} raus`,
    ]),
  );
  return (
    <Panel
      title={costVisible ? "KI-Kosten nach Monat" : "KI-Anfragen nach Monat"}
      figure={
        lastComplete ? (
          <>
            {monthName(lastComplete.month)}:{" "}
            <Link className={styles.figureLink} href={href(lastComplete)}>
              <strong>{text(lastComplete)}</strong>
            </Link>
            {costVisible && lastComplete.aiCostShare !== null ? (
              <>
                , <strong>{percent(lastComplete.aiCostShare)}</strong> der Kosten an Kundenarbeit
              </>
            ) : null}
            .
          </>
        ) : null
      }
    >
      <ColumnChart
        label={costVisible ? "KI-Kosten nach Monat" : "KI-Anfragen nach Monat"}
        columns={columns}
        stacks={months.map((m) => [{ value: value(m), tone: "other" }])}
        tops={months.map((m) => (value(m) > 0 ? (costVisible ? moneyShort(m.aiCostCents ?? 0) : m.aiRequests.toLocaleString("de-DE")) : null))}
        height={96}
      />
      {costVisible ? (
        <FigureRow label="Anteil der Kosten" values={months.map((m) => (m.aiCostShare === null || m.aiRequests === 0 ? null : percent(m.aiCostShare)))} />
      ) : (
        <FigureRow label="Token rein" values={months.map((m) => (m.aiTokensIn > 0 ? formatTokens(m.aiTokensIn) : null))} />
      )}
    </Panel>
  );
}

function DeliveryPanel({ slug, trends, imported }: { slug: string; trends: AgencyTrends; imported: boolean }) {
  const d = trends.health.delivery;
  if (d.length === 0) return null;
  const last = d.at(-1)!;
  const names = new Map(trends.health.retainerNames.map((r) => [r.projectId, r.clientName]));
  const overNames = [...new Set(last.overProjectIds.map((id) => names.get(id)).filter((n): n is string => Boolean(n)))];
  const columns: Column[] = d.map((m, i) => {
    const title = monthName(m.month);
    return {
      key: m.month,
      label: monthShort(m.month),
      year: yearOf(m.month, i),
      href: `/w/${slug}/reports/retainers?month=${m.month.slice(0, 7)}${m.over ? "&status=over" : ""}`,
      aria: `${title}: ${m.over} über, ${m.onTrack} im Plan, ${m.under} unter, ${hoursWhole(m.overMinutes)} Stunden über Kontingent`,
      tooltip: {
        title,
        lines: [`${m.over} über, ${m.onTrack} im Plan, ${m.under} unter`, `${hoursWhole(m.overMinutes)} Stunden über Kontingent`, ...(m.noHours ? [`${m.noHours} ohne gesetzte Stunden`] : [])],
      },
    };
  });
  return (
    <Panel
      title="Retainer-Erfüllung"
      figure={
        <>
          {monthName(last.month)}: <strong>{last.over}</strong> von {last.over + last.onTrack + last.under} Retainern über ihrem Kontingent um{" "}
          <strong>{hoursWhole(last.overMinutes)} hours</strong>
          {overNames.length ? <>: {overNames.join(", ")}</> : null}.
        </>
      }
    >
      <ColumnChart
        label="Retainer über, im Plan und unter ihrem Kontingent nach abgeschlossenem Monat"
        columns={columns}
        stacks={d.map((m) => [
          { value: m.over, tone: "over" },
          { value: m.onTrack, tone: "billable" },
          { value: m.under, tone: "under" },
        ])}
        height={120}
      />
      <FigureRow label="Stunden über Kontingent" values={d.map((m) => (m.overMinutes > 0 ? `+${hoursWhole(m.overMinutes)}` : null))} />
      <Legend
        items={[
          { label: "Über", swatch: "over" },
          { label: "Im Plan", swatch: "billable" },
          { label: "Unter der Hälfte", swatch: "under" },
        ]}
      />
      {imported ? (
        <p className={own.caveat}>
          Monate vor {monthName(TERMS_HISTORY_FROM)} nutzen das jeweils aktuelle Kontingent jedes Retainers: das frühere System hat keinen Verlauf der Konditionen gespeichert.
        </p>
      ) : null}
    </Panel>
  );
}

function ConcentrationPanel({ slug, trends }: { slug: string; trends: AgencyTrends }) {
  const q = trends.health.quarters;
  if (q.length === 0) return null;
  const lastFull = [...q].reverse().find((x) => !x.partial) ?? q.at(-1)!;
  const columns: Column[] = q.map((x, i) => {
    const title = `${quarterLabel(x.quarter)}${x.partial ? ", bis heute" : ""}`;
    const to = quarterEnd(x.quarter) < trends.today ? quarterEnd(x.quarter) : trends.today;
    return {
      key: x.quarter,
      label: quarterLabel(x.quarter).split(" ")[0],
      year: i === 0 || x.quarter.slice(5, 7) === "01" ? x.quarter.slice(0, 4) : undefined,
      partial: x.partial,
      href: groupsHref(slug, { from: x.quarter < trends.health.months[0].month ? trends.health.months[0].month : x.quarter, to, billable: true, projectTypes: ["retainer", "fixed_fee", "hourly"] }, "client"),
      aria: `${title}: größter Kunde ${x.topShare === null ? "keiner" : percent(x.topShare)}, größte fünf ${x.topFiveShare === null ? "keine" : percent(x.topFiveShare)} abrechenbarer Stunden`,
      tooltip: {
        title,
        lines: [
          x.topClient ? `Größter: ${x.topClient.clientName}, ${percent(x.topShare ?? 0)}` : "Keine abrechenbaren Stunden",
          `Größte fünf: ${x.topFiveShare === null ? "keine" : percent(x.topFiveShare)}`,
          `${x.clientCount} Kunden mit abrechenbaren Stunden`,
          ...(x.topFeeShare !== null ? [`Gebühren: größter ${percent(x.topFeeShare)}, fünf ${percent(x.topFiveFeeShare ?? 0)}`] : []),
        ],
      },
    };
  });
  return (
    <Panel
      title="Kundenkonzentration"
      figure={
        lastFull.topClient && lastFull.topShare !== null ? (
          <>
            {quarterLabel(lastFull.quarter)}: <strong>{lastFull.topClient.clientName}</strong> hielt <strong>{percent(lastFull.topShare)}</strong> abrechenbarer Stunden; die
            größten fünf hielten <strong>{percent(lastFull.topFiveShare ?? 0)}</strong>.
          </>
        ) : null
      }
    >
      <LineChart
        label="Anteil abrechenbarer Stunden des größten Kunden und der größten fünf, nach Quartal"
        columns={columns}
        series={[
          { key: "five", ink: true, values: q.map((x) => x.topFiveShare), label: "Fünf" },
          { key: "top", values: q.map((x) => x.topShare), label: "Größter" },
        ]}
        yMax={1}
        format={(v) => percent(v)}
      />
      {q.some((x) => x.topFeeShare !== null) ? (
        <FigureRow label="Anteil der Gebühren, größter Kunde" values={q.map((x) => (x.topFeeShare === null ? null : percent(x.topFeeShare)))} />
      ) : null}
      <Legend
        items={[
          { label: "Größter Kunde", swatch: "line" },
          { label: "Größte fünf Kunden", swatch: "ink" },
        ]}
      />
    </Panel>
  );
}

function InternalPanel({ slug, trends }: { slug: string; trends: AgencyTrends }) {
  const rows = trends.health.internal;
  const months = trends.health.months;
  const total = rows.reduce((s, r) => s + r.totalMinutes, 0);
  return (
    <Panel
      title="Nicht abrechenbare Zeit nach internem Projekt"
      figure={
        <>
          <strong>{hoursWhole(total)} hours</strong> von {monthName(months[0].month)} bis {monthName(months.at(-1)!.month)}, größte zuerst.
        </>
      }
    >
      {rows.length === 0 ? (
        <p className={own.caveat}>Keine nicht abrechenbare Zeit an internen Projekten in diesem Zeitraum.</p>
      ) : (
        <ul className={own.rankList}>
          {rows.slice(0, 8).map((r) => (
            <li key={r.projectId} className={own.rankRow}>
              <span className={own.rankName}>
                <span className={styles.nameText}>{r.projectName}</span>
                <span className={own.rankSub}>{r.clientName}</span>
              </span>
              <Sparkline values={r.months} partialLast tone="other" width={128} label={`${r.projectName} nicht abrechenbare Stunden nach Monat: ${r.months.map((m) => hoursWhole(m)).join(", ")}`} />
              <Link className={`${styles.figureLink} ${own.rankFigure}`} href={entriesHref(slug, r.filter)}>
                {hoursWhole(r.totalMinutes)}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
