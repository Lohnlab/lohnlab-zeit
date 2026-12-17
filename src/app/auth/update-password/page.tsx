import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { brand } from "@/brand/config";
import { getSession } from "@/lib/session";
import { LegalLinks } from "../../_public/PublicFrame";
import { publicPageMetadata } from "../../_public/share";
import { Brand } from "../../sign-in/brand";
import styles from "../../sign-in/entry.module.css";
import { UpdatePasswordForm } from "./update-password-form";

export function generateMetadata(): Metadata {
  return publicPageMetadata({
    title: `Neues Passwort | ${brand.name}`,
    shareTitle: `Neues Passwort | ${brand.name}`,
    description: `Neues Passwort für ${brand.name} festlegen.`,
    path: "/auth/update-password",
    index: false,
  });
}

export const instant = false;

export default async function UpdatePasswordPage() {
  const session = await getSession();
  if (!session) {
    redirect("/sign-in?error=callback");
  }

  return (
    <div className={`${styles.page} ${styles.signIn}`}>
      <main className={styles.main}>
        <Brand />
        <div className={styles.intro}>
          <h1 className={styles.title}>Neues Passwort</h1>
          <p className={styles.lede}>Wähle ein neues Passwort für dein Konto.</p>
        </div>
        <div className={styles.card}>
          <UpdatePasswordForm />
        </div>
      </main>
      <div className={styles.footer}>
        <LegalLinks className={styles.credit} docs />
      </div>
    </div>
  );
}
