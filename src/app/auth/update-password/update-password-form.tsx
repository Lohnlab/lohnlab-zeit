"use client";

import { useActionState, useState } from "react";
import { Button } from "@/ui/Button";
import { Field, Input } from "@/ui/Field";
import { IconEye, IconEyeOff } from "@/ui/icons";
import { updatePassword, type UpdatePasswordState } from "../../sign-in/actions";
import styles from "../../sign-in/entry.module.css";

const initial: UpdatePasswordState = { error: null };

export function UpdatePasswordForm() {
  const [state, action, pending] = useActionState(updatePassword, initial);
  const [sichtbar, setSichtbar] = useState(false);

  return (
    <form action={action} aria-label="Neues Passwort" className={styles.passwordForm}>
      <Field
        label="Neues Passwort"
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
        <Input
          name="password"
          type={sichtbar ? "text" : "password"}
          autoComplete="new-password"
          required
          minLength={8}
          autoFocus
        />
      </Field>
      <Field label="Passwort wiederholen">
        <Input
          name="confirm"
          type={sichtbar ? "text" : "password"}
          autoComplete="new-password"
          required
          minLength={8}
        />
      </Field>
      <Button type="submit" variant="secondary" loading={pending}>
        {pending ? "Speichern …" : "Passwort speichern"}
      </Button>
      {state.error ? (
        <p role="alert" className={styles.error}>
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
