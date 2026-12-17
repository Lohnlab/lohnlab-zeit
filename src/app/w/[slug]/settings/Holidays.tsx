"use client";

import { useState } from "react";
import { addFederalHolidays, addHoliday, removeHoliday, type HolidayRow } from "@/server/holidays";
import { Button } from "@/ui/Button";
import { Field, Input } from "@/ui/Field";
import { IconButton } from "@/ui/IconButton";
import { IconClose } from "@/ui/icons";
import { Select } from "@/ui/Select";
import { useToast } from "@/ui/Toast";
import { FormError, useRun } from "../_manage/shared";
import styles from "../_manage/manage.module.css";
import own from "./holidays.module.css";

/** "Donnerstag, 26. November" */
function dayLabel(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("de-DE", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });
}

/** The workspace's holidays for one year at a time, with add, remove and the federal list. */
export function Holidays({
  slug,
  canEdit,
  holidays,
  thisYear,
}: {
  slug: string;
  canEdit: boolean;
  holidays: HolidayRow[];
  thisYear: number;
}) {
  const { run, pending } = useRun();
  const toast = useToast();
  const [year, setYear] = useState(thisYear);
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const shown = holidays.filter((h) => h.date.startsWith(`${year}-`));
  const years = [thisYear - 1, thisYear, thisYear + 1, thisYear + 2];

  return (
    <div className={styles.stack}>
      <div className={own.yearRow}>
        <Select
          size="sm"
          className={own.year}
          aria-label="Jahr"
          value={String(year)}
          options={years.map((y) => ({ value: String(y), label: String(y) }))}
          onChange={(e) => setYear(Number(e.target.value))}
        />
        {canEdit ? (
          <Button
            size="sm"
            variant="secondary"
            loading={pending}
            onClick={() => {
              setError(null);
              run(() => addFederalHolidays(slug, year), {
                onOk: (r) =>
                  toast.show({
                    message: r.added
                      ? `${r.added} ${r.added === 1 ? "US-Feiertag" : "US-Feiertage"} für ${year} hinzugefügt.`
                      : `Die US-Feiertage für ${year} sind schon eingetragen.`,
                  }),
                onError: setError,
              });
            }}
          >
            US-Feiertage {year} hinzufügen
          </Button>
        ) : null}
      </div>
      {shown.length ? (
        <ul className={styles.list}>
          {shown.map((h) => (
            <li key={h.date} className={styles.listRow}>
              <span className={`${styles.listMain} ${own.holiday}`}>
                <span className={own.date}>{dayLabel(h.date)}</span>
                <span className={own.name}>{h.name}</span>
              </span>
              {canEdit ? (
                <IconButton
                  size="sm"
                  label={`${h.name} entfernen`}
                  icon={<IconClose size={16} />}
                  disabled={pending}
                  onClick={() => {
                    setError(null);
                    run(() => removeHoliday(slug, h.date), { success: `${h.name} entfernt.`, onError: setError });
                  }}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.note}>Keine Feiertage in {year}.</p>
      )}
      {canEdit ? (
        <form
          className={own.addRow}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            run(() => addHoliday(slug, date, name), {
              success: `${name.trim() || "Feiertag"} hinzugefügt.`,
              onError: setError,
              onOk: () => {
                setDate("");
                setName("");
              },
            });
          }}
        >
          <Field label="Datum">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Name">
            <Input value={name} placeholder="Brückentag" maxLength={120} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Button type="submit" variant="secondary" disabled={pending}>
            Feiertag hinzufügen
          </Button>
        </form>
      ) : null}
      <FormError error={error} />
    </div>
  );
}
