"use client";

import { useState } from "react";
import { PUBLIC_HOLIDAY_REGIONS, publicHolidayRegionLabel } from "@/domain/public-holidays";
import { addHoliday, removeHoliday, updatePublicHolidays, type HolidayRow } from "@/server/holidays";
import { Button } from "@/ui/Button";
import { Field, Input } from "@/ui/Field";
import { IconButton } from "@/ui/IconButton";
import { IconClose } from "@/ui/icons";
import { Select } from "@/ui/Select";
import { Switch } from "@/ui/Switch";
import { FormError, useRun } from "../_manage/shared";
import styles from "../_manage/manage.module.css";
import own from "./holidays.module.css";

/** "Donnerstag, 1. Januar" */
function dayLabel(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("de-DE", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });
}

export type PublicHolidaySettings = {
  enabled: boolean;
  region: string;
  /** Statutory holidays for the years the picker can show. */
  statutory: HolidayRow[];
  source: "openholidays" | "calculated";
};

/** German public holidays, with a state or the nationwide set, plus the workspace's own days. */
export function Holidays({
  slug,
  canEdit,
  holidays,
  thisYear,
  publicHolidays,
}: {
  slug: string;
  canEdit: boolean;
  holidays: HolidayRow[];
  thisYear: number;
  publicHolidays: PublicHolidaySettings;
}) {
  const { run, pending } = useRun();
  const [year, setYear] = useState(thisYear);
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [enabled, setEnabled] = useState(publicHolidays.enabled);
  const [region, setRegion] = useState(publicHolidays.region);
  const [error, setError] = useState<string | null>(null);
  const prefix = `${year}-`;
  const statutory = publicHolidays.statutory.filter((h) => h.date.startsWith(prefix));
  const custom = holidays.filter((h) => h.date.startsWith(prefix));
  const years = [thisYear - 1, thisYear, thisYear + 1, thisYear + 2];

  function save(next: { enabled: boolean; region: string }, previous: { enabled: boolean; region: string }, success: string) {
    setError(null);
    setEnabled(next.enabled);
    setRegion(next.region);
    run(() => updatePublicHolidays(slug, next), {
      success,
      onError: (message) => {
        setEnabled(previous.enabled);
        setRegion(previous.region);
        setError(message);
      },
    });
  }

  return (
    <div className={styles.stack}>
      <Switch
        label="Gesetzliche Feiertage anzeigen"
        text="Gesetzliche Feiertage anzeigen"
        checked={enabled}
        disabled={!canEdit || pending}
        onChange={(on) =>
          save(
            { enabled: on, region },
            { enabled, region },
            on ? "Gesetzliche Feiertage werden im Kalender gezeigt." : "Gesetzliche Feiertage sind ausgeblendet.",
          )
        }
      />
      <Field
        label="Bundesland"
        hint="Allgemeine Feiertage gelten in jedem Bundesland. Ein Bundesland zeigt diese Tage und zusätzlich die Feiertage dieses Landes."
      >
        <Select
          value={region}
          disabled={!canEdit || pending}
          options={PUBLIC_HOLIDAY_REGIONS.map((r) => ({ value: r.code, label: r.label }))}
          onChange={(e) => {
            const next = e.target.value;
            save(
              { enabled, region: next },
              { enabled, region },
              next === "DE"
                ? "Im Kalender stehen die allgemeinen Feiertage."
                : `Im Kalender stehen die Feiertage für ${publicHolidayRegionLabel(next)}.`,
            );
          }}
        />
      </Field>
      <p className={own.source}>
        Quelle:{" "}
        <a href="https://www.openholidaysapi.org/" target="_blank" rel="noreferrer">
          OpenHolidays
        </a>
        . Die Liste wird automatisch geladen, auch für die nächsten Jahre.
        {publicHolidays.source === "calculated"
          ? " OpenHolidays ist gerade nicht erreichbar. Angezeigt wird die hinterlegte Berechnung."
          : ""}
      </p>
      {region === "DE-BY" ? (
        <p className={own.source}>Friedensfest und Mariä Himmelfahrt gelten in Bayern nicht überall.</p>
      ) : null}

      <div className={own.yearRow}>
        <Select
          size="sm"
          className={own.year}
          aria-label="Jahr"
          value={String(year)}
          options={years.map((y) => ({ value: String(y), label: String(y) }))}
          onChange={(e) => setYear(Number(e.target.value))}
        />
      </div>

      <p className={own.groupLabel}>Gesetzlich, {publicHolidayRegionLabel(region)}</p>
      {enabled ? null : <p className={styles.note}>Im Kalender ausgeblendet. Diese Tage zählen dann zur Kapazität.</p>}
      {statutory.length ? (
        <ul className={`${styles.list} ${enabled ? "" : own.muted}`}>
          {statutory.map((h) => (
            <li key={h.date} className={styles.listRow}>
              <span className={`${styles.listMain} ${own.holiday}`}>
                <span className={own.date}>{dayLabel(h.date)}</span>
                <span className={own.name}>{h.name}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.note}>Keine gesetzlichen Feiertage in {year}.</p>
      )}

      <p className={own.groupLabel}>Eigene Feiertage</p>
      {custom.length ? (
        <ul className={styles.list}>
          {custom.map((h) => (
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
        <p className={styles.note}>Keine eigenen Feiertage in {year}.</p>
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
