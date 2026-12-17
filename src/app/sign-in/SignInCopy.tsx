"use client";

import { useT } from "@/i18n/client/i18n-provider";
import styles from "./entry.module.css";

export function SignInIntro() {
  const t = useT();
  return (
    <div className={styles.intro}>
      <h1 className={styles.title}>{t("signin.title")}</h1>
      <p className={styles.lede}>{t("signin.lede")}</p>
    </div>
  );
}

export function SignInNotice({ kind }: { kind: "reauth" | "scheduled" | "deleted" }) {
  const t = useT();
  const message =
    kind === "reauth" ? t("signin.noticeReauth") : kind === "scheduled" ? t("signin.noticeScheduled") : t("signin.noticeDeleted");
  return (
    <p role="status" className={styles.alert}>
      {message}
    </p>
  );
}

export function SignInError({ errorKey }: { errorKey: string }) {
  const t = useT();
  const message = errorKey === "denied" ? t("signin.errorDenied") : t("signin.errorCallback");
  return (
    <p role="alert" className={styles.alert}>
      {message}
    </p>
  );
}
