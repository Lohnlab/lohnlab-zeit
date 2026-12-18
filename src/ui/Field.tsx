"use client";

import {
  cloneElement,
  isValidElement,
  useId,
  type ChangeEvent,
  type ComponentProps,
  type FocusEvent,
  type ReactElement,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react";
import { completeMoneyInput, sanitizeMoneyInput } from "@/domain/money";
import styles from "./Field.module.css";

type ControlProps = {
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  className?: string;
};

export type FieldProps = {
  label: string;
  hint?: ReactNode;
  error?: string;
  /** Places the label beside the control instead of above it. */
  inline?: boolean;
  /** Optional control on the right of the input (for example show password). */
  accessory?: ReactNode;
  /** One input, textarea, Select or Combobox. Its id and aria attributes are set by Field. */
  children: ReactElement<ControlProps>;
};

export function Field({ label, hint, error, inline = false, accessory, children }: FieldProps) {
  const autoId = useId();
  const control = isValidElement(children) ? children : null;
  const id = control?.props.id ?? `field-${autoId}`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;

  const wired = control
    ? cloneElement(control, {
        id,
        "aria-describedby": describedBy,
        "aria-invalid": error ? true : undefined,
        className: [control.props.className, accessory ? styles.withAccessory : ""].filter(Boolean).join(" "),
      })
    : children;

  return (
    <div className={`${styles.field} ${inline ? styles.inline : ""}`} data-invalid={error ? "" : undefined}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <div className={styles.body}>
        {accessory ? (
          <div className={styles.controlRow}>
            {wired}
            {accessory}
          </div>
        ) : (
          wired
        )}
        {error ? (
          <p id={errorId} className={styles.error}>
            {error}
          </p>
        ) : hint ? (
          <p id={hintId} className={styles.hint}>
            {hint}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={`${styles.input} ${className ?? ""}`} {...props} />;
}

type MoneyInputProps = Omit<ComponentProps<"input">, "inputMode" | "onChange" | "value"> & {
  value: string;
  onChange: (value: string) => void;
};

/** Euro amount field: at most two decimals while typing, padded to ",00" on blur. */
export function MoneyInput({ className, value, onChange, onBlur, ...props }: MoneyInputProps) {
  return (
    <input
      {...props}
      className={`${styles.input} ${className ?? ""}`}
      inputMode="decimal"
      autoComplete="off"
      value={value}
      onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(sanitizeMoneyInput(e.target.value))}
      onBlur={(e: FocusEvent<HTMLInputElement>) => {
        const next = completeMoneyInput(e.target.value);
        if (next !== e.target.value) onChange(next);
        onBlur?.(e);
      }}
    />
  );
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`${styles.input} ${styles.textarea} ${className ?? ""}`} {...props} />;
}

/** Shared control class for other components that render an input-like box. */
export const controlClass = styles.input;
