"use client";

import { useState } from "react";
import { saveReminderSettings } from "@/server/reminders/actions";
import { Button } from "@/ui/Button";
import { Field, Input } from "@/ui/Field";
import { Select } from "@/ui/Select";
import { Switch } from "@/ui/Switch";
import { FormError, useRun } from "../_manage/shared";
import styles from "../_manage/manage.module.css";

export type ReminderSettingsValue = { enabled: boolean; weekday: number; hour: number; thresholdPercent: number };

const DAYS = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;

/** Settings > Timesheet reminder: on or off, the day and hour in the workspace's time zone, and the threshold. */
export function ReminderSettings({ slug, canEdit, value, emailOn, timezone }: { slug: string; canEdit: boolean; value: ReminderSettingsValue; emailOn: boolean; timezone: string }) {
  const { run, pending } = useRun();
  const [s, setS] = useState({ ...value, threshold: String(value.thresholdPercent) });
  const [error, setError] = useState<string | null>(null);
  const off = !canEdit || pending;
  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        run(() => saveReminderSettings(slug, { enabled: s.enabled, weekday: s.weekday, hour: s.hour, thresholdPercent: s.threshold }), {
          success: "Erinnerungseinstellungen gespeichert.",
          onError: setError,
        });
      }}
    >
      <Switch label="Zeiterfassungserinnerungen senden" text="Zeiterfassungserinnerungen senden" checked={s.enabled} disabled={off} onChange={(on) => setS({ ...s, enabled: on })} />
      <div className={styles.formRow}>
        <Field label="Tag">
          <Select value={String(s.weekday)} disabled={off || !s.enabled} onChange={(e) => setS({ ...s, weekday: Number(e.target.value) })} options={DAYS.map((d, i) => ({ value: String(i), label: d }))} />
        </Field>
        <Field label="Uhrzeit" hint={timezone}>
          <Select
            value={String(s.hour)}
            disabled={off || !s.enabled}
            onChange={(e) => setS({ ...s, hour: Number(e.target.value) })}
            options={Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: hourLabel(h) }))}
          />
        </Field>
        <Field label="Erinnern bei Unterschreitung um mehr als" hint="Prozent der Wochenkapazität">
          <Input value={s.threshold} inputMode="numeric" disabled={off || !s.enabled} onChange={(e) => setS({ ...s, threshold: e.target.value })} />
        </Field>
      </div>
      <p className={styles.note}>
        {emailOn
          ? "Jede Person mit Zeiterfassung erhält eine E-Mail für die Woche, wenn die erfassten Stunden unter der Kapazität liegen (abzüglich Feiertage und Abwesenheit). Die Erinnerung kann im Kontomenü abgeschaltet werden."
          : "E-Mail-Versand ist nicht eingerichtet, daher wird keine Erinnerung gesendet."}
      </p>
      <FormError error={error} />
      {canEdit ? (
        <div>
          <Button type="submit" loading={pending}>
            Erinnerungen speichern
          </Button>
        </div>
      ) : null}
    </form>
  );
}
