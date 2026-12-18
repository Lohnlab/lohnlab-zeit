"use client";

import { useState, useTransition } from "react";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Select } from "@/ui/Select";
import { Check, FormError } from "../../w/[slug]/_manage/shared";
import { accessFor, type AccessId, type Role } from "../../w/[slug]/settings/connect/connect";
import { approveConnection } from "./actions";
import styles from "./authorize.module.css";

type Workspace = { slug: string; name: string; role: string; canRates: boolean };

export function AuthorizeScreen({ query, workspaces, denyUrl }: { query: string; workspaces: Workspace[]; denyUrl: string }) {
  const [slug, setSlug] = useState(workspaces[0].slug);
  const [access, setAccess] = useState<AccessId>("time");
  const [rates, setRates] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [leaving, setLeaving] = useState(false);
  const ws = workspaces.find((w) => w.slug === slug) ?? workspaces[0];
  const levels = accessFor(ws.role as Role);
  const chosen = levels.some((l) => l.id === access) ? access : levels[levels.length - 1].id;

  function allow() {
    start(async () => {
      const r = await approveConnection(query, ws.slug, chosen, rates && ws.canRates);
      if (!r.ok) return setError(r.error);
      setLeaving(true);
      window.location.assign(r.url);
    });
  }

  return (
    <div className={styles.form}>
      {workspaces.length > 1 ? (
        <Field label="Arbeitsbereich">
          <Select aria-label="Arbeitsbereich" value={ws.slug} options={workspaces.map((w) => ({ value: w.slug, label: w.name }))} onChange={(e) => setSlug(e.target.value)} />
        </Field>
      ) : null}
      <Field label="Zugriff" hint="Keine Verbindung liest Kosten, Marge oder Kostensätze.">
        <Select aria-label="Zugriff" value={chosen} options={levels.map((a) => ({ value: a.id, label: a.label }))} onChange={(e) => setAccess(e.target.value as AccessId)} />
      </Field>
      {ws.canRates ? <Check label="Abrechnungssätze und Gebühren einbeziehen" hint="Fügt Abrechnungssätze und Beträge hinzu, soweit deine Rolle sie in der App sieht." checked={rates} onChange={setRates} /> : null}
      <FormError error={error} />
      <div className={styles.actions}>
        <Button variant="primary" onClick={allow} loading={pending || leaving}>
          Erlauben
        </Button>
        <Button variant="secondary" onClick={() => window.location.assign(denyUrl)} disabled={pending || leaving}>
          Abbrechen
        </Button>
      </div>
    </div>
  );
}
