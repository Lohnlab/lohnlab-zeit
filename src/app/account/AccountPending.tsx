"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { cancelAccountDeletion, deleteAccountNow } from "@/server/deletion/actions";
import type { AccountWorkspace } from "@/server/deletion/types";
import { Button } from "@/ui/Button";
import { Field, Input } from "@/ui/Field";
import { ToastProvider } from "@/ui/Toast";
import { FormError, useRun } from "../w/[slug]/_manage/shared";
import { Reauth } from "../w/[slug]/_deletion/Reauth";
import { longDate } from "../w/[slug]/_deletion/format";
import entry from "../sign-in/entry.module.css";
import styles from "../w/[slug]/_deletion/deletion.module.css";

const PHRASE = "delete my account";

type Props = { email: string; dueAt: string; workspaces: AccountWorkspace[] };

export function AccountPending(props: Props) {
  return (
    <ToastProvider>
      <Pending {...props} />
    </ToastProvider>
  );
}

function Pending({ email, dueAt, workspaces }: Props) {
  const router = useRouter();
  const { run, pending } = useRun();
  const [now, setNow] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [reauth, setReauth] = useState(false);
  const deleted = workspaces.filter((w) => w.action === "delete_workspace");
  const removed = workspaces.filter((w) => w.action !== "delete_workspace");

  return (
    <>
      <div className={entry.intro}>
        <h1 className={entry.title}>Dein Konto wird gelöscht</h1>
        <p className={entry.lede}>
          Das Konto {email} und die Anmeldung werden am {longDate(dueAt)} gelöscht. Brich die Löschung ab, wenn du es weiter nutzen willst.
        </p>
      </div>
      <div className={entry.card}>
        <div className={styles.block}>
          {deleted.length ? (
            <p className={styles.text}>
              Wird mit dem Konto gelöscht, weil du dort die einzige Person bist: {deleted.map((w) => w.name).join(", ")}.
            </p>
          ) : null}
          {removed.length ? (
            <p className={styles.text}>
              Du wirst aus {removed.map((w) => w.name).join(", ")} entfernt. Deine Einträge bleiben dort unter &quot;Entfernte Person&quot;.
            </p>
          ) : null}
          <FormError error={error} />
          {!now ? (
            <div className={styles.actionsRow}>
              <Button
                variant="primary"
                loading={pending}
                onClick={() => {
                  setError(null);
                  run(() => cancelAccountDeletion(), { onOk: () => router.push("/sign-in"), onError: setError });
                }}
              >
                Löschung abbrechen
              </Button>
              <Button variant="dangerQuiet" disabled={pending} onClick={() => setNow(true)}>
                Jetzt löschen
              </Button>
            </div>
          ) : (
            <form
              className={styles.block}
              onSubmit={(e) => {
                e.preventDefault();
                setError(null);
                run(() => deleteAccountNow(typed), {
                  onOk: () => router.push("/sign-in?account=deleted"),
                  onError: (m) => {
                    setError(m);
                    if (/^Sign in again/.test(m)) setReauth(true);
                  },
                });
              }}
            >
              <p className={styles.textStrong}>Wird jetzt gelöscht, ohne auf den {longDate(dueAt)} zu warten. Das lässt sich nicht rückgängig machen.</p>
              {reauth ? <Reauth next="/account" /> : null}
              <Field label={`Tippe ${PHRASE} zur Bestätigung`}>
                <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} autoFocus />
              </Field>
              <div className={styles.actionsRow}>
                <Button variant="quiet" onClick={() => setNow(false)}>
                  Zurück
                </Button>
                <Button type="submit" variant="danger" loading={pending} disabled={typed.trim().toLowerCase().replace(/\s+/g, " ") !== PHRASE}>
                  Konto jetzt löschen
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
      <div className={entry.footer}>
        <span>Angemeldet als {email}</span>
        <form action="/auth/sign-out" method="post">
          <Button type="submit" variant="quiet" size="sm">
            Abmelden
          </Button>
        </form>
      </div>
    </>
  );
}
