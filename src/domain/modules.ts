// The optional modules of a workspace. Each is off until an owner or admin turns it on in
// Settings (workspaces.invoices_enabled, estimates_enabled, expenses_enabled, migration 0053).
// With a module off, its navigation, screens, routes, jobs and write paths are gone; nothing
// else in the app changes.

export type ModuleKey = "invoices" | "estimates" | "expenses";

export type Modules = Record<ModuleKey, boolean>;

export const NO_MODULES: Modules = { invoices: false, estimates: false, expenses: false };

export const MODULES: { key: ModuleKey; label: string; text: string; offText?: string }[] = [
  {
    key: "invoices",
    label: "Rechnungen",
    text: "Rechnungen aus gebuchter Zeit, Retainern und Festpreisen erstellen, versenden und Zahlungen erfassen. Der Betrag einer versendeten Rechnung wird zum Umsatz des Projekts im Monat.",
    offText: "Wenn du Rechnungen ausschaltest, verschwinden Rechnungen aus der Oberfläche, bleiben aber gespeichert. Umsätze kommen wieder aus manuell erfassten Beträgen und laufenden Honoraren, bis du das Modul wieder einschaltest.",
  },
  {
    key: "estimates",
    label: "Angebote",
    text: "Angebote versenden, die ein Kunde online annimmt oder ablehnt, und daraus Rechnungen oder Projekte erzeugen.",
  },
  {
    key: "expenses",
    label: "Ausgaben",
    text: "Personen erfassen Ausgaben mit Belegen auf ihren Projekten und rechnen sie auf Rechnungen ab.",
  },
];

export function modulesFrom(row: { invoices_enabled?: unknown; estimates_enabled?: unknown; expenses_enabled?: unknown } | null | undefined): Modules {
  return {
    invoices: row?.invoices_enabled === true,
    estimates: row?.estimates_enabled === true,
    expenses: row?.expenses_enabled === true,
  };
}

/** The next free document number: the prefix and counter, skipping used numbers (the twin of app.next_document_number). */
export function nextDocumentNumber(prefix: string, next: number, used: Iterable<string>): { number: string; next: number } {
  const taken = new Set([...used].map((u) => u.toLowerCase()));
  let n = Math.max(1, Math.floor(next));
  while (taken.has(`${prefix}${n}`.toLowerCase())) n += 1;
  return { number: `${prefix}${n}`, next: n + 1 };
}