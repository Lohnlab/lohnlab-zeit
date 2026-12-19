"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { formatHours } from "@/domain/money";
import { linkAsanaProjects, listAsanaProjects, unlinkAsanaProject, type AsanaLink } from "@/server/asana/actions";
import type { AsanaTaskHours } from "@/server/asana/hours";
import { AsanaMark } from "@/ui/AsanaMark";
import { Button } from "@/ui/Button";
import { Combobox } from "@/ui/Combobox";
import { Dialog } from "@/ui/Dialog";
import { Field } from "@/ui/Field";
import { IconButton } from "@/ui/IconButton";
import { IconLink, IconOpenExternal, IconUnlink } from "@/ui/icons";
import { Tooltip } from "@/ui/Tooltip";
import { FormError, useRun } from "../../_manage/shared";
import styles from "./asana.module.css";

export type ProjectAsanaData = {
  links: AsanaLink[];
  /** Owner or admin: may link and unlink. */
  canEdit: boolean;
  /** The workspace has an Asana connection (known to owners and admins; otherwise true when links exist). */
  connected: boolean;
  /** Hours by Asana task for the month, sorted most over estimate first. */
  hours: AsanaTaskHours[];
  /** True when the workspace has an estimate field. */
  hasEstimates: boolean;
};

const boardUrl = (gid: string) => `https://app.asana.com/0/${gid}/list`;
const taskUrl = (gid: string) => `https://app.asana.com/0/0/${gid}`;

/** The Asana row in the project's details: linked Asana projects, and link and unlink for owners and admins. */
export function AsanaLinksRow({ slug, projectId, data }: { slug: string; projectId: string; data: ProjectAsanaData }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { run, pending } = useRun();
  if (!data.canEdit && data.links.length === 0) {
    return (
      <div className={styles.row}>
        <dt>Asana</dt>
        <dd className={styles.rowBody}>
          <span className={styles.quiet}>Ein Inhaber oder Administrator kann ein Asana-Projekt verknüpfen.</span>
        </dd>
      </div>
    );
  }
  return (
    <div className={styles.row}>
      <dt>Asana</dt>
      <dd className={styles.rowBody}>
        {data.links.length === 0 ? (
          <span className={styles.quiet}>{data.connected ? "Kein Asana-Projekt verknüpft." : "Asana ist nicht verbunden."}</span>
        ) : (
          <ul className={styles.boards}>
            {data.links.map((l) => (
              <li key={l.asanaProjectGid} className={styles.board}>
                <AsanaMark size={14} />
                <a href={boardUrl(l.asanaProjectGid)} target="_blank" rel="noopener noreferrer" className={styles.boardLink}>
                  {l.name}
                </a>
                {data.canEdit ? (
                  <IconButton
                    size="sm"
                    label={`${l.name} lösen`}
                    icon={<IconUnlink />}
                    disabled={pending}
                    onClick={() =>
                      run(() => unlinkAsanaProject(slug, projectId, l.asanaProjectGid), {
                        success: "Verknüpfung entfernt.",
                        onOk: () => router.refresh(),
                      })
                    }
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {data.canEdit ? (
          data.connected ? (
            <IconButton size="sm" label="Asana-Projekt verknüpfen" icon={<IconLink />} onClick={() => setOpen(true)} />
          ) : (
            <Link href={`/w/${slug}/settings/integrations`} className={styles.boardLink}>
              Asana verbinden
            </Link>
          )
        ) : null}
      </dd>
      {open ? <LinkDialog slug={slug} projectId={projectId} linked={data.links.map((l) => l.asanaProjectGid)} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}

/** Picks one Asana project to link. Used on the project page. */
function LinkDialog({ slug, projectId, linked, onClose }: { slug: string; projectId: string; linked: string[]; onClose: () => void }) {
  const router = useRouter();
  const { run, pending } = useRun();
  const [projects, setProjects] = useState<{ gid: string; name: string }[] | null>(null);
  const [value, setValue] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    listAsanaProjects(slug).then(
      (r) => {
        if (!live) return;
        if (r.ok) setProjects(r.projects);
        else setError(r.error);
      },
      () => live && setError("Der Server war nicht erreichbar. Bitte erneut versuchen."),
    );
    return () => {
      live = false;
    };
  }, [slug]);
  const options = useMemo(
    () => (projects ?? []).filter((p) => !linked.includes(p.gid)).map((p) => ({ value: p.gid, label: p.name, leading: <AsanaMark size={14} /> })),
    [projects, linked],
  );
  return (
    <Dialog open onClose={onClose} title="Asana-Projekt verknüpfen" width="sm">
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          if (!value) return setError("Wähle ein Asana-Projekt.");
          run(() => linkAsanaProjects(slug, projectId, [value]), {
            success: "Asana-Projekt verknüpft.",
            onOk: () => (onClose(), router.refresh()),
            onError: setError,
          });
        }}
      >
        <Field label="Asana-Projekt">
          <Combobox
            options={options}
            value={value}
            onChange={setValue}
            placeholder={projects ? "Asana-Projekte suchen" : "Asana-Projekte werden geladen"}
            disabled={!projects}
            emptyText="Kein Asana-Projekt passt."
          />
        </Field>
        <FormError error={error} />
        <div className={styles.footer}>
          <Button variant="secondary" onClick={onClose}>
            Abbrechen
          </Button>
          <Button type="submit" variant="primary" loading={pending} disabled={!value}>
            Verknüpfen
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/**
 * Hours by Asana task for the month: each task's hours this month, and when it has an estimate,
 * a bar of all hours logged to it against the estimate (the part past the estimate in coral).
 */
export function AsanaTaskHoursSection({
  monthLabel,
  rows,
  hasEstimates,
  seesAll,
  entriesHref,
}: {
  monthLabel: string;
  rows: AsanaTaskHours[];
  hasEstimates: boolean;
  seesAll: boolean;
  entriesHref: (gid: string) => string;
}) {
  if (rows.length === 0) return null;
  const scale = Math.max(1, ...rows.map((r) => Math.max(r.totalMinutes, r.estimateMinutes ?? 0)));
  const total = rows.reduce((s, r) => s + r.monthMinutes, 0);
  const over = rows.filter((r) => r.estimateMinutes !== null && r.totalMinutes > r.estimateMinutes).length;
  return (
    <section className={styles.hours} aria-labelledby="hours-by-asana-task">
      <div className={styles.hoursHead}>
        <h2 className={styles.hoursTitle} id="hours-by-asana-task">
          <AsanaMark size={14} />
          {seesAll ? "Stunden nach Asana-Aufgabe" : "Deine Stunden nach Asana-Aufgabe"}, {monthLabel}
        </h2>
        <span className={styles.hoursTotal}>{formatHours(total)} h</span>
        {over > 0 ? <span className={styles.overCount}>{over === 1 ? "1 Aufgabe über der Schätzung" : `${over} Aufgaben über der Schätzung`}</span> : null}
      </div>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Aufgabe</th>
            <th className={styles.num}>Dieser Monat</th>
            {hasEstimates ? (
              <>
                <th className={styles.num}>Erfasst</th>
                <th className={styles.num}>Schätzung</th>
                <th className={styles.barCol}>
                  <span className="visually-hidden">Erfasst gegen Schätzung</span>
                </th>
              </>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const est = r.estimateMinutes;
            const isOver = est !== null && r.totalMinutes > est;
            return (
              <tr key={r.gid}>
                <td className={styles.taskCell}>
                  <span className={styles.taskName} title={r.name}>
                    {r.name}
                  </span>
                  <Tooltip label="In Asana öffnen">
                    <a href={taskUrl(r.gid)} target="_blank" rel="noopener noreferrer" className={styles.external} aria-label={`${r.name} in Asana öffnen`}>
                      <IconOpenExternal />
                    </a>
                  </Tooltip>
                </td>
                <td className={styles.num}>
                  <Link href={entriesHref(r.gid)} className={styles.figureLink}>
                    {formatHours(r.monthMinutes)}
                  </Link>
                </td>
                {hasEstimates ? (
                  <>
                    <td className={styles.num}>{est === null ? "" : formatHours(r.totalMinutes)}</td>
                    <td className={styles.num}>{est === null ? "" : formatHours(est)}</td>
                    <td className={styles.barCol}>{est === null ? null : <EstimateBar logged={r.totalMinutes} estimate={est} scale={scale} over={isOver} />}</td>
                  </>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/** A 120 by 12 bar: logged hours in ink up to the estimate, coral past it, a tick at the estimate, and a direct label. */
function EstimateBar({ logged, estimate, scale, over }: { logged: number; estimate: number; scale: number; over: boolean }) {
  const W = 120;
  const x = (m: number) => Math.round((m / scale) * W * 10) / 10;
  const within = Math.min(logged, estimate);
  const diff = logged - estimate;
  const label = over ? `${formatHours(diff)} darüber` : `${formatHours(-diff)} übrig`;
  return (
    <span className={styles.barWrap}>
        <svg width={W} height={12} viewBox={`0 0 ${W} 12`} role="img" aria-label={`${formatHours(logged)} von ${formatHours(estimate)} Stunden, ${label}`}>
        <rect x={0} y={3} width={W} height={6} rx={3} className={styles.track} />
        {within > 0 ? <rect x={0} y={3} width={Math.max(2, x(within))} height={6} rx={3} className={styles.logged} /> : null}
        {over ? <rect x={x(estimate) + 2} y={3} width={Math.max(2, x(logged) - x(estimate) - 2)} height={6} rx={3} className={styles.over} /> : null}
        <rect x={Math.min(W - 1.5, x(estimate))} y={0} width={1.5} height={12} className={styles.tick} />
      </svg>
      <span className={over ? styles.overLabel : styles.leftLabel}>{label}</span>
    </span>
  );
}
