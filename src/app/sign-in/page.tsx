import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { brand } from "@/brand/config";
import { passwordSignInAllowed } from "@/lib/auth/password-sign-in";
import { safeNext } from "@/lib/safe-next";
import { getSession } from "@/lib/session";
import { DemoLink } from "../_public/DemoLink";
import { LegalLinks } from "../_public/PublicFrame";
import { publicPageMetadata } from "../_public/share";
import { Brand } from "./brand";
import { MicrosoftButton } from "./microsoft-button";
import { PasswordForm } from "./password-form";
import { SignInError, SignInIntro, SignInNotice } from "./SignInCopy";
import styles from "./entry.module.css";

export function generateMetadata(): Metadata {
  return publicPageMetadata({
    title: `Anmelden | ${brand.name}`,
    shareTitle: `Anmelden bei ${brand.name}`,
    description: `Die Seite, auf der sich Personen mit Konto bei ${brand.name} anmelden.`,
    path: "/sign-in",
    index: false,
  });
}

export const instant = false;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function SignInPage({ searchParams }: Props) {
  const params = await searchParams;
  const next = safeNext(typeof params.next === "string" ? params.next : null);
  const errorKey = typeof params.error === "string" ? params.error : null;
  const noticeKind =
    params.reauth === "1" ? "reauth" : params.account === "scheduled" ? "scheduled" : params.account === "deleted" ? "deleted" : null;

  const session = await getSession();
  if (session) {
    const first = session.memberships[0];
    redirect(first ? (next ?? `/w/${first.slug}/time`) : "/start");
  }

  const showPassword = passwordSignInAllowed();

  return (
    <div className={`${styles.page} ${styles.signIn}`}>
      <main className={styles.main}>
        <Brand />
        <SignInIntro />
        {noticeKind ? <SignInNotice kind={noticeKind} /> : null}
        {errorKey ? <SignInError errorKey={errorKey} /> : null}
        <div className={styles.card}>
          <MicrosoftButton next={next} />
          {showPassword ? (
            <>
              <div className={styles.divider} role="separator">
                <span className={styles.dividerLabel}>oder</span>
              </div>
              <PasswordForm next={next} />
            </>
          ) : null}
        </div>
        <p className={styles.demo}>
          <DemoLink className={styles.demoLink} />
        </p>
      </main>
      <div className={styles.footer}>
        <LegalLinks className={styles.credit} docs />
      </div>
    </div>
  );
}
