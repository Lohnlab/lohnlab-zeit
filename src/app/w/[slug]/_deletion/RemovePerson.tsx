"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useState } from "react";
import { memberRemovalSummary, removeMember } from "@/server/deletion/actions";
import type { RemovalSummary } from "@/server/deletion/types";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { Field, Input } from "@/ui/Field";
import { FormError, useRun } from "../_manage/shared";
import { count, hoursText, monthText } from "./format";
import styles from "./deletion.module.css";

type Props = {
  slug: string;
  workspaceName: string;
  memberId: string;
  /** The caller's role: only an owner may delete a person's time. */
  callerRole: "owner" | "admin" | "manager" | "member";
  onClose: () => void;
};

/**
 * "Remove person" from Team, and "Leave workspace" from the account menu (memberId is the caller's
 * own). Two choices: keep their time (anonymized) or, for an owner, delete it too.
 */
export function RemovePersonDialog({ slug, workspaceName, memberId, callerRole, onClose }: Props) {
  const router = useRouter();
  const { run, pending } = useRun();
  const [s, setS] = useState<RemovalSummary | null>(null);
  const [mode, setMode] = useState<"keep" | "delete">("keep");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    memberRemovalSummary(slug, memberId).then((r) => {
      if (!live) return;
      if (r.ok) setS(r.summary);
      else setError(r.error);
    });
    return () => {
      live = false;
    };
  }, [slug, memberId]);

  const self = s?.self ?? false;
  const title = !s ? "Person entfernen" : self ? `${workspaceName} verlassen` : `${s.name} entfernen`;
  const canDelete = callerRole === "owner";
  const closed = s?.closed_months ?? [];
  const blocked = Boolean(s && (s.last_owner || s.pending));
  const squish = (v: string) => v.trim().replace(/\s+/g, " ");
  const ready = Boolean(s) && !blocked && (mode === "keep" || (closed.length === 0 && squish(typed) === squish(s?.name ?? "")));
  const they = self ? "deine" : "deren";
  const entries = s ? `${count(s.entries, "Eintrag", "Einträge")} (${hoursText(s.minutes)})` : "";

  return (
    <Dialog
      open
      onClose={onClose}
      width="md"
      title={title}
      description={
        blocked
          ? undefined
          : self
            ? `Du verlierst den Zugang zu ${workspaceName}. Für die Rückkehr lädt dich ein Inhaber oder Administrator erneut ein.`
            : "Die Person verliert sofort den Zugang zum Workspace. Das lässt sich nicht rückgängig machen."
      }
      footer={
        <>
          <Button variant="quiet" onClick={onClose}>
            {blocked ? "Schließen" : "Abbrechen"}
          </Button>
          {blocked ? null : (
            <Button
              variant="danger"
              loading={pending}
              disabled={!ready}
              onClick={() => {
                setError(null);
                run(() => removeMember(slug, memberId, mode, mode === "delete" ? typed : undefined), {
                  success: self ? undefined : mode === "keep" ? "Person entfernt. Einträge bleiben." : "Person und Einträge gelöscht.",
                  onOk: (r) => {
                    if ("self" in r && r.self) router.push("/sign-in");
                    else onClose();
                  },
                  onError: setError,
                });
              }}
            >
              {self ? (mode === "keep" ? "Workspace verlassen" : "Verlassen und meine Zeiten löschen") : mode === "keep" ? "Person entfernen" : "Entfernen und Zeiten löschen"}
            </Button>
          )}
        </>
      }
    >
      <div className={styles.block}>
        {!s ? (
          error ? null : <p className={styles.text}>Einträge werden gezählt…</p>
        ) : s.pending ? (
          <p className={styles.textStrong}>Dieser Workspace ist zur Löschung vorgesehen und schreibgeschützt. Niemand kann entfernt werden, bis ein Inhaber die Löschung abbricht.</p>
        ) : s.last_owner ? (
          <div className={styles.block}>
            <p className={styles.textStrong}>Zuerst jemand anderen zum Inhaber machen.</p>
            <p className={styles.text}>
              {self ? "Du bist" : `${s.name} ist`} der einzige Inhaber dieses Workspace, der sich anmelden kann. Ein Workspace behält mindestens einen.
              {callerRole === "owner" ? " Um den ganzen Workspace zu löschen, nutze die Einstellungen." : ""}
            </p>
            <div className={styles.inlineLinks}>
              <Link className={styles.link} href={`/w/${slug}/team`} onClick={onClose}>
                Team
              </Link>
              {callerRole === "owner" ? (
                <Link className={styles.link} href={`/w/${slug}/settings`} onClick={onClose}>
                  Einstellungen
                </Link>
              ) : null}
            </div>
          </div>
        ) : (
          <>
            <fieldset className={styles.choices}>
              <legend className={styles.heading} style={{ marginBottom: "var(--space-3)" }}>
                {self ? "Deine Zeiteinträge" : `Zeiteinträge von ${s.name}`}: {entries}
              </legend>
              <label className={styles.choice}>
                <input type="radio" name="mode" checked={mode === "keep"} onChange={() => setMode("keep")} />
                <span className={styles.choiceTitle}>{self ? "Verlassen und Zeiten behalten" : "Entfernen und Zeiten behalten"}</span>
                <span className={styles.choiceText}>
                  Die Einträge bleiben unter „Entfernte Person“, damit Kundenstunden und Berichte stimmen. {self ? "Dein" : "Der"} Name, die E-Mail-Adresse,
                  das Foto, Sätze, Einstellungen, Timer und Kalenderverbindung werden gelöscht.
                </span>
              </label>
              {canDelete ? (
                <label className={styles.choice}>
                  <input type="radio" name="mode" checked={mode === "delete"} disabled={closed.length > 0} onChange={() => setMode("delete")} />
                  <span className={styles.choiceTitle}>{self ? "Verlassen und meine Zeiten löschen" : "Entfernen und Zeiten löschen"}</span>
                  <span className={styles.choiceText}>
                    {closed.length > 0
                      ? `Nicht möglich: ${count(closed.length, "geschlossener Monat hält", "geschlossene Monate halten")} ${they} Einträge (${closed.map(monthText).join(", ")}). Zuerst in den Einstellungen ${closed.length === 1 ? "ihn" : "sie"} wieder öffnen.`
                      : `Löscht auch die ${entries} sowie abrechenbare und Kostenbeträge. Kunden- und Retainer-Berichte vergangener Monate ändern sich.`}
                  </span>
                </label>
              ) : null}
            </fieldset>
            {mode === "delete" ? (
              <Field label={`Zur Bestätigung „${s.name}“ eingeben`}>
                <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
              </Field>
            ) : null}
          </>
        )}
        <FormError error={error} />
      </div>
    </Dialog>
  );
}
