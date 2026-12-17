"use client";

import { useActionState, useState, type FormEvent } from "react";
import { useT } from "@/i18n/client/i18n-provider";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { Button } from "@/ui/Button";
import { Field, Input } from "@/ui/Field";
import { IconEye, IconEyeOff } from "@/ui/icons";
import { signInWithPassword, type PasswordSignInState } from "./actions";
import styles from "./entry.module.css";

const signInInitial: PasswordSignInState = { error: null };

type View = "login" | "forgot" | "sent";

/** Password form (shown when password sign-in is allowed). */
export function PasswordForm({ next }: { next: string | null }) {
  const t = useT();
  const [view, setView] = useState<View>("login");
  const [signInState, signInAction, signInPending] = useActionState(signInWithPassword, signInInitial);
  const [sichtbar, setSichtbar] = useState(false);
  const [loginEmail, setLoginEmail] = useState("");
  const [resetEmail, setResetEmail] = useState("");
  const [resetPending, setResetPending] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  function openForgot() {
    if (!resetEmail && loginEmail.trim()) setResetEmail(loginEmail.trim());
    setResetError(null);
    setView("forgot");
  }

  async function sendReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = resetEmail.trim();
    if (!email) {
      setResetError("Bitte gib deine E-Mail-Adresse ein.");
      return;
    }
    setResetPending(true);
    setResetError(null);
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent("/auth/update-password")}`;
    const { error } = await createBrowserSupabase().auth.resetPasswordForEmail(email, { redirectTo });
    setResetPending(false);
    if (error) {
      console.error("[password-reset]", error.message);
      const isRateLimit = error.status === 429 || /rate limit/i.test(error.message);
      setResetError(
        isRateLimit
          ? "Es wurden gerade zu viele E-Mails angefordert. Bitte warte kurz und versuche es erneut."
          : "Der Link konnte nicht gesendet werden. Bitte erneut versuchen.",
      );
      return;
    }
    setView("sent");
  }

  if (view === "sent") {
    return (
      <div className={styles.passwordForm}>
        <p className={styles.resetNotice} role="status">
          {t("signin.resetSent")}
        </p>
        <Button type="button" variant="secondary" onClick={() => setView("login")}>
          {t("signin.backToSignIn")}
        </Button>
      </div>
    );
  }

  if (view === "forgot") {
    return (
      <form onSubmit={sendReset} aria-label={t("signin.forgotTitle")} className={styles.passwordForm}>
        <p className={styles.resetLede}>{t("signin.forgotLede")}</p>
        <Field label={t("signin.email")}>
          <Input
            name="email"
            type="email"
            autoComplete="username"
            required
            autoFocus
            value={resetEmail}
            onChange={(event) => setResetEmail(event.target.value)}
          />
        </Field>
        <Button type="submit" variant="secondary" loading={resetPending}>
          {resetPending ? t("signin.resetSending") : t("signin.resetSubmit")}
        </Button>
        {resetError ? (
          <p role="alert" className={styles.error}>
            {resetError}
          </p>
        ) : null}
        <button type="button" className={styles.textLink} onClick={() => setView("login")}>
          {t("signin.backToSignIn")}
        </button>
      </form>
    );
  }

  return (
    <form action={signInAction} aria-label="Anmelden" className={styles.passwordForm}>
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label={t("signin.email")}>
        <Input
          name="email"
          type="email"
          autoComplete="username"
          required
          value={loginEmail}
          onChange={(event) => setLoginEmail(event.target.value)}
        />
      </Field>
      <Field
        label={t("signin.passwordLabel")}
        accessory={
          <button
            type="button"
            className={styles.passwordToggle}
            onClick={() => setSichtbar((wert) => !wert)}
            aria-label={sichtbar ? "Passwort verbergen" : "Passwort anzeigen"}
            aria-pressed={sichtbar}
          >
            {sichtbar ? <IconEyeOff size={16} /> : <IconEye size={16} />}
          </button>
        }
      >
        <Input name="password" type={sichtbar ? "text" : "password"} autoComplete="current-password" required />
      </Field>
      <button type="button" className={styles.textLink} onClick={openForgot}>
        {t("signin.forgot")}
      </button>
      <Button type="submit" variant="secondary" loading={signInPending}>
        {signInPending ? "Anmeldung …" : t("signin.password")}
      </Button>
      {signInState.error ? (
        <p role="alert" className={styles.error}>
          {signInState.error}
        </p>
      ) : null}
    </form>
  );
}
