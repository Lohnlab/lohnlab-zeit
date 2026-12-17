"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { createApiToken, revokeApiToken, type ApiTokenRow } from "@/server/usage/actions";
import { Button, buttonClass } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { Field } from "@/ui/Field";
import { IconButton } from "@/ui/IconButton";
import { IconBack, IconCopy, IconDelete, IconDocs } from "@/ui/icons";
import { Select } from "@/ui/Select";
import { useToast } from "@/ui/Toast";
import { Check, FormError, useRun } from "../../_manage/shared";
import manage from "../../_manage/manage.module.css";
import styles from "../../_usage/usage.module.css";
import { accessFor, accessLabel, ASSISTANTS, connectionName, isConnection, scopesFor, setupFor, signInSteps, type AccessId, type AssistantId, type Role } from "./connect";

const noSubscription = () => () => {};

function Section({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className={manage.section}>
      <div className={manage.sectionHead}>
        <h2 className={manage.sectionTitle}>{title}</h2>
        {note ? <p className={manage.note}>{note}</p> : null}
      </div>
      <div className={manage.sectionBody}>{children}</div>
    </section>
  );
}

function when(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("de-DE", { month: "short", day: "numeric", year: "numeric" });
}

export function ConnectScreen({ slug, tokens, role: roleName }: { slug: string; tokens: ApiTokenRow[]; role: string }) {
  const router = useRouter();
  const toast = useToast();
  const { run, pending } = useRun();
  const role = roleName as Role;
  const levels = accessFor(role);
  const [assistant, setAssistant] = useState<AssistantId>("claude");
  const [access, setAccess] = useState<AccessId>("time");
  const [rates, setRates] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ assistant: AssistantId; token: string } | null>(null);
  const [revoking, setRevoking] = useState<ApiTokenRow | null>(null);
  // Read after the first render: the server does not know the address the browser used.
  const origin = useSyncExternalStore(noSubscription, () => window.location.origin, () => "");
  const url = `${origin}/api/mcp`;
  const connections = tokens.filter((t) => isConnection(t.name) && !t.revokedAt);
  const assistantName = (id: AssistantId) => ASSISTANTS.find((a) => a.id === id)?.name ?? "";

  function create() {
    run(() => createApiToken(slug, connectionName(assistant), scopesFor(access, role, rates)), {
      onError: setError,
      onOk: (r) => {
        setError(null);
        setCreated({ assistant, token: r.token });
        router.refresh();
      },
    });
  }

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.show({ message: `${what} kopiert.` });
    } catch {
      toast.show({ message: "Kopieren wurde abgelehnt. Markiere den Text und kopiere ihn manuell.", tone: "error" });
    }
  }

  const setup = created ? setupFor(created.assistant, url, created.token) : null;
  const steps = signInSteps(assistant);

  return (
    <div className={manage.page}>
      <Link href={`/w/${slug}/settings`} className={manage.back}>
        <IconBack />
        Einstellungen
      </Link>
      <div className={manage.head}>
        <div className={manage.titleBlock}>
          <h1 className={manage.title}>KI-Assistent verbinden</h1>
          <p className={manage.subtitle}>Frag Claude, Cursor oder einen anderen Assistenten nach deinen Stunden, oder lass ihn Zeit erfassen. Eine Verbindung handelt in deinem Namen: sie liest und ändert nur das, was du in der App darfst.</p>
        </div>
        <div className={manage.actions}>
          <a href="/docs/connect-an-ai-assistant" target="_blank" rel="noopener" className={buttonClass("secondary")}>
            <IconDocs />
            Anleitung
          </a>
        </div>
      </div>
      <div className={manage.sections}>
        <Section title="Neue Verbindung">
          <div className={styles.form}>
            <Field label="Assistent">
              <Select aria-label="Assistent" value={assistant} options={ASSISTANTS.map((a) => ({ value: a.id, label: a.name }))} onChange={(e) => setAssistant(e.target.value as AssistantId)} />
            </Field>
            {steps ? (
              <>
                <ol className={styles.steps}>
                  {steps.you.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ol>
                <div className={styles.secret}>
                  <div className={styles.secretValue}>{url}</div>
                  <IconButton label="Serveradresse kopieren" icon={<IconCopy />} onClick={() => copy(url, "Adresse")} />
                </div>
                <h3 className={styles.stepsTitle}>Für eine ganze Team- oder Enterprise-Organisation</h3>
                <ol className={styles.steps}>
                  {steps.organization.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ol>
              </>
            ) : (
              <>
                <Field label="Zugriff" hint="Keine Verbindung liest Kosten, Marge oder Kostensätze.">
                  <Select aria-label="Zugriff" value={access} options={levels.map((a) => ({ value: a.id, label: a.label }))} onChange={(e) => setAccess(e.target.value as AccessId)} />
                </Field>
                <Check label="Abrechnungssätze und Gebühren einbeziehen" hint="Fügt Abrechnungssätze und Beträge hinzu, soweit deine Rolle sie in der App sieht." checked={rates} onChange={setRates} />
                <div>
                  <Button variant="primary" onClick={create} loading={pending}>
                    Verbindung erstellen
                  </Button>
                </div>
              </>
            )}
          </div>
          <FormError error={error} />
        </Section>
        <Section title="Verbindungen">
          {connections.length === 0 ? (
            <p className={manage.note}>Noch keine Verbindungen.</p>
          ) : (
            <div className={styles.tableScroll}>
              <table className={styles.plainTable}>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Zugriff</th>
                    <th>Erstellt von</th>
                    <th>Erstellt</th>
                    <th>Zuletzt genutzt</th>
                    <th aria-label="Aktionen" />
                  </tr>
                </thead>
                <tbody>
                  {connections.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <div className={styles.cellText}>{t.name}</div>
                        <div className={`${styles.small} ${styles.secondary}`}>Token endet auf {t.hint}</div>
                      </td>
                      <td>{accessLabel(t.scopes)}</td>
                      <td>{t.createdByName ?? ""}</td>
                      <td className={styles.figure}>{when(t.createdAt)}</td>
                      <td className={styles.figure}>{when(t.lastUsedAt)}</td>
                      <td style={{ width: 40 }}>
                        <IconButton label={`${t.name} trennen`} icon={<IconDelete />} size="sm" onClick={() => setRevoking(t)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
        <Section title="Serveradresse" note="Die Adresse des MCP-Servers. Eine Verbindung mit Token sendet ihn im Authorization-Header.">
          <div className={styles.secret}>
            <div className={styles.secretValue}>{url}</div>
            <IconButton label="Serveradresse kopieren" icon={<IconCopy />} onClick={() => copy(url, "Adresse")} />
          </div>
        </Section>
      </div>

      {created && setup ? (
        <Dialog
          open
          onClose={() => setCreated(null)}
          title={`${created.assistant === "other" ? "Deinen Assistenten" : assistantName(created.assistant)} verbinden`}
          description="Kopiere es jetzt. Das Token darin wird nicht erneut angezeigt."
          width="lg"
          footer={
            <Button variant="primary" onClick={() => setCreated(null)}>
              Fertig
            </Button>
          }
        >
          <div className={styles.form}>
            <p className={manage.note}>{setup.step}</p>
            <div className={styles.secret}>
              <pre className={styles.code}>{setup.text}</pre>
              <IconButton label={setup.copyLabel} icon={<IconCopy />} onClick={() => copy(setup.text, created.assistant === "claude-code" ? "Befehl" : "Einstellungen")} />
            </div>
          </div>
        </Dialog>
      ) : null}

      {revoking ? (
        <Dialog
          open
          onClose={() => setRevoking(null)}
          title={`${revoking.name} trennen?`}
          description="Der Assistent wird ab jetzt abgelehnt. Um ihn erneut zu verbinden, erstell eine neue Verbindung."
          width="sm"
          footer={
            <>
              <Button variant="quiet" onClick={() => setRevoking(null)}>
                Abbrechen
              </Button>
              <Button
                variant="danger"
                loading={pending}
                onClick={() =>
                  run(() => revokeApiToken(slug, revoking.id), {
                    success: `${revoking.name} getrennt.`,
                    onOk: () => {
                      setRevoking(null);
                      router.refresh();
                    },
                  })
                }
              >
                Trennen
              </Button>
            </>
          }
        />
      ) : null}
    </div>
  );
}
