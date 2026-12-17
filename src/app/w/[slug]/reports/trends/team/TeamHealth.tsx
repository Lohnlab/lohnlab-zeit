"use client";

import Link from "next/link";
import { Fragment } from "react";
import type { TeamRow } from "@/domain/trends/team";
import type { Role } from "@/lib/session";
import type { TeamTrends } from "@/server/reports/trends/team";
import { Avatar } from "@/ui/Avatar";
import { HeadCell, SizedTable } from "@/ui/columns/SizedTable";
import { Truncate } from "@/ui/columns/Truncate";
import { useColumnSizing, type ColumnSizing, type ColumnSpec } from "@/ui/columns/useColumnSizing";
import { EmptyState } from "@/ui/EmptyState";
import { IconTime } from "@/ui/icons";
import { ReportQuery } from "../../_parts/controls";
import { dayName, entriesHref, hoursWhole, monthName, monthShort, percent, rangeName } from "../../_parts/format";
import { Sparkline } from "../_parts/TrendCharts";
import { TrendsHead } from "../_parts/TrendsHead";
import { GroupFilters } from "../../_parts/controls";
import styles from "../../reports.module.css";
import own from "../trends.module.css";

/**
 * Person first, the signals to discuss next, then the figures. People stay in name order: the
 * screen does not rank them, and no person or figure is drawn in an alarm color.
 */
const COLUMNS: ColumnSpec[] = [
  { key: "person", min: 180, sticky: true },
  { key: "signals", width: 264, min: 160, hide: "phone" },
  { key: "spark", width: 148, hide: "tablet" },
  { key: "util", width: 104, phoneWidth: 88 },
  { key: "over", width: 112, hide: "narrow" },
  { key: "under", width: 104, hide: "tablet" },
  { key: "timeOff", width: 96, hide: "tablet" },
  { key: "internal", width: 88, hide: "wide" },
  { key: "clients", width: 96, hide: "wide" },
  { key: "logging", width: 136, hide: "desktop" },
];

export function TeamHealth(props: { slug: string; role: Role; trends: TeamTrends }) {
  return (
    <ReportQuery>
      <Team {...props} />
    </ReportQuery>
  );
}

function Team({ slug, role, trends }: { slug: string; role: Role; trends: TeamTrends }) {
  const { health, range, bucket, from, today, avatars, ownRowOnly } = trends;
  const sizing = useColumnSizing("trends.team", COLUMNS);
  const rows = health.rows;
  const withSignals = rows.filter((r) => r.signals.length > 0);
  const meta =
    bucket === "week"
      ? `Die letzten 13 Wochen, ${rangeName(from, today)}, nach Woche. Diese Woche ist bis heute.`
      : `${monthName(from)} bis ${monthName(today)} nach Monat. Wochenzählungen nutzen abgeschlossene Wochen.`;

  return (
    <section className={`${styles.report} ${styles.vizScope}`}>
      <TrendsHead
        slug={slug}
        screen="team"
        role={role}
        title={ownRowOnly ? "Deine Auslastung" : "Teamstatus"}
        meta={meta}
        range={range}
        bucket={bucket}
        extra={ownRowOnly ? null : <GroupFilters teams={trends.teams} value={{ team: trends.team }} />}
      />
      {rows.length === 0 && trends.team ? (
        <EmptyState title="Keine Personen in diesem Team" description="Keine Person in diesem Team hat in diesem Zeitraum Kapazität. Füge Personen auf dem Bildschirm Team hinzu oder setze den Filter zurück." />
      ) : rows.length === 0 ? (
        <EmptyState title="Keine Personen in diesem Zeitraum" description="Der Teamstatus listet die Personen des Workspaces mit Kapazität und erfasster Zeit." />
      ) : (
        <>
          <p className={own.attention}>
            {withSignals.length === 0 ? (
              <>{ownRowOnly ? "Kein Auslastungs- oder Erfassungssignal in diesem Zeitraum." : `Kein Auslastungs- oder Erfassungssignal für die ${rows.length} Personen in diesem Zeitraum.`}</>
            ) : ownRowOnly ? (
              <>Signale zum Prüfen: {withSignals[0].signals.map((s) => s.text.charAt(0).toLowerCase() + s.text.slice(1)).join("; ")}.</>
            ) : (
              <>
                Signale zum Besprechen mit {withSignals.length === 1 ? "einer Person" : `${withSignals.length} Personen`}:{" "}
                {withSignals.map((r, i) => (
                  <Fragment key={r.memberId}>
                    {i > 0 ? (i === withSignals.length - 1 ? " und " : ", ") : null}
                    <span className={own.attentionName}>{r.name}</span> ({r.signals.map((s) => s.text.charAt(0).toLowerCase() + s.text.slice(1)).join("; ")})
                  </Fragment>
                ))}
                .
              </>
            )}
          </p>
          <SizedTable sizing={sizing} cardClassName={styles.card} className={styles.table} caption="Teamstatus">
            <thead>
              <tr>
                <HeadCell sizing={sizing} col="person" label="Person">
                  Person
                </HeadCell>
                <HeadCell sizing={sizing} col="signals" label="Signale">
                  Signale zum Besprechen
                </HeadCell>
                <HeadCell sizing={sizing} col="spark" label="Erfasst gegen Kapazität">
                  {bucket === "week" ? "Stunden nach Woche" : "Stunden nach Monat"}
                </HeadCell>
                <HeadCell sizing={sizing} col="util" label="Auslastung" className={styles.num}>
                  Auslastung
                </HeadCell>
                <HeadCell sizing={sizing} col="over" label="Wochen über Kapazität" className={styles.num}>
                  Wochen über
                </HeadCell>
                <HeadCell sizing={sizing} col="under" label="Wochen unter der Hälfte" className={styles.num}>
                  Unter der Hälfte
                </HeadCell>
                <HeadCell sizing={sizing} col="timeOff" label="Abwesenheit" className={styles.num}>
                  Abwesenheit
                </HeadCell>
                <HeadCell sizing={sizing} col="internal" label="Interner Anteil" className={styles.num}>
                  Intern
                </HeadCell>
                <HeadCell sizing={sizing} col="clients" label="Kunden pro Monat" className={styles.num}>
                  Kunden pro Monat
                </HeadCell>
                <HeadCell sizing={sizing} col="logging" label="Erfassungsverzögerung" className={styles.num}>
                  Erfassungsverzögerung
                </HeadCell>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <PersonRow key={r.memberId} slug={slug} row={r} avatar={avatars[r.memberId] ?? null} sizing={sizing} bucket={bucket} target={health.targetPct} />
              ))}
            </tbody>
          </SizedTable>
          <p className={styles.note}>
            Das sind Signale zum Durchsprechen mit jeder Person, keine Bewertungen. Die Auslastung ist abrechenbare Stunden geteilt durch verfügbare Stunden (Wochenstunden auf
            Montag bis Freitag verteilt, abzüglich Firmenfeiertage und Abwesenheit), gegen das Ziel von {health.targetPct} %. Wochen über: abgeschlossene Wochen mit mehr als 110 % der verfügbaren Stunden, mit der
            längsten Serie. Unter der Hälfte: abgeschlossene Wochen unter 50 %. Intern: Anteil erfasster Stunden an internen Projekten. Erfassungsverzögerung: Median der Tage vom
            Datum des Eintrags bis zur Erfassung sowie Anteil, der mehr als 3 Tage später geschrieben wurde; importierte Einträge sind ausgeschlossen.
          </p>
        </>
      )}
    </section>
  );
}

function PersonRow({ slug, row, avatar, sizing, bucket, target }: { slug: string; row: TeamRow; avatar: string | null; sizing: ColumnSizing; bucket: "month" | "week"; target: number }) {
  const td = sizing.cell;
  // Someone who logged nothing (an owner who does not track time) has no figures to read.
  const none = row.loggedMinutes === 0 && row.timeOffMinutes === 0;
  const label = (p: TeamRow["points"][number]) => (bucket === "week" ? `Woche ab ${dayName(p.start)}` : monthShort(p.start));
  return (
    <tr>
      <td {...td("person")}>
        <span className={styles.nameCell}>
          <Avatar name={row.name} src={avatar} size={20} />
          <span className={styles.nameStack}>
            <Truncate text={row.name} />
            {row.signals[0] ? <span className={styles.phoneOnly}>{row.signals[0].text}</span> : null}
          </span>
        </span>
      </td>
      <td {...td("signals")}>
        {row.signals.length > 0 ? (
          <span className={own.signals}>
            {row.signals.map((s) => (
              <span key={s.kind} className={own.flag}>
                <IconTime size={16} />
                <span>{s.text}</span>
              </span>
            ))}
          </span>
        ) : none ? (
          <span className={styles.faint}>Keine Zeit in diesem Zeitraum erfasst</span>
        ) : null}
      </td>
      <td {...td("spark")}>
        <Sparkline
          values={row.points.map((p) => p.loggedMinutes)}
          reference={row.points.map((p) => p.availableMinutes)}
          partialLast={row.points.at(-1)?.partial}
          width={128}
          label={`${row.name}, Stunden erfasst gegen verfügbare Stunden: ${row.points
            .map((p) => `${label(p)} ${hoursWhole(p.loggedMinutes)} of ${hoursWhole(p.availableMinutes)}`)
            .join(", ")}`}
        />
      </td>
      <td {...td("util", styles.num)}>
        {row.utilization !== null && !none ? (
          <Link className={styles.figureLink} href={entriesHref(slug, { ...row.filters.logged, billable: true })} title={`Ziel ${target} %`}>
            {percent(row.utilization)}
          </Link>
        ) : null}
      </td>
      <td {...td("over", styles.num)}>
        {row.weeksOver > 0 ? (
          <span className={own.twoLine}>
            <span>
              {row.weeksOver} of {row.completeWeeks}
            </span>
            <span>längste Serie {row.longestOverRun}</span>
          </span>
        ) : null}
      </td>
      <td {...td("under", styles.num)}>{row.weeksUnderHalf > 0 && !none ? `${row.weeksUnderHalf} of ${row.completeWeeks}` : null}</td>
      <td {...td("timeOff", styles.num)}>
        {row.timeOffMinutes > 0 ? (
          <Link className={styles.figureLink} href={entriesHref(slug, row.filters.timeOff)}>
            {hoursWhole(row.timeOffMinutes)} h
          </Link>
        ) : null}
      </td>
      <td {...td("internal", styles.num)}>
        {row.internalShare !== null && row.internalShare > 0 ? (
          <Link className={styles.figureLink} href={entriesHref(slug, row.filters.internal)}>
            {percent(row.internalShare)}
          </Link>
        ) : null}
      </td>
      <td {...td("clients", styles.num)}>{row.clientsPerMonth !== null ? row.clientsPerMonth.toFixed(1) : null}</td>
      <td {...td("logging", styles.num)}>
        {row.medianDelayDays !== null ? (
          <span className={own.twoLine}>
            <span>
              Median {Math.round(row.medianDelayDays)} {Math.round(row.medianDelayDays) === 1 ? "Tag" : "Tage"}
            </span>
            <span>{row.lateShare !== null ? `${percent(row.lateShare)} über 3 Tage` : ""}</span>
          </span>
        ) : null}
      </td>
    </tr>
  );
}
