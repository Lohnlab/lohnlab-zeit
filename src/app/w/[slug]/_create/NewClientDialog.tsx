"use client";

// New client from anywhere: a name and an optional website, whose icon becomes the logo.
// "Create and add a project" saves the client and opens New project with it chosen.

import { useState } from "react";
import { createClient, setClientWebsite } from "@/server/clients";
import { linkClientToHubSpot } from "@/server/hubspot/actions";
import { HubSpotCompanySearch } from "./HubSpotFill";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { Field, Input } from "@/ui/Field";
import type { CreatedClient } from "./CreateProvider";
import styles from "./create.module.css";

export function NewClientDialog({
  slug,
  initialName,
  onClose,
  onCreated,
}: {
  slug: string;
  initialName: string;
  onClose: () => void;
  onCreated: (client: CreatedClient, addProject: boolean) => void;
}) {
  const [name, setName] = useState(initialName);
  const [website, setWebsite] = useState("");
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [hubspotUrl, setHubspotUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"client" | "project" | null>(null);

  async function save(addProject: boolean) {
    setError(null);
    setPending(addProject ? "project" : "client");
    try {
      const r = await createClient(slug, name);
      if (!r.ok) return setError(r.error);
      if (companyId) await linkClientToHubSpot(slug, r.id, companyId).catch(() => null);
      if (website.trim()) {
        const w = await setClientWebsite(slug, r.id, website.trim());
        // The client exists either way; a website that cannot be read is reported, not undone.
        if (!w.ok) {
          setError(`${name.trim()} wurde angelegt. Die Website wurde nicht gespeichert: ${w.error}`);
          onCreated({ id: r.id, name: name.trim() }, false);
          return;
        }
      }
      onCreated({ id: r.id, name: name.trim().replace(/\s+/g, " ") }, addProject);
    } catch {
      setError("Der Server war nicht erreichbar. Bitte erneut versuchen.");
    } finally {
      setPending(null);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Neuer Kunde"
      width="sm"
      footer={
        <div className={styles.footer}>
          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}
          <div className={styles.footerButtons}>
            <Button variant="secondary" onClick={onClose} disabled={pending !== null}>
              Abbrechen
            </Button>
            <Button variant="secondary" loading={pending === "project"} disabled={pending !== null} onClick={() => void save(true)}>
              Mit Projekt
            </Button>
            <Button variant="primary" type="submit" form="new-client-form" loading={pending === "client"} disabled={pending !== null}>
              Anlegen
            </Button>
          </div>
        </div>
      }
    >
      <form
        id="new-client-form"
        className={styles.form}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save(false);
        }}
      >
        <HubSpotCompanySearch
          slug={slug}
          onPick={(pick) => {
            setCompanyId(pick.companyId);
            setName(pick.name);
            if (pick.website) setWebsite(pick.website);
            setHubspotUrl(pick.url);
          }}
        />
        {hubspotUrl ? (
          <p className={styles.hint}>
            <a href={hubspotUrl} target="_blank" rel="noreferrer">
              In HubSpot öffnen
            </a>
          </p>
        ) : null}
        <Field label="Kundenname">
          <Input value={name} onChange={(e) => setName(e.target.value)} data-autofocus autoComplete="off" />
        </Field>
        <Field label="Website">
          <Input value={website} placeholder="beispiel.de" inputMode="url" autoComplete="off" spellCheck={false} onChange={(e) => setWebsite(e.target.value)} />
        </Field>
      </form>
    </Dialog>
  );
}
