import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { createServerSupabase } from "@/lib/supabase/server";
import { Button } from "@/ui/Button";
import { WORKSPACES_PATH } from "@/ui/Shell";
import { IconBack } from "@/ui/icons";
import { Brand } from "../sign-in/brand";
import styles from "../sign-in/entry.module.css";
import { StartForm } from "./start-form";

export const metadata: Metadata = { title: "Arbeitsbereiche" };

// Reads the session, so the page renders per request.
export const instant = false;

export default async function StartPage() {
  const session = await getSession();
  if (!session) redirect("/sign-in?next=/start");
  if (session.accountDeletionDueAt) redirect("/account");
  // An installation can limit creation to invited addresses (migration 0039). Someone who may not
  // create one never sees the form.
  const db = await createServerSupabase();
  const { data: mayCreate } = await db.rpc("may_create_workspace");
  const canCreate = mayCreate === true;

  return (
    <div className={styles.page}>
      <Brand />
      <main className={styles.main}>
        {session.memberships.length > 0 ? (
          <Link href={WORKSPACES_PATH} className={styles.backLink}>
            <IconBack size={16} />
            Arbeitsbereiche
          </Link>
        ) : null}
        {canCreate ? (
          <>
            <div className={styles.intro}>
              <h1 className={styles.title}>Arbeitsbereich anlegen</h1>
              <p className={styles.lede}>Ein Arbeitsbereich enthält die Kunden, Projekte und das Team.</p>
            </div>
            <div className={styles.card}>
              <StartForm />
            </div>
          </>
        ) : (
          <div className={styles.intro}>
            <h1 className={styles.title}>{session.memberships.length ? "Deine Arbeitsbereiche" : "Noch kein Arbeitsbereich"}</h1>
            <p className={styles.lede}>
              Neue Arbeitsbereiche gibt es auf dieser Installation nur auf Einladung.
              {session.memberships.length
                ? " Öffne unten einen deiner Arbeitsbereiche."
                : ` Wenn jemand ${session.email} in einen Arbeitsbereich einlädt, melde dich erneut an, um ihn zu öffnen.`}
            </p>
          </div>
        )}
        {session.memberships.length > 0 ? (
          <section className={styles.section} aria-labelledby="your-workspaces">
            <h2 id="your-workspaces" className={styles.sectionTitle}>
              Deine Arbeitsbereiche
            </h2>
            <ul className={styles.list}>
              {session.memberships.map((m) => (
                <li key={m.workspaceId}>
                  <Link href={`/w/${m.slug}/time`} className={styles.listLink}>
                    {m.name}
                    <span className={styles.slug}>/w/{m.slug}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <div className={styles.footer}>
          <span>Angemeldet als {session.email}</span>
          <form action="/auth/sign-out" method="post">
            <Button type="submit" variant="quiet" size="sm">
              Abmelden
            </Button>
          </form>
        </div>
      </main>
    </div>
  );
}
