import Link from "next/link";
import { forecastTaskList, type EstimateBasis, type Forecast, type ForecastListQuery, type PlacedTask } from "@/domain/asana/forecast";
import { addDays } from "@/domain/zoned";
import type { ForecastResult } from "@/server/reports/forecast";
import { AsanaMark } from "@/ui/AsanaMark";
import { EmptyState } from "@/ui/EmptyState";
import { IconBack, IconOpenExternal } from "@/ui/icons";
import { Tooltip } from "@/ui/Tooltip";
import { dayName, monthName, rangeName } from "../_parts/format";
import styles from "../reports.module.css";
import f from "./forecast.module.css";

// The Forecast report: decisions first (people over their available hours, retainers over their
// remaining hours, tasks the forecast cannot place), then people and clients by week and the
// retainers this month. Every figure links to the tasks behind it (?list=...) or to the report
// its comparison comes from. Asana text is rendered as text only.

type Props = { slug: string; result: ForecastResult; list: ForecastListQuery | null };

/** Minutes as hours with one decimal: the forecast is an estimate, so two decimals would overstate it. */
function h(minutes: number): string {
  const hours = Math.round((minutes / 60) * 10) / 10;
  // 0 is written without a decimal: "0.0" reads as a measured tenth.
  if (hours === 0) return "0";
  return hours.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** Below 3 minutes a figure rounds to 0.0 hours, so the cell stays blank. */
const shown = (minutes: number) => minutes >= 3;

function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString("de-DE")} ${n === 1 ? one : many}`;
}

function readAgo(iso: string | null): string {
  if (!iso) return "Asana wurde noch nicht gelesen.";
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (minutes < 2) return "Asana vor einer Minute gelesen.";
  if (minutes < 120) return `Asana vor ${minutes} Minuten gelesen.`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `Asana vor ${hours} Stunden gelesen.` : `Asana vor ${Math.round(hours / 24)} Tagen gelesen.`;
}

export function ForecastReport({ slug, result, list }: Props) {
  const base = `/w/${slug}/reports/forecast`;
  if (result.status !== "ok" || !result.forecast) {
    const notConnected = result.status === "not_connected";
    return (
      <section className={styles.report}>
        <header className={styles.head}>
          <h1 className={styles.title}>Prognose</h1>
        </header>
        <EmptyState
          title={notConnected ? "Asana ist nicht verbunden" : "Keine Asana-Projekte sind verknüpft"}
          description={
            notConnected
              ? "Die Prognose liest offene Aufgaben aus Asana. Verbind Asana in den Einstellungen und verknüpf dann Projekte."
              : result.seesEveryone
                ? "Die Prognose liest offene Aufgaben aus mit deinen Projekten verknüpften Asana-Projekten. Verknüpf Projekte, um zu starten."
                : "Die Prognose liest offene Aufgaben aus Asana-Projekten, die mit den von dir verwalteten Projekten verknüpft sind. Bitte einen Inhaber oder Administrator, ein Asana-Projekt zu verknüpfen."
          }
          action={
            result.seesEveryone ? (
              <Link className={f.action} href={notConnected ? `/w/${slug}/settings/integrations` : `/w/${slug}/settings/integrations/link-projects`}>
                <AsanaMark size={14} />
                {notConnected ? "Asana verbinden" : "Projekte verknüpfen"}
              </Link>
            ) : undefined
          }
        />
      </section>
    );
  }
  const fc = result.forecast;
  return (
    <section className={styles.report}>
      <header className={styles.head}>
        <div className={styles.titleBlock}>
          <h1 className={styles.title}>Prognose</h1>
          <p className={styles.meta}>
            Nächste {fc.weekStarts.length} Wochen, {rangeName(fc.weekStarts[0], fc.horizonEnd)}. {readAgo(result.lastReadAt)}
          </p>
        </div>
      </header>
      <div className={f.basis}>
        <p>Zählt nur offene Aufgaben mit Fälligkeit in verknüpften Asana-Projekten für {plural(result.linkedProjects, "Projekt", "Projekte")}.</p>
        <p>Stunden sind die Schätzung einer Aufgabe, sonst der Median der erfassten Stunden abgeschlossener Aufgaben in derselben Sektion (5 oder mehr), sonst des Projekts.</p>
      </div>
      {list ? <TaskList slug={slug} base={base} fc={fc} list={list} /> : <Main slug={slug} base={base} fc={fc} seesEveryone={result.seesEveryone} />}
    </section>
  );
}

function weekLabel(week: string): string {
  return dayName(week);
}

/**
 * The summary when nothing needs a decision. A manager sees only their own available hours, so the
 * sentence speaks for them alone and for the retainers they manage.
 */
export function noDecisionSentence(seesEveryone: boolean): string {
  return seesEveryone
    ? "Keine Person überschreitet ihre verfügbaren Stunden und kein Retainer wird voraussichtlich über das verbleibende Kontingent hinausgehen."
    : "Du überschreitest deine verfügbaren Stunden nicht, und kein von dir verwalteter Retainer wird voraussichtlich über das verbleibende Kontingent hinausgehen.";
}

function Main({ slug, base, fc, seesEveryone }: { slug: string; base: string; fc: Forecast; seesEveryone: boolean }) {
  const { overloads, retainersOver, noAssignee, unknownAssignee, noDueDate, noEstimate } = fc.needs;
  const projectsOver = fc.needs.projectsOver ?? [];
  const decisions = overloads.length + retainersOver.length + projectsOver.length;
  const overParts = [
    overloads.length > 0 ? plural(overloads.length, "Personenwoche", "Personenwochen") + " über verfügbaren Stunden" : null,
    retainersOver.length > 0 ? plural(retainersOver.length, "Retainer", "Retainer") + " über verbleibendem Kontingent" : null,
    projectsOver.length > 0 ? plural(projectsOver.length, "Projekt", "Projekte") + " über verbleibendem Stundenbudget" : null,
  ].filter((x): x is string => x !== null);
  const weekEnd = (w: string) => addDays(w, 6);
  const month = monthName(fc.month);
  const peopleRows = fc.people.filter((p) => shown(p.expected) || p.weeks.some((c) => c.available !== null));

  return (
    <>
      <section className={styles.section} aria-labelledby="decisions">
        <div className={styles.sectionHead}>
          <h2 id="decisions" className={styles.sectionTitle}>
            Entscheidung nötig
          </h2>
        </div>
        <p className={styles.summary}>
          {decisions === 0 ? (
            <>{noDecisionSentence(seesEveryone)}</>
          ) : (
            <>
              <span className={styles.mark}>{overParts.length > 1 ? `${overParts.slice(0, -1).join(", ")} und ${overParts.at(-1)}` : overParts[0]}</span>
              , unten aufgeführt.
            </>
          )}
        </p>
        {decisions > 0 ? (
          <ul className={f.decisionList} aria-label="Personen, Retainer und Projekte über ihrem Stundenkontingent">
            {overloads.map((o) => (
              <li key={`${o.memberId}|${o.weekStart}`} className={f.decisionItem}>
                <span className={f.decisionName}>{o.name}</span>
                <span className={f.decisionLine}>
                  Woche ab {weekLabel(o.weekStart)},{" "}
                  <Link className={styles.figureLink} href={`${base}?list=person&member=${o.memberId}&week=${o.weekStart}`}>
                    {h(o.expected)}
                  </Link>{" "}
                  erwartet,{" "}
                  <Link className={styles.figureLink} href={`/w/${slug}/reports/capacity?from=${o.weekStart}&to=${weekEnd(o.weekStart)}`}>
                    {h(o.available)}
                  </Link>{" "}
                  verfügbar, <span className={styles.negative}>{h(o.over)} über</span>
                </span>
              </li>
            ))}
            {retainersOver.map((r) => (
              <li key={r.projectId} className={f.decisionItem}>
                <span className={f.decisionName}>
                  {r.clientName}, {r.projectName}
                </span>
                <span className={f.decisionLine}>
                  {month},{" "}
                  <Link className={styles.figureLink} href={`${base}?list=retainer&project=${r.projectId}`}>
                    {h(r.expected)}
                  </Link>{" "}
                  erwartet,{" "}
                  <Link className={styles.figureLink} href={`/w/${slug}/reports/retainers?month=${fc.month.slice(0, 7)}`}>
                    {h(r.remainingMinutes ?? 0)}
                  </Link>{" "}
                  verbleibend, <span className={styles.negative}>{h(-(r.difference ?? 0))} über</span>
                </span>
              </li>
            ))}
            {projectsOver.map((r) => (
              <li key={`p${r.projectId}`} className={f.decisionItem}>
                <span className={f.decisionName}>
                  {r.clientName}, {r.projectName}
                </span>
                <span className={f.decisionLine}>
                  Nächste {fc.weekStarts.length} Wochen,{" "}
                  <Link className={styles.figureLink} href={`${base}?list=project&project=${r.projectId}`}>
                    {h(r.expected)}
                  </Link>{" "}
                  erwartet,{" "}
                  <Link className={styles.figureLink} href={`/w/${slug}/reports/projects`}>
                    {h(r.remainingMinutes ?? 0)}
                  </Link>{" "}
                  im Budget übrig, <span className={styles.negative}>{h(-(r.difference ?? 0))} über</span>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        {decisions > 0 ? (
          <div className={`${styles.card} ${f.decisionCard}`}>
            <table className={`${styles.table} ${f.decisionTable}`}>
              <caption className="visually-hidden">Personen, Retainer und Projekte über ihrem Stundenkontingent</caption>
              <thead>
                <tr>
                  <th>Person, Retainer oder Projekt</th>
                  <th className={f.colWhen}>Zeitraum</th>
                  <th className={`${styles.num} ${f.colFigure}`}>Erwartet</th>
                  <th className={`${styles.num} ${f.colFigureWide}`}>Verfügbar oder verbleibend</th>
                  <th className={`${styles.num} ${f.colFigure}`}>Über</th>
                </tr>
              </thead>
              <tbody>
                {overloads.map((o) => (
                  <tr key={`${o.memberId}|${o.weekStart}`}>
                    <td className={f.name}>{o.name}</td>
                    <td>Woche ab {weekLabel(o.weekStart)}</td>
                    <td className={styles.num}>
                      <Link className={styles.figureLink} href={`${base}?list=person&member=${o.memberId}&week=${o.weekStart}`}>
                        {h(o.expected)}
                      </Link>
                    </td>
                    <td className={styles.num}>
                      <Link className={styles.figureLink} href={`/w/${slug}/reports/capacity?from=${o.weekStart}&to=${weekEnd(o.weekStart)}`}>
                        {h(o.available)}
                      </Link>
                    </td>
                    <td className={`${styles.num} ${styles.negative}`}>{h(o.over)}</td>
                  </tr>
                ))}
                {retainersOver.map((r) => (
                  <tr key={r.projectId}>
                    <td className={f.name}>
                      {r.clientName}, {r.projectName}
                    </td>
                    <td>{month}</td>
                    <td className={styles.num}>
                      <Link className={styles.figureLink} href={`${base}?list=retainer&project=${r.projectId}`}>
                        {h(r.expected)}
                      </Link>
                    </td>
                    <td className={styles.num}>
                      <Link className={styles.figureLink} href={`/w/${slug}/reports/retainers?month=${fc.month.slice(0, 7)}`}>
                        {h(r.remainingMinutes ?? 0)}
                      </Link>
                    </td>
                    <td className={`${styles.num} ${styles.negative}`}>{h(-(r.difference ?? 0))}</td>
                  </tr>
                ))}
                {projectsOver.map((r) => (
                  <tr key={`p${r.projectId}`}>
                    <td className={f.name}>
                      {r.clientName}, {r.projectName}
                    </td>
                    <td>Nächste {fc.weekStarts.length} Wochen</td>
                    <td className={styles.num}>
                      <Link className={styles.figureLink} href={`${base}?list=project&project=${r.projectId}`}>
                        {h(r.expected)}
                      </Link>
                    </td>
                    <td className={styles.num}>
                      <Link className={styles.figureLink} href={`/w/${slug}/reports/projects`}>
                        {h(r.remainingMinutes ?? 0)}
                      </Link>
                    </td>
                    <td className={`${styles.num} ${styles.negative}`}>{h(-(r.difference ?? 0))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <ul className={f.gaps} aria-label="Aufgaben, die die Prognose nicht vollständig platzieren kann">
          <Gap href={`${base}?list=no-assignee`} count={noAssignee.length} words="ohne Zuweisung" />
          <Gap href={`${base}?list=no-due`} count={noDueDate.length} words="ohne Fälligkeit, nicht gezählt" />
          <Gap href={`${base}?list=no-estimate`} count={noEstimate.length} words="ohne Schätzung" />
          {unknownAssignee.length > 0 ? <Gap href={`${base}?list=unknown-assignee`} count={unknownAssignee.length} words="einer Person außerhalb dieses Workspaces zugewiesen" /> : null}
        </ul>
      </section>

      <section className={styles.section} aria-labelledby="people">
        <div className={styles.sectionHead}>
          <h2 id="people" className={styles.sectionTitle}>
            Personen nach Woche
          </h2>
          <p className={styles.sectionNote}>
            Erwartete Stunden gegenüber verfügbaren Stunden (Kapazität abzüglich Abwesenheit und Feiertage).
            {seesEveryone ? null : " Du siehst nur deine eigenen verfügbaren Stunden."}
          </p>
        </div>
        <div className={styles.card}>
          <table className={`${styles.table} ${f.weekTable}`}>
            <caption className="visually-hidden">Erwartete und verfügbare Stunden nach Person und Woche</caption>
            <thead>
              <tr>
                <th className={f.colName}>Person</th>
                {fc.weekStarts.map((w) => (
                  <th key={w} className={`${styles.num} ${f.colWeek}`}>
                    {weekLabel(w)}
                  </th>
                ))}
                <th className={`${styles.num} ${f.colWeek}`}>Summe</th>
              </tr>
            </thead>
            <tbody>
              {peopleRows.map((p) => (
                <tr key={p.memberId}>
                  <td className={f.name}>{p.name}</td>
                  {p.weeks.map((c) => (
                    <td key={c.weekStart} className={`${styles.num} ${f.weekCell}`}>
                      <WeekFigure
                        expected={c.expected}
                        available={c.available}
                        href={`${base}?list=person&member=${p.memberId}&week=${c.weekStart}`}
                      />
                    </td>
                  ))}
                  <td className={`${styles.num} ${f.weekCell}`}>
                    {shown(p.expected) ? (
                      <Link className={styles.figureLink} href={`${base}?list=person&member=${p.memberId}`}>
                        {h(p.expected)}
                      </Link>
                    ) : null}
                  </td>
                </tr>
              ))}
              <NoPersonRow base={base} fc={fc} kind="no-assignee" label="Keine Zuweisung" />
              <NoPersonRow base={base} fc={fc} kind="unknown-assignee" label="Zugewiesene Person nicht in diesem Workspace" />
            </tbody>
          </table>
        </div>
        <p className={styles.note}>
          {h(fc.totals.expected)} erwartete Stunden in {plural(fc.totals.placedTasks, "Aufgabe", "Aufgaben")}: {h(fc.totals.fromEstimate)} aus Schätzungen und{" "}
          {h(fc.totals.fromHistory)} aus Verlauf.
        </p>
      </section>

      {fc.clients.length > 0 ? (
        <section className={styles.section} aria-labelledby="clients">
          <div className={styles.sectionHead}>
            <h2 id="clients" className={styles.sectionTitle}>
              Kunden nach Woche
            </h2>
          </div>
          <div className={styles.card}>
            <table className={`${styles.table} ${f.weekTable}`}>
              <caption className="visually-hidden">Erwartete Stunden nach Kunde und Woche</caption>
              <thead>
                <tr>
                  <th className={f.colName}>Kunde</th>
                  {fc.weekStarts.map((w) => (
                    <th key={w} className={`${styles.num} ${f.colWeek}`}>
                      {weekLabel(w)}
                    </th>
                  ))}
                  <th className={`${styles.num} ${f.colWeek}`}>Summe</th>
                </tr>
              </thead>
              <tbody>
                {fc.clients.map((c) => (
                  <tr key={c.clientId}>
                    <td className={f.name}>{c.clientName}</td>
                    {c.weeks.map((w) => (
                      <td key={w.weekStart} className={styles.num}>
                        {shown(w.expected) ? (
                          <Link className={styles.figureLink} href={`${base}?list=client&client=${c.clientId}&week=${w.weekStart}`}>
                            {h(w.expected)}
                          </Link>
                        ) : null}
                      </td>
                    ))}
                    <td className={styles.num}>
                      <Link className={styles.figureLink} href={`${base}?list=client&client=${c.clientId}`}>
                        {h(c.expected)}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {fc.retainers.length > 0 ? (
        <section className={styles.section} aria-labelledby="retainers">
          <div className={styles.sectionHead}>
            <h2 id="retainers" className={styles.sectionTitle}>
              Retainer in {month}
            </h2>
            <p className={styles.sectionNote}>Erwartete Stunden von heute bis Monatsende gegen das verbleibende Stundenkontingent.</p>
          </div>
          <div className={styles.card}>
            <table className={styles.table}>
              <caption className="visually-hidden">Erwartete Stunden gegen verbleibende Stunden je Retainer</caption>
              <thead>
                <tr>
                  <th className={f.colName}>Retainer</th>
                  <th className={styles.num}>Erwartet</th>
                  <th className={styles.num}>Verbleibend</th>
                  <th className={styles.num}>Differenz</th>
                </tr>
              </thead>
              <tbody>
                {fc.retainers.map((r) => (
                  <tr key={r.projectId}>
                    <td className={f.name}>
                      {r.clientName}, {r.projectName}
                    </td>
                    <td className={styles.num}>
                      <Link className={styles.figureLink} href={`${base}?list=retainer&project=${r.projectId}`}>
                        {h(r.expected)}
                      </Link>
                    </td>
                    <td className={styles.num}>
                      {r.remainingMinutes === null ? (
                        <span className={styles.faint}>Keine Stunden gesetzt</span>
                      ) : (
                        <Link className={styles.figureLink} href={`/w/${slug}/reports/retainers?month=${fc.month.slice(0, 7)}`}>
                          {h(r.remainingMinutes)}
                        </Link>
                      )}
                    </td>
                    <td className={`${styles.num} ${r.difference !== null && r.difference < 0 ? styles.negative : ""}`}>
                      {r.difference === null ? null : r.difference < 0 ? `${h(-r.difference)} über` : `${h(r.difference)} übrig`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
      {(fc.projects ?? []).length > 0 ? (
        <section className={styles.section} aria-labelledby="projects">
          <div className={styles.sectionHead}>
            <h2 id="projects" className={styles.sectionTitle}>
              Pauschal- und Stundenprojekte, nächste {fc.weekStarts.length} Wochen
            </h2>
            <p className={styles.sectionNote}>Erwartete Stunden in den nächsten {fc.weekStarts.length} Wochen gegen das heute verbleibende Stundenbudget des Projekts.</p>
          </div>
          <div className={styles.card}>
            <table className={styles.table}>
              <caption className="visually-hidden">Erwartete Stunden gegen verbleibendes Stundenbudget je Projekt</caption>
              <thead>
                <tr>
                  <th className={f.colName}>Projekt</th>
                  <th className={styles.num}>Erwartet</th>
                  <th className={styles.num}>Im Budget übrig</th>
                  <th className={styles.num}>Differenz</th>
                </tr>
              </thead>
              <tbody>
                {fc.projects.map((r) => (
                  <tr key={r.projectId}>
                    <td className={f.name}>
                      {r.clientName}, {r.projectName}
                    </td>
                    <td className={styles.num}>
                      <Link className={styles.figureLink} href={`${base}?list=project&project=${r.projectId}`}>
                        {h(r.expected)}
                      </Link>
                    </td>
                    <td className={styles.num}>
                      {r.remainingMinutes === null ? (
                        <span className={styles.faint}>Kein Stundenbudget</span>
                      ) : (
                        <Link className={styles.figureLink} href={`/w/${slug}/reports/projects`}>
                          {h(r.remainingMinutes)}
                        </Link>
                      )}
                    </td>
                    <td className={`${styles.num} ${r.difference !== null && r.difference < 0 ? styles.negative : ""}`}>
                      {r.difference === null ? null : r.difference < 0 ? `${h(-r.difference)} über` : `${h(r.difference)} übrig`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </>
  );
}

/** Expected hours of tasks with no assignee, or an assignee who is not a person here, by week. */
function NoPersonRow({ base, fc, kind, label }: { base: string; fc: Forecast; kind: "no-assignee" | "unknown-assignee"; label: string }) {
  const tasks = kind === "no-assignee" ? fc.needs.noAssignee : fc.needs.unknownAssignee;
  const weeks = fc.weekStarts.map((w) => ({ week: w, minutes: tasks.reduce((s, t) => s + (t.byWeek[w] ?? 0), 0) }));
  const total = weeks.reduce((s, w) => s + w.minutes, 0);
  if (!shown(total)) return null;
  return (
    <tr>
      <td className={`${f.name} ${styles.faint}`}>{label}</td>
      {weeks.map((w) => (
        <td key={w.week} className={`${styles.num} ${f.weekCell}`}>
          {shown(w.minutes) ? (
            <Link className={styles.figureLink} href={`${base}?list=${kind}&week=${w.week}`}>
              {h(w.minutes)}
            </Link>
          ) : null}
        </td>
      ))}
      <td className={`${styles.num} ${f.weekCell}`}>
        <Link className={styles.figureLink} href={`${base}?list=${kind}`}>
          {h(total)}
        </Link>
      </td>
    </tr>
  );
}

function Gap({ href, count, words }: { href: string; count: number; words: string }) {
  return (
    <li className={f.gap}>
      {count > 0 ? (
        <Link className={f.gapLink} href={href}>
          <span className={f.gapCount}>{count.toLocaleString("de-DE")}</span> {count === 1 ? "Aufgabe" : "Aufgaben"} {words}
        </Link>
      ) : (
        <span className={styles.faint}>
          <span className={f.gapCount}>0</span> Aufgaben {words}
        </span>
      )}
    </li>
  );
}

function WeekFigure({ expected, available, href }: { expected: number; available: number | null; href: string }) {
  const over = available !== null && expected > available;
  if (!shown(expected) && available === null) return null;
  return (
    <span className={f.weekFigure}>
      <span>
        {shown(expected) ? (
          <Link className={`${styles.figureLink} ${over ? styles.negative : ""}`} href={href}>
            {h(expected)}
          </Link>
        ) : null}
      </span>
      {available !== null ? (
        <Tooltip label={`${h(available)} Stunden verfügbar`}>
          <span className={f.weekSub} tabIndex={0}>
            {over ? <span className={styles.negative}>{h(expected - available)} über</span> : <>{h(available - expected)} übrig</>}
          </span>
        </Tooltip>
      ) : null}
    </span>
  );
}

const BASIS: Record<EstimateBasis, string> = {
  estimate: "Schätzung",
  history_section: "Aus Verlauf, Sektion",
  history_project: "Aus Verlauf, Projekt",
  none: "Keine Schätzung oder kein Verlauf",
};

function listTitle(list: ForecastListQuery, fc: Forecast): string {
  const person = list.kind === "person" ? fc.people.find((p) => p.memberId === list.memberId)?.name : null;
  const client = list.kind === "client" ? fc.clients.find((c) => c.clientId === list.clientId)?.clientName : null;
  const retainer = list.kind === "retainer" ? fc.retainers.find((r) => r.projectId === list.projectId) : null;
  const project = list.kind === "project" ? fc.projects.find((r) => r.projectId === list.projectId) : null;
  const week = "week" in list && list.week ? `, Woche ab ${dayName(list.week)}` : "";
  switch (list.kind) {
    case "no-assignee":
      return `Aufgaben ohne Zuweisung${week}`;
    case "unknown-assignee":
      return `Aufgaben, die einer Person außerhalb dieses Workspaces zugewiesen sind${week}`;
    case "no-due":
      return "Aufgaben ohne Fälligkeit";
    case "no-estimate":
      return "Aufgaben ohne Schätzung";
    case "person":
      return `Aufgaben für ${person ?? "diese Person"}${week}`;
    case "unassigned":
      return `Aufgaben ohne Person in diesem Workspace${week}`;
    case "client":
      return `Aufgaben für ${client ?? "diesen Kunden"}${week}`;
    case "retainer":
      return `Tasks for ${retainer ? `${retainer.clientName}, ${retainer.projectName}` : "diesen Retainer"} in ${monthName(fc.month)}`;
    case "project":
      return `Tasks for ${project ? `${project.clientName}, ${project.projectName}` : "dieses Projekt"} in den nächsten ${fc.weekStarts.length} Wochen`;
  }
}

function TaskList({ base, fc, list }: { slug: string; base: string; fc: Forecast; list: ForecastListQuery }) {
  const rows = forecastTaskList(fc, list);
  const total = rows.reduce((s, r) => s + r.minutes, 0);
  const placedLabel = list.kind === "no-due" ? "Stunden" : list.kind === "retainer" ? "Im Monat" : "week" in list && list.week ? "In der Woche" : `In ${fc.weekStarts.length} Wochen`;
  return (
    <section className={styles.section} aria-labelledby="task-list">
      <div className={f.listHead}>
        <Link href={base} className={f.back}>
          <IconBack size={14} />
          Prognose
        </Link>
        <h2 id="task-list" className={styles.sectionTitle}>
          {listTitle(list, fc)}
        </h2>
        <p className={styles.sectionNote}>
          {plural(rows.length, "Aufgabe", "Aufgaben")}
          {list.kind === "no-due" ? "" : `, ${h(total)} Stunden`}
        </p>
      </div>
      {rows.length === 0 ? (
        <EmptyState title="Keine Aufgaben" description="Keine offene Aufgabe in den verknüpften Asana-Projekten passt gerade zu dieser Zahl." />
      ) : (
        <div className={styles.card}>
          <table className={`${styles.table} ${f.taskTable}`}>
            <caption className="visually-hidden">{listTitle(list, fc)}</caption>
            <thead>
              <tr>
                <th className={f.colTask}>Asana-Aufgabe</th>
                <th className={f.colProject}>Kunde und Projekt</th>
                <th className={f.colPerson}>Zugewiesen</th>
                <th className={f.colDue}>Fällig</th>
                <th className={`${styles.num} ${f.colHours}`}>Aufgabenstunden</th>
                <th className={f.colBasis}>Grundlage</th>
                <th className={`${styles.num} ${f.colHours}`}>{placedLabel}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ task, minutes }) => (
                <TaskRow key={task.gid} task={task} minutes={minutes} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function TaskRow({ task, minutes }: { task: PlacedTask; minutes: number }) {
  const url = task.permalinkUrl && task.permalinkUrl.startsWith("https://app.asana.com/") ? task.permalinkUrl : `https://app.asana.com/0/0/${task.gid}`;
  const history = task.basis === "history_section" || task.basis === "history_project";
  return (
    <tr>
      <td className={f.name}>
        <span className={f.taskCell}>
          <AsanaMark size={14} />
          <span className={f.taskName}>{task.name}</span>
          <Tooltip label="In Asana öffnen">
            <a className={f.external} href={url} target="_blank" rel="noopener noreferrer" aria-label={`In Asana öffnen: ${task.name}`}>
              <IconOpenExternal size={14} />
            </a>
          </Tooltip>
        </span>
        {task.sectionName ? <span className={f.secondary}>{task.sectionName}</span> : null}
      </td>
      <td className={f.name}>
        {task.clientName}, <span className={styles.faint}>{task.projectName}</span>
      </td>
      <td className={f.name}>{task.assigneeName ?? task.assigneeEmail ?? null}</td>
      <td>{task.dueOn ? dayName(task.dueOn) : null}</td>
      <td className={styles.num}>{task.basis === "none" ? null : h(task.minutes)}</td>
      <td className={history ? styles.faint : undefined}>{BASIS[task.basis]}</td>
      <td className={styles.num}>{minutes > 0 && task.basis !== "none" ? h(minutes) : null}</td>
    </tr>
  );
}
