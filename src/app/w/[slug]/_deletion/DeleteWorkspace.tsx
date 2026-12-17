"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { cancelWorkspaceDeletion, deleteWorkspaceNow, requestWorkspaceDeletion, workspaceDeletionSummary } from "@/server/deletion/actions";
import type { WorkspaceDeletionSummary } from "@/server/deletion/types";
import { GRACE_DAYS } from "@/server/deletion/types";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { Field, Input } from "@/ui/Field";
import { FormError, useRun } from "../_manage/shared";
import { Reauth } from "./Reauth";
import { hoursText, longDate } from "./format";
import styles from "./deletion.module.css";

export type PendingDeletion = { dueAt: string; requestedBy: string };

type Props = { slug: string; workspaceName: string; pending: PendingDeletion | null };

const OPEN_PARAM = "confirm";

/** The body of Settings' "Delete workspace" section, for owners. */
export function DeleteWorkspace({ slug, workspaceName, pending }: Props) {
  const { run, pending: busy } = useRun();
  const [open, setOpen] = useState<"schedule" | "now" | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Back from signing in again: reopen the dialog the person was in.
  useEffect(() => {
    const url = new URL(window.location.href);
    const which = url.searchParams.get(OPEN_PARAM);
    if (which === "delete-workspace" || which === "delete-workspace-now") {
      url.searchParams.delete(OPEN_PARAM);
      window.history.replaceState(null, "", url);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- opened once from the URL after a redirect
      setOpen(which === "delete-workspace" ? "schedule" : "now");
    }
  }, []);

  if (pending) {
    return (
      <div className={styles.block}>
        <p className={styles.textStrong}>
          Endgültige Löschung geplant für {longDate(pending.dueAt)}, durch {pending.requestedBy}.
        </p>
        <p className={styles.text}>
          Der Workspace ist bis dahin für alle schreibgeschützt. Löschung abbrechen, um wieder schreiben zu können, oder jetzt löschen.
        </p>
        <FormError error={error} />
        <div className={styles.actionsRow}>
          <Button
            variant="primary"
            loading={busy}
            onClick={() => {
              setError(null);
              run(() => cancelWorkspaceDeletion(slug), { success: "Löschung abgebrochen. Der Workspace ist wieder beschreibbar.", onError: setError });
            }}
          >
            Löschung abbrechen
          </Button>
          <Button variant="dangerQuiet" disabled={busy} onClick={() => setOpen("now")}>
            Jetzt löschen
          </Button>
        </div>
        {open === "now" ? <ConfirmDialog slug={slug} workspaceName={workspaceName} mode="now" onClose={() => setOpen(null)} /> : null}
      </div>
    );
  }

  return (
    <div className={styles.block}>
      <p className={styles.text}>
        Löscht für alle die Kunden, Projekte, Aufgaben, Personen, Zeiteinträge, Sätze, Verträge und Dateien dieses Workspace. Der Workspace
        wird sofort schreibgeschützt und nach {GRACE_DAYS} Tagen gelöscht; jeder Inhaber kann vorher abbrechen.
      </p>
      <div>
        <Button variant="danger" onClick={() => setOpen("schedule")}>
          Workspace löschen
        </Button>
      </div>
      {open === "schedule" ? <ConfirmDialog slug={slug} workspaceName={workspaceName} mode="schedule" onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

/** The ledger of what deleting the workspace removes, from the database's counts. */
export function WorkspaceLedger({ s }: { s: WorkspaceDeletionSummary }) {
  const rows: [string, string][] = [
    [
      "Personen",
      s.people_all > s.people
        ? `${s.people.toLocaleString("de-DE")} aktiv, ${(s.people_all - s.people).toLocaleString("de-DE")} archiviert oder entfernt`
        : s.people.toLocaleString("de-DE"),
    ],
    ["Kunden", s.clients.toLocaleString("de-DE")],
    ["Projekte", s.projects.toLocaleString("de-DE")],
    ["Zeiteinträge", s.entries.toLocaleString("de-DE")],
    ["Erfasste Stunden", hoursText(s.minutes)],
    ["Eintragsdaten", s.first_entry && s.last_entry ? `${longDate(s.first_entry)} bis ${longDate(s.last_entry)}` : "Keine Einträge"],
    ["Logo-Dateien", s.logos.toLocaleString("de-DE")],
  ];
  return (
    <dl className={styles.ledger} aria-label="Was gelöscht wird">
      {rows.map(([k, v]) => (
        <div key={k} className={styles.ledgerRow}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function ConfirmDialog({ slug, workspaceName, mode, onClose }: { slug: string; workspaceName: string; mode: "schedule" | "now"; onClose: () => void }) {
  const router = useRouter();
  const { run, pending } = useRun();
  const [summary, setSummary] = useState<WorkspaceDeletionSummary | null>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [reauth, setReauth] = useState(false);

  useEffect(() => {
    let live = true;
    workspaceDeletionSummary(slug).then((r) => {
      if (!live) return;
      if (r.ok) {
        setSummary(r.summary);
        setReauth(!r.summary.recent_sign_in);
      } else setError(r.error);
    });
    return () => {
      live = false;
    };
  }, [slug]);

  const onError = (e: string) => {
    setError(e);
    if (/^Sign in again|^Bitte erneut anmelden/.test(e)) setReauth(true);
  };
  const squish = (v: string) => v.trim().replace(/\s+/g, " ");
  const matches = squish(typed) === squish(workspaceName);
  const next = `/w/${slug}/settings?${OPEN_PARAM}=${mode === "schedule" ? "delete-workspace" : "delete-workspace-now"}`;

  return (
    <Dialog
      open
      onClose={onClose}
      width="md"
      title={mode === "schedule" ? `${workspaceName} löschen` : `${workspaceName} jetzt löschen`}
      description={
        mode === "schedule"
          ? `Der Workspace wird für alle sofort schreibgeschützt. Nach ${GRACE_DAYS} Tagen werden er und alles unten dauerhaft gelöscht. Jeder Inhaber kann vorher abbrechen.`
          : "Alles unten wird dauerhaft gelöscht, sobald du bestätigst. Das lässt sich nicht rückgängig machen oder abbrechen."
      }
      footer={
        <>
          <Button variant="quiet" onClick={onClose}>
            Workspace behalten
          </Button>
          <Button
            variant="danger"
            loading={pending}
            disabled={!matches || reauth || !summary}
            onClick={() => {
              setError(null);
              if (mode === "schedule") {
                run(() => requestWorkspaceDeletion(slug, typed), {
                  onOk: (r) => {
                    if ("dueAt" in r) onClose();
                  },
                  success: "Löschung geplant. Der Workspace ist schreibgeschützt.",
                  onError,
                });
              } else {
                run(() => deleteWorkspaceNow(slug, typed), {
                  onOk: () => router.push("/sign-in"),
                  onError,
                });
              }
            }}
          >
            {mode === "schedule" ? "Löschung planen" : "Dauerhaft löschen"}
          </Button>
        </>
      }
    >
      <div className={styles.block}>
        {summary ? <WorkspaceLedger s={summary} /> : <p className={styles.text}>Inhalt des Workspace wird gezählt…</p>}
        <p className={styles.text}>
          Nach der Löschung bleibt: eine Zeile im Löschprotokoll dieser Installation mit diesen Zählungen und einem Einweg-Hash der
          Webadresse des Workspace. Keine Namen, E-Mail-Adressen oder Einträge.
        </p>
        {mode === "schedule" ? (
          <p className={styles.text}>
            Zuerst alles exportieren:{" "}
            <a className={styles.link} href={`/api/w/${slug}/export`} download>
              Alle Daten herunterladen
            </a>{" "}
            (ZIP mit CSV-Dateien).
          </p>
        ) : null}
        {reauth ? <Reauth next={next} /> : null}
        <Field label={`Zur Bestätigung „${workspaceName}“ eingeben`}>
          <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} data-autofocus disabled={reauth} />
        </Field>
        <FormError error={error} />
      </div>
    </Dialog>
  );
}
