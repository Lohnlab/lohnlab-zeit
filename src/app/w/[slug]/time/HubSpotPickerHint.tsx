"use client";

import { useEffect, useState } from "react";
import { searchHubSpot } from "@/server/hubspot/actions";
import { useCreate } from "../_create/CreateProvider";

/** When a typed project search hits HubSpot without a linked project, say so. */
export function HubSpotPickerHint({ slug, query }: { slug: string; query: string }) {
  const create = useCreate();
  const [text, setText] = useState<string | null>(null);
  const q = query.trim();
  useEffect(() => {
    if (q.length < 2 || !slug) return;
    const t = setTimeout(() => {
      void searchHubSpot(slug, q).then((r) => {
        if (!r.ok) return setText(null);
        const open = r.hits.find((h) => (h.kind === "deal" && !h.projectId) || (h.kind === "company" && !h.clientId));
        if (!open) return setText(null);
        setText(
          create?.canCreate
            ? "In HubSpot gefunden, aber noch nicht verknüpft. Ein Admin kann verknüpfen, oder du legst den Kunden oder das Projekt aus HubSpot an."
            : "In HubSpot gefunden, aber noch nicht verknüpft. Ein Admin muss die Firma oder den Deal zuordnen.",
        );
      });
    }, 250);
    return () => clearTimeout(t);
  }, [slug, q, create?.canCreate]);
  if (q.length < 2 || !text) return null;
  return <p>{text}</p>;
}
