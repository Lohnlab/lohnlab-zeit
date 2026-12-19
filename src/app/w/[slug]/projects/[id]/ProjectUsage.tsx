"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { UsageFormData } from "@/server/usage/form-data";
import { IconButton } from "@/ui/IconButton";
import { IconAdd, IconAiUsage } from "@/ui/icons";
import { AddUsageDialog } from "../../_usage/AddUsageDialog";
import { aiMoney, formatTokens, usageHref } from "../../_usage/format";
import styles from "../../_usage/usage.module.css";

export type ProjectUsage = {
  /** First and last day of the month shown. */
  from: string;
  to: string;
  requests: number;
  tokensIn: number;
  tokensOut: number;
  /** Owner only. */
  costCents: number | null;
  form: UsageFormData;
  today: string;
};

/** The project page's one line of AI usage for the month, with Add AI usage. */
export function ProjectUsageLine({ slug, projectId, monthLabel, usage }: { slug: string; projectId: string; monthLabel: string; usage: ProjectUsage }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const href = usageHref(slug, { from: usage.from, to: usage.to, project: projectId });
  const canAdd = usage.form.projects.some((p) => p.id === projectId);
  return (
    <div className={styles.projectLine}>
      <span className={styles.projectLineLabel}>
        <IconAiUsage size={16} />
        KI-Nutzung in {monthLabel}
      </span>
      {usage.requests > 0 ? (
        <span className={styles.projectLineFigures}>
          <Link href={href}>
            {usage.requests.toLocaleString("de-DE")} {usage.requests === 1 ? "Anfrage" : "Anfragen"}
          </Link>
          <span>
            {formatTokens(usage.tokensIn)} Token ein, {formatTokens(usage.tokensOut)} aus
          </span>
          {usage.costCents !== null ? <span>{aiMoney(usage.costCents)} Kosten</span> : null}
        </span>
      ) : (
        <span className={styles.projectLineFigures}>Keine</span>
      )}
      {canAdd ? (
        <span className={styles.projectLineEnd}>
          <IconButton label="KI-Nutzung eintragen" icon={<IconAdd />} size="sm" variant="secondary" onClick={() => setAdding(true)} />
        </span>
      ) : null}
      {adding ? (
        <AddUsageDialog slug={slug} open onClose={() => setAdding(false)} data={usage.form} today={usage.today} projectId={projectId} onSaved={() => router.refresh()} />
      ) : null}
    </div>
  );
}
