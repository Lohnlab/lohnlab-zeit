"use client";

import Link from "next/link";
import { useState } from "react";
import {
  createClientFromHubSpot,
  createProjectFromHubSpot,
  linkClientToHubSpot,
  linkProjectToHubSpot,
  loadHubSpotLinks,
  type CompanyLinkRow,
  type DealLinkRow,
} from "@/server/hubspot/actions";
import { Button } from "@/ui/Button";
import { Combobox } from "@/ui/Combobox";
import { Field, Input } from "@/ui/Field";
import { HubSpotMark } from "@/ui/HubSpotMark";
import { IconBack, IconOpenExternal } from "@/ui/icons";
import { useToast } from "@/ui/Toast";
import { useRun } from "../../_manage/shared";
import styles from "../../_manage/manage.module.css";
import own from "../../settings/integrations/integrations.module.css";

type Data = {
  companies: CompanyLinkRow[];
  deals: DealLinkRow[];
  clients: { id: string; name: string }[];
  projects: { id: string; name: string; clientId: string }[];
  companyCount: number;
  dealCount: number;
  openCompanies: number;
  openDeals: number;
};

const n = (v: number) => v.toLocaleString("de-DE");

export function HubSpotLinksScreen({ slug, initial, error }: { slug: string; initial: Data | null; error: string | null }) {
  const [data, setData] = useState(initial);
  const [query, setQuery] = useState("");
  const [searched, setSearched] = useState(false);
  const [companyPick, setCompanyPick] = useState<Record<string, string>>({});
  const [dealPick, setDealPick] = useState<Record<string, string>>({});
  const [dealType, setDealType] = useState<Record<string, string>>({});
  const [dealHours, setDealHours] = useState<Record<string, string>>({});
  const toast = useToast();
  const { run, pending } = useRun();

  async function reload(next = query) {
    const r = await loadHubSpotLinks(slug, next);
    if (r.ok) setData(r);
  }

  if (error || !data) {
    return (
      <div className={styles.page}>
        <p className={styles.muted}>{error ?? "HubSpot konnte nicht gelesen werden."}</p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <Link href={`/w/${slug}/connectors`} className={styles.back}>
        <IconBack size={14} />
        Konnektoren
      </Link>
      <div className={styles.head}>
        <div className={styles.titleBlock}>
          <h1 className={`${styles.title} ${styles.subtitleWithMark}`}>
            <HubSpotMark size={22} />
            Kunden und Projekte zuordnen
          </h1>
          <p className={styles.subtitle}>
            HubSpot ist verbunden und gelesen. Hier wird eine Firma zum Kunden und ein Deal zum Projekt. Nichts wird ohne deine Bestätigung angelegt.
          </p>
        </div>
      </div>

      <section className={styles.section} style={{ gridTemplateColumns: "minmax(0, 1fr)" }}>
        <p className={styles.muted}>
          {n(data.openCompanies)} von {n(data.companyCount)} Firmen sind noch keinem Kunden zugeordnet. {n(data.openDeals)} von {n(data.dealCount)} Deals sind noch keinem Projekt zugeordnet.
        </p>
        <form
          className={styles.toolbar}
          onSubmit={(e) => {
            e.preventDefault();
            setSearched(true);
            void reload(query);
          }}
        >
          <Field label="Firma oder Deal suchen" hint="Mindestens zwei Zeichen. Die Liste zeigt höchstens 20 Treffer.">
            <Input value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
          </Field>
          <Button type="submit" variant="primary" loading={pending} disabled={query.trim().length < 2}>
            Suchen
          </Button>
        </form>
      </section>

      {searched ? (
        <>
          <section className={styles.section} style={{ gridTemplateColumns: "minmax(0, 1fr)" }}>
            <h2 className={styles.sectionTitle}>Firmen</h2>
            {data.companies.length === 0 ? <p className={styles.muted}>Keine offene Firma zu dieser Suche.</p> : null}
            <ul className={own.list}>
              {data.companies.map((row) => {
                const chosen = companyPick[row.companyId] ?? row.suggestionId ?? "";
                return (
                  <li key={row.companyId} className={own.row}>
                    <div>
                      <p className={own.strong}>{row.name}</p>
                      <p className={styles.faint}>{row.domain ?? "Keine Domain"}{row.suggestionName ? `, Vorschlag: ${row.suggestionName}` : ""}</p>
                      {row.url ? (
                        <a href={row.url} target="_blank" rel="noreferrer" className={styles.actionLink}>
                          In HubSpot öffnen <IconOpenExternal />
                        </a>
                      ) : null}
                    </div>
                    <div className={own.actions}>
                      <Combobox
                        aria-label={`Kunde für ${row.name}`}
                        options={data.clients.map((c) => ({ value: c.id, label: c.name }))}
                        value={chosen || null}
                        placeholder="Kunde wählen"
                        emptyText="Kein Kunde mit diesem Namen"
                        onChange={(id) => setCompanyPick({ ...companyPick, [row.companyId]: id })}
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={!chosen || pending}
                        onClick={() =>
                          run(() => linkClientToHubSpot(slug, chosen, row.companyId), {
                            onOk: () => {
                              toast.show({ message: "Kunde zugeordnet." });
                              void reload();
                            },
                          })
                        }
                      >
                        Kunden zuordnen
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        loading={pending}
                        onClick={() =>
                          run(() => createClientFromHubSpot(slug, row.companyId), {
                            onOk: () => {
                              toast.show({ message: "Kunde angelegt und zugeordnet." });
                              void reload();
                            },
                          })
                        }
                      >
                        Kunde anlegen
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className={styles.section} style={{ gridTemplateColumns: "minmax(0, 1fr)" }}>
            <h2 className={styles.sectionTitle}>Deals</h2>
            {data.deals.length === 0 ? <p className={styles.muted}>Kein offener Deal zu dieser Suche.</p> : null}
            <ul className={own.list}>
              {data.deals.map((row) => {
                const chosen = dealPick[row.dealId] ?? row.suggestionId ?? "";
                const type = dealType[row.dealId] ?? "";
                const projects = row.clientId ? data.projects.filter((p) => p.clientId === row.clientId) : [];
                return (
                  <li key={row.dealId} className={own.row}>
                    <div>
                      <p className={own.strong}>{row.name}</p>
                      <p className={styles.faint}>
                        {row.companyName ?? "Keine Firma"}
                        {row.suggestionName ? `, Vorschlag: ${row.suggestionName}` : ""}
                        {!row.clientId ? ". Zuerst die Firma einem Kunden zuordnen." : ""}
                      </p>
                      {row.url ? (
                        <a href={row.url} target="_blank" rel="noreferrer" className={styles.actionLink}>
                          In HubSpot öffnen <IconOpenExternal />
                        </a>
                      ) : null}
                    </div>
                    <div className={own.actions}>
                      <Combobox
                        aria-label={`Projekt für ${row.name}`}
                        options={projects.map((p) => ({ value: p.id, label: p.name }))}
                        value={chosen || null}
                        placeholder={row.clientId ? "Projekt wählen" : "Zuerst die Firma"}
                        emptyText="Kein Projekt mit diesem Namen"
                        onChange={(id) => setDealPick({ ...dealPick, [row.dealId]: id })}
                        disabled={!row.clientId}
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={!chosen || pending}
                        onClick={() =>
                          run(() => linkProjectToHubSpot(slug, chosen, row.dealId), {
                            onOk: () => {
                              toast.show({ message: "Projekt zugeordnet." });
                              void reload();
                            },
                          })
                        }
                      >
                        Projekt zuordnen
                      </Button>
                      <Combobox
                        aria-label={`Projekttyp für ${row.name}`}
                        options={[
                          { value: "retainer", label: "Retainer" },
                          { value: "fixed_fee", label: "Festpreis" },
                          { value: "hourly", label: "Nach Aufwand" },
                          { value: "internal", label: "Intern" },
                        ]}
                        value={type || null}
                        placeholder="Projekttyp"
                        emptyText="Kein Typ"
                        disabled={!row.clientId}
                        onChange={(id) => setDealType({ ...dealType, [row.dealId]: id })}
                      />
                      {type === "retainer" ? (
                        <Input
                          aria-label={`Stunden im Monat für ${row.name}`}
                          value={dealHours[row.dealId] ?? ""}
                          placeholder="Stunden im Monat"
                          onChange={(e) => setDealHours({ ...dealHours, [row.dealId]: e.target.value })}
                        />
                      ) : null}
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={!row.clientId || !type || pending}
                        loading={pending}
                        onClick={() =>
                          run(
                            () =>
                              createProjectFromHubSpot(slug, row.dealId, {
                                type: type as "retainer" | "fixed_fee" | "hourly" | "internal",
                                openToAll: false,
                                ...(type === "retainer"
                                  ? { terms: { startMonth: new Date().toISOString().slice(0, 7), monthlyHours: dealHours[row.dealId] ?? "", monthlyFee: "", rolloverMonths: 0 } }
                                  : {}),
                              }),
                            {
                              onOk: () => {
                                toast.show({ message: "Projekt angelegt und zugeordnet." });
                                void reload();
                              },
                            },
                          )
                        }
                      >
                        Projekt anlegen
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      ) : (
        <p className={styles.muted}>Such nach dem Namen, dann erscheint die Firma oder der Deal zum Zuordnen.</p>
      )}
    </div>
  );
}
