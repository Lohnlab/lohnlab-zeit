"use client";

import { useState } from "react";
import { contractStatus, currentContract, deadlineText, longDate, RENEWAL_LABELS } from "@/domain/contracts";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { IconButton } from "@/ui/IconButton";
import { IconAddContract, IconDocument, IconEdit, IconRenew } from "@/ui/icons";
import { Table, type TableColumn } from "@/ui/Table";
import { ContractDialog, EndContractDialog, type Contract, type ContractPerson } from "../../_contracts/ContractDialog";
import { ContractStatus } from "../../_contracts/ContractStatus";
import styles from "../../_contracts/contracts.module.css";
import { formatDate } from "../../_manage/shared";

type DialogState = { kind: "new" | "edit" | "renew" | "end"; key: number } | null;

function renewalText(c: Contract): string {
  if (c.renewal === "auto" && c.renewalTermMonths) {
    return `${RENEWAL_LABELS.auto}, ${c.renewalTermMonths} ${c.renewalTermMonths === 1 ? "Monat" : "Monate"}`;
  }
  return RENEWAL_LABELS[c.renewal];
}

/** The project's current contract, its notice deadline in words, and the earlier contracts. */
export function ContractTab({
  slug,
  projectId,
  contracts,
  people,
  today,
}: {
  slug: string;
  projectId: string;
  contracts: Contract[];
  people: ContractPerson[];
  today: string;
}) {
  const [dialog, setDialog] = useState<DialogState>(null);
  const current = currentContract(contracts);
  const earlier = contracts.filter((c) => c.id !== current?.id).sort((a, b) => b.startsOn.localeCompare(a.startsOn));
  const person = (id: string | null) => people.find((p) => p.id === id) ?? null;
  const open = (kind: NonNullable<DialogState>["kind"]) => setDialog({ kind, key: Date.now() });

  if (!current) {
    return (
      <>
        <EmptyState
          title="Noch kein Vertrag"
          description="Lege Laufzeit und Verlängerung fest."
          action={
            <Button variant="primary" icon={<IconAddContract size={16} />} onClick={() => open("new")}>
              Vertrag hinzufügen
            </Button>
          }
        />
        {dialog ? (
          <ContractDialog key={dialog.key} slug={slug} projectId={projectId} mode="new" base={null} people={people} today={today} onClose={() => setDialog(null)} />
        ) : null}
      </>
    );
  }

  const status = contractStatus(current, today);
  const owner = person(current.ownerMemberId);
  const started = current.startsOn <= today;

  const columns: TableColumn<Contract>[] = [
    { key: "start", header: "Beginn", width: 144, render: (c) => formatDate(c.startsOn) },
    { key: "end", header: "Ende", width: 144, render: (c) => (c.endsOn ? formatDate(c.endsOn) : <span className={styles.faint}>Kein Enddatum</span>) },
    { key: "renewal", header: "Verlängerung", hideOnMobile: true, render: (c) => renewalText(c) },
    { key: "notice", header: "Kündigungsfrist", width: "120px", hideOnMobile: true, render: (c) => `${c.noticeDays} Tage` },
  ];

  return (
    <div className={styles.contract}>
      <section className={styles.panel} aria-label="Aktueller Vertrag">
        <div className={styles.panelHead}>
          <div className={styles.deadline}>
            <p className={styles.deadlineText}>{deadlineText(current, today)}</p>
            <div className={styles.deadlineMeta}>
              <ContractStatus status={status} />
              <span>
                {current.endsOn
                  ? `${started ? "Endet" : `Beginnt ${longDate(current.startsOn)}, endet`} ${longDate(current.endsOn)}`
                  : `Begonnen am ${longDate(current.startsOn)}`}
              </span>
            </div>
          </div>
          <div className={styles.actions}>
            <IconButton variant="secondary" label="Vertrag bearbeiten" icon={<IconEdit />} onClick={() => open("edit")} />
            <Button icon={<IconRenew size={16} />} onClick={() => open("renew")} disabled={!current.endsOn}>
              Verlängern
            </Button>
            <Button variant="quiet" onClick={() => open("end")}>
              Vertrag beenden
            </Button>
          </div>
        </div>

        <dl className={styles.facts}>
          <div className={styles.fact}>
            <dt>Beginn</dt>
            <dd>{longDate(current.startsOn)}</dd>
          </div>
          <div className={styles.fact}>
            <dt>Ende</dt>
            <dd>{current.endsOn ? longDate(current.endsOn) : <span className={styles.faint}>Kein Enddatum</span>}</dd>
          </div>
          <div className={styles.fact}>
            <dt>Verlängerung</dt>
            <dd>{renewalText(current)}</dd>
          </div>
          <div className={styles.fact}>
            <dt>Kündigungsfrist</dt>
            <dd>{current.noticeDays} Tage vor dem Ende</dd>
          </div>
          <div className={styles.fact}>
            <dt>Verantwortlich</dt>
            <dd>
              {owner ? (
                <span className={styles.person}>
                  <Avatar name={owner.name} src={owner.avatarUrl} size={20} />
                  <span className={styles.factText}>{owner.name}</span>
                </span>
              ) : (
                <span className={styles.faint}>Niemand</span>
              )}
            </dd>
          </div>
          <div className={styles.fact}>
            <dt>Unterzeichnete Vereinbarung</dt>
            <dd>
              {current.documentUrl ? (
                <a className={styles.docLink} href={current.documentUrl} target="_blank" rel="noreferrer noopener">
                  <IconDocument size={16} />
                  <span className={styles.factText}>Vereinbarung öffnen</span>
                </a>
              ) : (
                <span className={styles.faint}>Kein Link</span>
              )}
            </dd>
          </div>
        </dl>
        {current.notes ? <p className={styles.notes}>{current.notes}</p> : null}
      </section>

      {earlier.length ? (
        <section className={styles.contract} aria-labelledby="earlier-contracts">
          <h2 id="earlier-contracts" className={styles.historyTitle}>
            Frühere Verträge
          </h2>
          <Table tableKey="project.contracts" caption="Frühere Verträge" columns={columns} rows={earlier} rowKey={(c) => c.id} />
        </section>
      ) : null}

      {dialog?.kind === "end" ? (
        <EndContractDialog key={dialog.key} slug={slug} contract={current} today={today} onClose={() => setDialog(null)} />
      ) : dialog ? (
        <ContractDialog
          key={dialog.key}
          slug={slug}
          projectId={projectId}
          mode={dialog.kind}
          base={current}
          people={people}
          today={today}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </div>
  );
}
