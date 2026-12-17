"use client";

import { useState } from "react";
import { useT } from "@/i18n/client/i18n-provider";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { Button } from "@/ui/Button";
import { MicrosoftIcon } from "./oauth-brand-icons";
import styles from "./entry.module.css";

export function MicrosoftButton({ next }: { next: string | null }) {
  const t = useT();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn() {
    setPending(true);
    setError(null);
    const callback = new URL("/auth/callback", window.location.origin);
    if (next) callback.searchParams.set("next", next);
    const { error } = await createBrowserSupabase().auth.signInWithOAuth({
      provider: "azure",
      options: {
        redirectTo: callback.toString(),
        scopes: "email",
        queryParams: { prompt: "select_account" },
      },
    });
    if (error) {
      setError("Die Microsoft-Anmeldung konnte nicht starten. Bitte erneut versuchen.");
      setPending(false);
    }
  }

  return (
    <div className={styles.actions}>
      <Button
        variant="secondary"
        className={`${styles.wide} ${styles.oauth}`}
        onClick={signIn}
        loading={pending}
        icon={pending ? undefined : <MicrosoftIcon />}
      >
        {pending ? "Microsoft wird geöffnet …" : t("signin.microsoft")}
      </Button>
      {error ? (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
