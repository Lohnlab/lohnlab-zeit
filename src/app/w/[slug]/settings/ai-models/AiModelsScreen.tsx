"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  addAssistantModelPrices,
  addModelPrice,
  deleteModelPrice,
  setAssistantUsageTarget,
  setUsageMarkup,
  type PriceRow,
  type UsageSettings,
} from "@/server/usage/actions";
import { Button } from "@/ui/Button";
import { Field, Input } from "@/ui/Field";
import { IconButton } from "@/ui/IconButton";
import { IconBack, IconDelete } from "@/ui/icons";
import { Select } from "@/ui/Select";
import { FormError, useRun } from "../../_manage/shared";
import manage from "../../_manage/manage.module.css";
import { parsePerMillion, perMillion } from "../../_usage/format";
import styles from "../../_usage/usage.module.css";

type Internal = { id: string; name: string; tasks: { id: string; name: string }[] };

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

function dateName(d: string): string {
  if (d <= "2000-01-01") return "Von Anfang an";
  return new Date(`${d}T00:00:00Z`).toLocaleDateString("de-DE", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export function AiModelsScreen({
  slug,
  prices,
  settings,
  canSetAssistant,
  unpricedModels,
  internal,
}: {
  slug: string;
  prices: PriceRow[];
  settings: UsageSettings;
  canSetAssistant: boolean;
  unpricedModels: string[];
  internal: Internal[];
}) {
  const router = useRouter();
  const { run, pending } = useRun();
  const today = new Date().toISOString().slice(0, 10);
  const [model, setModel] = useState(unpricedModels[0] ?? "");
  const [provider, setProvider] = useState("");
  const [inPrice, setInPrice] = useState("");
  const [outPrice, setOutPrice] = useState("");
  const [cachedPrice, setCachedPrice] = useState("");
  const [from, setFrom] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [markup, setMarkup] = useState(settings.markupPercent === null ? "" : String(settings.markupPercent));
  const [markupError, setMarkupError] = useState<string | null>(null);
  const [targetProject, setTargetProject] = useState(settings.assistantProjectId ?? "");
  const [targetTask, setTargetTask] = useState(settings.assistantTaskId ?? "");
  const targetTasks = internal.find((p) => p.id === targetProject)?.tasks ?? [];

  function addPrice() {
    const i = parsePerMillion(inPrice);
    const o = parsePerMillion(outPrice);
    const c = cachedPrice.trim() === "" ? 0 : parsePerMillion(cachedPrice);
    if (i === null || o === null || c === null) return setError("Gib Dollar-Preise pro Million Tokens ein, zum Beispiel 3 oder 0,30.");
    setError(null);
    run(
      () => addModelPrice(slug, { model, provider, inputPerMillionCents: i, outputPerMillionCents: o, cachedInputPerMillionCents: c, effectiveFrom: from }),
      {
        success: `Preis für ${model.trim()} hinzugefügt.`,
        onError: setError,
        onOk: () => {
          setInPrice("");
          setOutPrice("");
          setCachedPrice("");
          router.refresh();
        },
      },
    );
  }

  function saveMarkup() {
    const t = markup.trim().replace(/%$/, "");
    const value = t === "" ? null : Number(t);
    if (value !== null && !Number.isFinite(value)) return setMarkupError("Gib einen Prozentsatz ein, zum Beispiel 20, oder lass das Feld leer.");
    setMarkupError(null);
    run(() => setUsageMarkup(slug, value), { success: value === null ? "KI-Nutzung wird nicht abgerechnet." : `Aufschlag auf ${value} % gesetzt.`, onError: setMarkupError, onOk: () => router.refresh() });
  }

  function saveTarget() {
    const target = targetProject && targetTask ? { projectId: targetProject, taskId: targetTask } : null;
    run(() => setAssistantUsageTarget(slug, target), {
      success: target ? "Die Nutzung des Assistenten wird auf diesem Projekt erfasst." : "Die Nutzung des Assistenten wird nicht erfasst.",
      onOk: () => router.refresh(),
    });
  }

  return (
    <div className={manage.page}>
      <Link href={`/w/${slug}/settings`} className={manage.back}>
        <IconBack />
        Einstellungen
      </Link>
      <div className={manage.head}>
        <div className={manage.titleBlock}>
          <h1 className={manage.title}>KI-Modelle</h1>
          <p className={manage.subtitle}>
            Jeder KI-Nutzungseintrag wird anhand dieser Liste zum jeweiligen Datum bepreist. Nur Inhaber sehen, was KI-Nutzung gekostet hat.
          </p>
        </div>
      </div>
      <div className={manage.sections}>
        <Section
          title="Preise"
          note="Dollar pro Million Tokens. Ein Preis gilt ab seinem Datum bis zum nächsten Preis des Modells. Eine Preisänderung bewertet die betroffenen Einträge neu, außer in geschlossenen Monaten."
        >
          {unpricedModels.length ? (
            <p className={manage.note}>
              Noch kein Preis für {unpricedModels.join(", ")}. Deren Nutzungseinträge zählen 0 $, bis du einen Preis hinzufügst.
            </p>
          ) : null}
          {prices.length ? (
            <div className={styles.tableScroll}>
              <table className={styles.plainTable}>
                <thead>
                  <tr>
                    <th>Modell</th>
                    <th className={styles.num}>Eingabe</th>
                    <th className={styles.num}>Ausgabe</th>
                    <th className={styles.num}>Gecachte Eingabe</th>
                    <th>Ab</th>
                    <th aria-label="Aktionen" />
                  </tr>
                </thead>
                <tbody>
                  {prices.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <div className={styles.cellText}>{p.model}</div>
                        {p.provider ? <div className={`${styles.small} ${styles.secondary}`}>{p.provider}</div> : null}
                      </td>
                      <td className={styles.num}>{perMillion(p.inputPerMillionCents)}</td>
                      <td className={styles.num}>{perMillion(p.outputPerMillionCents)}</td>
                      <td className={styles.num}>{perMillion(p.cachedInputPerMillionCents)}</td>
                      <td className={styles.figure}>{dateName(p.effectiveFrom)}</td>
                      <td style={{ width: 40 }}>
                        <IconButton
                          label={p.effectiveFrom <= "2000-01-01" ? `Preis für ${p.model} löschen` : `Preis für ${p.model} ab ${dateName(p.effectiveFrom)} löschen`}
                          icon={<IconDelete />}
                          size="sm"
                          disabled={pending}
                          onClick={() => run(() => deleteModelPrice(slug, p.id), { success: "Preis gelöscht.", onOk: () => router.refresh() })}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={manage.note}>Noch keine Preise.</p>
          )}
          <div>
            <Button size="sm" onClick={() => run(() => addAssistantModelPrices(slug), { onOk: () => router.refresh(), success: "Die Modelle des Assistenten wurden hinzugefügt." })} disabled={pending}>
              Modelle des Assistenten hinzufügen
            </Button>
          </div>
          <div className={styles.form}>
            <div className={styles.row2}>
              <Field label="Modell">
                <Input value={model} onChange={(e) => setModel(e.target.value)} maxLength={200} placeholder="claude-sonnet-5.5" />
              </Field>
              <Field label="Anbieter">
                <Input value={provider} onChange={(e) => setProvider(e.target.value)} maxLength={100} placeholder="anthropic" />
              </Field>
            </div>
            <div className={styles.row3}>
              <Field label="Eingabe">
                <Input inputMode="decimal" value={inPrice} onChange={(e) => setInPrice(e.target.value)} placeholder="$3.00" />
              </Field>
              <Field label="Ausgabe">
                <Input inputMode="decimal" value={outPrice} onChange={(e) => setOutPrice(e.target.value)} placeholder="$15.00" />
              </Field>
              <Field label="Gecachte Eingabe">
                <Input inputMode="decimal" value={cachedPrice} onChange={(e) => setCachedPrice(e.target.value)} placeholder="$0.30" />
              </Field>
            </div>
            <div className={styles.inlineForm}>
              <Field label="Ab">
                <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
              </Field>
              <Button variant="primary" onClick={addPrice} loading={pending} disabled={!model.trim()}>
                Preis hinzufügen
              </Button>
            </div>
            <FormError error={error} />
          </div>
        </Section>

        <Section
          title="Abrechenbarer Betrag"
          note="Bei einer abrechenbaren Aufgabe ist der abrechenbare Betrag der KI-Nutzung ihre Kosten plus diesem Aufschlag. Leer lassen, um keine KI-Nutzung abzurechnen."
        >
          <div className={styles.inlineForm}>
            <Field label="Aufschlag" hint="Prozent über den Kosten, zum Beispiel 20.">
              <Input inputMode="decimal" value={markup} onChange={(e) => setMarkup(e.target.value)} placeholder="Nicht abgerechnet" />
            </Field>
            <Button onClick={saveMarkup} loading={pending}>
              Aufschlag speichern
            </Button>
          </div>
          <FormError error={markupError} />
        </Section>

        {canSetAssistant ? (
          <Section
            title="Nutzung des Assistenten"
            note="Standardmäßig aus. Wenn gesetzt, legt jede Anfrage an den Assistenten auch einen KI-Nutzungseintrag auf diesem internen Projekt an, nie auf dem Projekt, das die Person gerade angesehen hat."
          >
            <div className={styles.row2}>
              <Field label="Nutzung des Assistenten erfassen auf">
                <Select
                  value={targetProject}
                  onChange={(e) => {
                    setTargetProject(e.target.value);
                    setTargetTask(internal.find((p) => p.id === e.target.value)?.tasks[0]?.id ?? "");
                  }}
                  options={[{ value: "", label: "Nichts (aus)" }, ...internal.map((p) => ({ value: p.id, label: p.name }))]}
                />
              </Field>
              <Field label="Aufgabe">
                <Select
                  value={targetTask}
                  onChange={(e) => setTargetTask(e.target.value)}
                  options={targetTasks.map((t) => ({ value: t.id, label: t.name }))}
                  disabled={!targetProject}
                  placeholder="Aufgabe"
                />
              </Field>
            </div>
            {internal.length === 0 ? <p className={manage.note}>Der Workspace hat noch kein internes Projekt.</p> : null}
            <div>
              <Button onClick={saveTarget} loading={pending} disabled={Boolean(targetProject) && !targetTask}>
                Speichern
              </Button>
            </div>
          </Section>
        ) : null}
      </div>
    </div>
  );
}
