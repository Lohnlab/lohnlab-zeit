import type { ReactNode } from "react";
import Link from "next/link";
import { LOHNLAB_PRIVACY_URL } from "@/brand/links";
import { buttonClass } from "@/ui/Button";
import { PublicFrame } from "../_public/PublicFrame";
import styles from "./companions.module.css";

export type CompanionAction = {
  href: string;
  label: string;
  external?: boolean;
};

function ActionButton({ action }: { action: CompanionAction }) {
  return (
    <a
      className={`${buttonClass("primary")} ${styles.primary}`}
      href={action.href}
      {...(action.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    >
      {action.label}
    </a>
  );
}

export function CompanionShell({
  kicker,
  title,
  lede,
  hint,
  action,
  hero,
  children,
  closeTitle,
  closeText,
  related,
}: {
  kicker: string;
  title: string;
  lede: string;
  hint?: string;
  action: CompanionAction;
  hero: ReactNode;
  children: ReactNode;
  closeTitle: string;
  closeText: string;
  related: ReactNode;
}) {
  return (
    <PublicFrame wide>
      <main className={styles.main}>
        <section className={styles.hero}>
          <div className={styles.heroCopy}>
            <p className={styles.kicker}>{kicker}</p>
            <h1 className={styles.title}>{title}</h1>
            <p className={styles.lede}>{lede}</p>
            <div className={styles.actions}>
              <ActionButton action={action} />
              <Link href="/sign-in" className={buttonClass("secondary")}>
                Zur App
              </Link>
            </div>
            {hint ? <p className={styles.hint}>{hint}</p> : null}
          </div>
          {hero}
        </section>

        {children}

        <section className={styles.close}>
          <h2>{closeTitle}</h2>
          <p>{closeText}</p>
          <ActionButton action={action} />
          <p className={styles.related}>{related}</p>
          <p className={styles.related}>
            Hinweise zur Erfassung stehen in der{" "}
            <a href={LOHNLAB_PRIVACY_URL} target="_blank" rel="noopener noreferrer">
              Datenschutzerklärung
            </a>
            .
          </p>
        </section>
      </main>
    </PublicFrame>
  );
}
