"use client";

import Link from "next/link";
import { useState } from "react";
import { moved } from "@/domain/workspaces/order";
import { buttonClass } from "@/ui/Button";
import { IconButton } from "@/ui/IconButton";
import { Logo } from "@/ui/Logo";
import { NEW_WORKSPACE_PATH } from "@/ui/Shell";
import { ToastProvider, useToast } from "@/ui/Toast";
import { Tooltip } from "@/ui/Tooltip";
import { IconAdd, IconBack, IconDrag, IconMoveDown, IconMoveUp } from "@/ui/icons";
import { useRun } from "../w/[slug]/_manage/shared";
import { Brand } from "../sign-in/brand";
import { saveWorkspaceOrder } from "./actions";
import styles from "./workspaces.module.css";

export type WorkspaceRow = { slug: string; name: string; role: "owner" | "admin" | "manager" | "member"; logoUrl: string | null };

type Props = {
  email: string;
  /** This installation lets the person create a workspace. */
  canCreate: boolean;
  /** In the person's order; the first is their default. */
  workspaces: WorkspaceRow[];
};

const ROLE: Record<WorkspaceRow["role"], string> = { owner: "Inhaber", admin: "Administrator", manager: "Manager", member: "Mitglied" };

export const DEFAULT_TIP = "Öffnet sich nach der Anmeldung. Ziehe einen Arbeitsbereich nach oben oder tippe auf Als Standard, um das zu ändern. Die Reihenfolge siehst nur du.";

export function WorkspacesScreen(props: Props) {
  return (
    <ToastProvider>
      <Workspaces {...props} />
    </ToastProvider>
  );
}

function Workspaces({ email, canCreate, workspaces }: Props) {
  const { run, pending } = useRun();
  const toast = useToast();
  const [rows, setRows] = useState(workspaces);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const many = rows.length > 1;

  function move(slug: string, to: number, success?: string) {
    const from = rows.findIndex((r) => r.slug === slug);
    if (from < 0 || from === to) return;
    const before = rows;
    const next = moved(rows, from, to);
    // The row moves at once; the save follows.
    setRows(next);
    run(() => saveWorkspaceOrder(next.map((r) => r.slug)), {
      success,
      // A refused save puts the list back and says why.
      onError: (error) => {
        setRows(before);
        toast.show({ message: error, tone: "error" });
      },
    });
  }

  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <Brand />
        <Link href={`/w/${rows[0].slug}/time`} className={styles.back}>
          <IconBack size={16} />
          <span>Zurück zu {rows[0].name}</span>
        </Link>
      </header>
      <main className={styles.main}>
        <div className={styles.head}>
          <h1 className={styles.title}>Arbeitsbereiche</h1>
          {canCreate ? (
            <Link href={NEW_WORKSPACE_PATH} className={buttonClass("primary", "md")}>
              <IconAdd size={16} />
              Neuer Arbeitsbereich
            </Link>
          ) : null}
        </div>
        <ol className={styles.list} aria-label="Deine Arbeitsbereiche, in deiner Reihenfolge">
          {rows.map((w, index) => (
            <li
              key={w.slug}
              className={styles.row}
              data-drop={over === w.slug && dragging !== w.slug ? "" : undefined}
              data-dragging={dragging === w.slug ? "" : undefined}
              onDragOver={
                many
                  ? (e) => {
                      if (!dragging) return;
                      e.preventDefault();
                      setOver(w.slug);
                    }
                  : undefined
              }
              onDragLeave={many ? () => setOver((x) => (x === w.slug ? null : x)) : undefined}
              onDrop={
                many
                  ? (e) => {
                      e.preventDefault();
                      const slug = dragging;
                      setOver(null);
                      setDragging(null);
                      if (slug && slug !== w.slug) move(slug, index);
                    }
                  : undefined
              }
            >
              {many ? (
                <span
                  className={styles.handle}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", w.slug);
                    setDragging(w.slug);
                  }}
                  onDragEnd={() => {
                    setDragging(null);
                    setOver(null);
                  }}
                  aria-hidden="true"
                  title="Zum Sortieren ziehen"
                >
                  <IconDrag size={14} />
                </span>
              ) : null}
              <Link href={`/w/${w.slug}/time`} className={styles.open}>
                <Logo name={w.name} colorKey={w.slug} src={w.logoUrl} size={24} />
                <span className={styles.name}>{w.name}</span>
              </Link>
              <span className={styles.role}>{ROLE[w.role]}</span>
              <span className={styles.state}>
                {index === 0 ? (
                  <Tooltip label={DEFAULT_TIP} wrap>
                    <span className={styles.default} tabIndex={0}>
                      Standard
                    </span>
                  </Tooltip>
                ) : (
                  <button
                    type="button"
                    className={buttonClass("quiet", "sm")}
                    disabled={pending}
                    onClick={() => move(w.slug, 0, `${w.name} ist dein Standard-Arbeitsbereich.`)}
                  >
                    Als Standard
                  </button>
                )}
              </span>
              {many ? (
                <span className={styles.moves}>
                  <IconButton size="sm" label={`${w.name} nach oben`} icon={<IconMoveUp size={16} />} disabled={pending || index === 0} onClick={() => move(w.slug, index - 1)} />
                  <IconButton
                    size="sm"
                    label={`${w.name} nach unten`}
                    icon={<IconMoveDown size={16} />}
                    disabled={pending || index === rows.length - 1}
                    onClick={() => move(w.slug, index + 1)}
                  />
                </span>
              ) : null}
            </li>
          ))}
        </ol>
        <div className={styles.foot}>
          <span>Angemeldet als {email}</span>
        </div>
      </main>
    </div>
  );
}
