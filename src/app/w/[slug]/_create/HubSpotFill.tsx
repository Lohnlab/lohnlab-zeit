"use client";

import { useEffect, useState } from "react";
import { hubspotCreateReady, listCompanyDeals, searchHubSpot } from "@/server/hubspot/actions";
import type { HubSpotHit } from "@/server/hubspot/query";
import { Combobox } from "@/ui/Combobox";
import { Field, Input } from "@/ui/Field";
import { HubSpotMark } from "@/ui/HubSpotMark";
import { IconOpenExternal } from "@/ui/icons";
import styles from "./create.module.css";

export type HubSpotCompanyPick = {
  companyId: string;
  name: string;
  website: string;
  url: string | null;
};

function useHubSpotReady(slug: string) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void hubspotCreateReady(slug).then((r) => setReady(r.ok && r.ready && r.canCreate));
  }, [slug]);
  return ready;
}

export function HubSpotCompanySearch({ slug, onPick }: { slug: string; onPick: (pick: HubSpotCompanyPick) => void }) {
  const ready = useHubSpotReady(slug);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<HubSpotHit[]>([]);

  useEffect(() => {
    if (!ready || query.trim().length < 2) return;
    const t = setTimeout(() => {
      void searchHubSpot(slug, query).then((r) => setHits(r.ok ? r.hits.filter((h) => h.kind !== "deal") : []));
    }, 200);
    return () => clearTimeout(t);
  }, [slug, query, ready]);

  if (!ready) return null;

  function choose(hit: HubSpotHit) {
    if (!hit.companyId) return;
    const company = hits.find((h) => h.kind === "company" && h.id === hit.companyId);
    onPick({
      companyId: hit.companyId,
      name: company?.name ?? (hit.kind === "company" ? hit.name : hit.detail.split(", ").at(-1) || hit.name),
      website: company?.detail ?? "",
      url: company?.url ?? hit.url,
    });
    setQuery("");
    setHits([]);
  }

  return (
    <div className={styles.asana}>
      <Field label="Aus HubSpot" hint="Firma, Domain oder Kontakt. Ein Kontakt allein legt keinen Kunden an.">
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Suchen" autoComplete="off" />
      </Field>
      {query.trim().length >= 2 && hits.length > 0 ? (
        <ul className={styles.asanaList}>
          {hits.slice(0, 8).map((hit) => (
            <li key={`${hit.kind}:${hit.id}`}>
              <button type="button" className={styles.textButton} onClick={() => choose(hit)} disabled={!hit.companyId}>
                <HubSpotMark size={14} /> {hit.name}
                {hit.detail ? <span className={styles.faint}> {hit.detail}</span> : null}
                {!hit.companyId ? <span className={styles.faint}> ohne Firma</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function HubSpotDealPick({
  slug,
  companyId,
  value,
  onChange,
}: {
  slug: string;
  companyId: string | null;
  value: string | null;
  onChange: (deal: { id: string; name: string; url: string | null } | null) => void;
}) {
  const [deals, setDeals] = useState<{ id: string; name: string; amount: string | null; pipeline: string | null; stage: string | null; url: string | null }[]>([]);
  useEffect(() => {
    if (!companyId) return;
    void listCompanyDeals(slug, companyId).then((r) => setDeals(r.ok ? r.deals : []));
  }, [slug, companyId]);
  if (!companyId) return null;
  const chosen = deals.find((d) => d.id === value) ?? null;
  return (
    <div className={styles.asana}>
      <Field label="HubSpot-Deal" hint="Optional. Der Dealname wird zum Projektnamen.">
        <Combobox
          aria-label="HubSpot-Deal"
          options={deals.map((d) => ({
            value: d.id,
            label: d.name,
            description: [d.pipeline, d.stage, d.amount].filter(Boolean).join(", "),
            leading: <HubSpotMark size={14} />,
          }))}
          value={value}
          placeholder="Deal wählen"
          emptyText="Kein Deal zu dieser Firma"
          onChange={(id) => {
            const d = deals.find((x) => x.id === id);
            onChange(d ? { id: d.id, name: d.name, url: d.url } : null);
          }}
        />
      </Field>
      {chosen?.url ? (
        <a href={chosen.url} target="_blank" rel="noreferrer">
          In HubSpot öffnen <IconOpenExternal />
        </a>
      ) : null}
    </div>
  );
}
