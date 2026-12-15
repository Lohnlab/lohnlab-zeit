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
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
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
      toast.show({ message: `${what} copied.` });
    } catch {
      toast.show({ message: "Copying was refused. Select the text and copy it.", tone: "error" });
    }
  }

  const setup = created ? setupFor(created.assistant, url, created.token) : null;
  const steps = signInSteps(assistant);

  return (
    <div className={manage.page}>
      <Link href={`/w/${slug}/settings`} className={manage.back}>
        <IconBack />
        Settings
      </Link>
      <div className={manage.head}>
        <div className={manage.titleBlock}>
          <h1 className={manage.title}>Connect an AI assistant</h1>
          <p className={manage.subtitle}>Ask Claude, Cursor or another assistant for your hours, or have it log time. A connection acts as you: it reads and changes only what you can in the app.</p>
        </div>
        <div className={manage.actions}>
          <a href="/docs/connect-an-ai-assistant" target="_blank" rel="noopener" className={buttonClass("secondary")}>
            <IconDocs />
            Guide
          </a>
        </div>
      </div>
      <div className={manage.sections}>
        <Section title="New connection">
          <div className={styles.form}>
            <Field label="Assistant">
              <Select aria-label="Assistant" value={assistant} options={ASSISTANTS.map((a) => ({ value: a.id, label: a.name }))} onChange={(e) => setAssistant(e.target.value as AssistantId)} />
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
                  <IconButton label="Copy the server address" icon={<IconCopy />} onClick={() => copy(url, "Address")} />
                </div>
                <h3 className={styles.stepsTitle}>For a whole Team or Enterprise organization</h3>
                <ol className={styles.steps}>
                  {steps.organization.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ol>
              </>
            ) : (
              <>
                <Field label="Access" hint="No connection reads cost, margin or cost rates.">
                  <Select aria-label="Access" value={access} options={levels.map((a) => ({ value: a.id, label: a.label }))} onChange={(e) => setAccess(e.target.value as AccessId)} />
                </Field>
                <Check label="Include billable rates and fees" hint="Adds billable rates and amounts where your role sees them in the app." checked={rates} onChange={setRates} />
                <div>
                  <Button variant="primary" onClick={create} loading={pending}>
                    Create connection
                  </Button>
                </div>
              </>
            )}
          </div>
          <FormError error={error} />
        </Section>
        <Section title="Connections">
          {connections.length === 0 ? (
            <p className={manage.note}>No connections yet.</p>
          ) : (
            <div className={styles.tableScroll}>
              <table className={styles.plainTable}>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Access</th>
                    <th>Created by</th>
                    <th>Created</th>
                    <th>Last used</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {connections.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <div className={styles.cellText}>{t.name}</div>
                        <div className={`${styles.small} ${styles.secondary}`}>Token ends in {t.hint}</div>
                      </td>
                      <td>{accessLabel(t.scopes)}</td>
                      <td>{t.createdByName ?? ""}</td>
                      <td className={styles.figure}>{when(t.createdAt)}</td>
                      <td className={styles.figure}>{when(t.lastUsedAt)}</td>
                      <td style={{ width: 40 }}>
                        <IconButton label={`Disconnect ${t.name}`} icon={<IconDelete />} size="sm" onClick={() => setRevoking(t)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
        <Section title="Server address" note="The address of the MCP server. A connection made with a token sends it in an Authorization header.">
          <div className={styles.secret}>
            <div className={styles.secretValue}>{url}</div>
            <IconButton label="Copy the server address" icon={<IconCopy />} onClick={() => copy(url, "Address")} />
          </div>
        </Section>
      </div>

      {created && setup ? (
        <Dialog
          open
          onClose={() => setCreated(null)}
          title={`Connect ${created.assistant === "other" ? "your assistant" : assistantName(created.assistant)}`}
          description="Copy it now. The token in it is not shown again."
          width="lg"
          footer={
            <Button variant="primary" onClick={() => setCreated(null)}>
              Done
            </Button>
          }
        >
          <div className={styles.form}>
            <p className={manage.note}>{setup.step}</p>
            <div className={styles.secret}>
              <pre className={styles.code}>{setup.text}</pre>
              <IconButton label={setup.copyLabel} icon={<IconCopy />} onClick={() => copy(setup.text, created.assistant === "claude-code" ? "Command" : "Settings")} />
            </div>
          </div>
        </Dialog>
      ) : null}

      {revoking ? (
        <Dialog
          open
          onClose={() => setRevoking(null)}
          title={`Disconnect ${revoking.name}?`}
          description="The assistant is refused from now on. To connect it again, create a new connection."
          width="sm"
          footer={
            <>
              <Button variant="quiet" onClick={() => setRevoking(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                loading={pending}
                onClick={() =>
                  run(() => revokeApiToken(slug, revoking.id), {
                    success: `${revoking.name} disconnected.`,
                    onOk: () => {
                      setRevoking(null);
                      router.refresh();
                    },
                  })
                }
              >
                Disconnect
              </Button>
            </>
          }
        />
      ) : null}
    </div>
  );
}
