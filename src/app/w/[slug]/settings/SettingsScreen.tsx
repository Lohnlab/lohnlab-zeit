"use client";

import { setNoticeTeam } from "@/server/groups";
import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import {
  addWorkspaceDomain,
  closeMonth,
  refreshWorkspaceLogo,
  removeWorkspaceDomain,
  removeWorkspaceLogo,
  reopenMonth,
  updateWorkspace,
  uploadWorkspaceLogo,
} from "@/server/workspace";
import { updateAssistantLimit } from "@/server/assistant/settings";
import { updateNoticeSettings } from "@/server/notices/settings";
import { saveStandardRate } from "@/server/project-budgets";
import type { HolidayRow } from "@/server/holidays";
import { Holidays, type PublicHolidaySettings } from "./Holidays";
import { ReminderSettings, type ReminderSettingsValue } from "./ReminderSettings";
import { HelpButton } from "@/app/help/HelpLink";
import { DeleteWorkspace, type PendingDeletion } from "../_deletion/DeleteWorkspace";
import deletionStyles from "../_deletion/deletion.module.css";
import { DEADLINE_MILESTONES, END_MILESTONES, type NoticeSettings } from "@/domain/contracts";
import { Switch } from "@/ui/Switch";
import { Button } from "@/ui/Button";
import { IconButton } from "@/ui/IconButton";
import { IconAiUsage, IconApiToken, IconCalendarEvent, IconConnect, IconClose, IconDelete, IconFetch, IconExport, IconImport, IconLock, IconUnlock, IconUploadImage } from "@/ui/icons";
import { AsanaMark } from "@/ui/AsanaMark";
import { Logo } from "@/ui/Logo";
import { Dialog } from "@/ui/Dialog";
import { Field, Input, MoneyInput } from "@/ui/Field";
import { moneyInputValue } from "@/domain/money";
import { Select } from "@/ui/Select";
import { Check, FormError, formatMonth, useRun } from "../_manage/shared";
import styles from "../_manage/manage.module.css";
import type { Modules as ModuleState } from "@/domain/modules";
import { ModulesSection } from "./Modules";
import { LanguageSettings } from "@/ui/locale/LanguageSettings";

type Workspace = {
  name: string;
  timezone: string;
  weekStartsOn: number;
  notesRequired: boolean;
  billableTargetPct: number;
};

type WorkspaceLogoInfo = { slug: string; name: string; url: string | null; source: "fetched" | "uploaded" | null };

type MonthRow = { month: string; lock: { lockedAt: string; by: string } | null };

export function SettingsScreen({
  slug,
  canEdit,
  canImport,
  isOwner = false,
  pendingDeletion = null,
  workspace,
  timezones,
  domains,
  myDomain,
  months,
  logo,
  assistant,
  notices,
  noticeTeamId = null,
  teams = [],
  emailFrom,
  unconfirmedEmails = 0,
  holidays = [],
  publicHolidays,
  thisYear,
  reminders,
  standardRateCents = null,
  modules,
  calendar = false,
}: {
  /** The optional modules; the section shows only when given. */
  modules?: ModuleState;
  /** Owner and admin: the standard hourly rate for estimates, or null. */
  standardRateCents?: number | null;
  /** Timesheet reminder settings. */
  reminders?: ReminderSettingsValue;
  /** The workspace's own holidays, every year. */
  holidays?: HolidayRow[];
  /** German public holidays and whether the calendar shows them. */
  publicHolidays: PublicHolidaySettings;
  /** The current year in the workspace's time zone. */
  thisYear: number;
  notices: NoticeSettings;
  /** The team whose managers also receive contract notices, or null. */
  noticeTeamId?: string | null;
  teams?: { id: string; name: string }[];
  /** Owner and admin: notice emails whose send started but whose result was never recorded. */
  unconfirmedEmails?: number;
  /** The from address of notice emails, or null when email delivery is not set up. */
  emailFrom: string | null;
  slug: string;
  canEdit: boolean;
  /** Owner and admin: this month's assistant spend and the limit, in cents. */
  assistant: { spentCents: number; limitCents: number } | null;
  /** Owner only: the import writes cost rates. */
  canImport: boolean;
  /** Owner only: the Delete workspace section. */
  isOwner?: boolean;
  /** The workspace's scheduled deletion, or null. */
  pendingDeletion?: PendingDeletion | null;
  logo: WorkspaceLogoInfo;
  workspace: Workspace;
  timezones: string[];
  domains: string[];
  myDomain: string;
  months: MonthRow[];
  /** Google and Outlook can be connected. The page itself stays open to every member. */
  calendar?: boolean;
}) {
  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <div className={styles.titleBlock}>
          <h1 className={styles.title}>Einstellungen</h1>
          {canEdit ? null : <p className={styles.subtitle}>Nur Inhaber oder Admins können diese Einstellungen ändern.</p>}
        </div>
        <HelpButton topic="setUp" />
      </div>
      <div className={styles.sections}>
        <LanguageSettings />
        <Section title="Workspace">
          <div className={styles.stackLoose}>
            <WorkspaceLogo slug={slug} canEdit={canEdit} logo={logo} domain={domains[0] ?? null} />
            <WorkspaceForm slug={slug} canEdit={canEdit} workspace={workspace} timezones={timezones} />
          </div>
        </Section>
        {modules ? (
          <Section title="Module" id="modules" note="Optionale Teile der App. Jedes Modul ist aus, bis ein Inhaber oder Administrator es einschaltet.">
            <ModulesSection slug={slug} canEdit={canEdit} modules={modules} />
          </Section>
        ) : null}
        <Section
          title="Automatischer Beitritt"
          note="Personen, die sich mit Google unter diesen Domains anmelden, treten ohne Einladung als Mitglieder bei."
        >
          <Domains slug={slug} canEdit={canEdit} domains={domains} myDomain={myDomain} />
        </Section>
        <Section title="Geschlossene Monate" note="In einem geschlossenen Monat können Einträge nicht hinzugefügt, geändert oder gelöscht werden.">
          <Months slug={slug} canEdit={canEdit} months={months} />
        </Section>
        <Section title="Feiertage" note="Gesetzliche Feiertage stehen oben im Kalender und zählen nicht zur Kapazität. Allgemeine Feiertage gelten überall, ein Bundesland ergänzt die dortigen. Eigene Tage können dazukommen.">
          <Holidays slug={slug} canEdit={canEdit} holidays={holidays} thisYear={thisYear} publicHolidays={publicHolidays} />
        </Section>
        <Section
          title="Hinweise"
          note="Vertragshinweise gehen an Inhaber, Administratoren und die verantwortliche Person je Vertrag, in der Glocke in der Kopfzeile."
        >
          <NoticesForm slug={slug} canEdit={canEdit} settings={notices} noticeTeamId={noticeTeamId} teams={teams} emailFrom={emailFrom} unconfirmed={unconfirmedEmails} />
        </Section>
        {canEdit ? (
          <Section
            title="Schätzungen"
            note="Das Stundenbudget, das ein Festpreis- oder Stundenprojekt aus seinem Honorar ableitet, nutzt den Projektsatz, sonst die Sätze der zugewiesenen Personen, sonst diesen Satz."
          >
            <StandardRate slug={slug} cents={standardRateCents} />
          </Section>
        ) : null}
        {reminders ? (
          <Section title="Zeiterfassungserinnerung" note="Wöchentliche E-Mail an jede Person, die in der Woche weniger als ihre Kapazität gebucht hat.">
            <ReminderSettings slug={slug} canEdit={canEdit} value={reminders} emailOn={emailFrom !== null} timezone={workspace.timezone} />
          </Section>
        ) : null}
        {assistant ? (
          <Section
            title="Assistent"
            note="Der Assistent antwortet im restlichen Kalendermonat nicht mehr, wenn seine Ausgaben dieses Limit erreichen."
          >
            <AssistantLimit slug={slug} assistant={assistant} />
          </Section>
        ) : null}
        {calendar ? (
          <Section title="Kalender" note="Google und Outlook, nur zum Lesen. Termine erscheinen auf der Zeitseite als Vorschläge.">
            <Link href={`/w/${slug}/calendar`} className={styles.actionLink}>
              <IconCalendarEvent size={16} />
              Kalender verbinden
            </Link>
          </Section>
        ) : null}
        {canEdit ? (
          <Section title="Integrationen und KI-Nutzung" note="Asana-Aufgaben auf Einträgen und in der Prognose, Preise von KI-Modellen, API-Token und Verbindungen für KI-Assistenten.">
            <div className={styles.stack}>
              <Link href={`/w/${slug}/settings/integrations`} className={styles.actionLink}>
                <AsanaMark size={16} />
                Asana
              </Link>
              <Link href={`/w/${slug}/settings/ai-models`} className={styles.actionLink}>
                <IconAiUsage size={16} />
                KI-Modelle
              </Link>
              <Link href={`/w/${slug}/settings/api-tokens`} className={styles.actionLink}>
                <IconApiToken size={16} />
                API-Token
              </Link>
              <Link href={`/w/${slug}/settings/connect`} className={styles.actionLink}>
                <IconConnect size={16} />
                KI-Assistent verbinden
              </Link>
            </div>
          </Section>
        ) : null}
        {!canEdit ? (
          <Section title="API-Token und KI-Assistenten" note="Token für Skripte und Harvest-API-Clients sowie Verbindungen für KI-Assistenten. Jede Verbindung handelt in deinem Namen mit deinen Rechten.">
            <div className={styles.stack}>
              <Link href={`/w/${slug}/settings/api-tokens`} className={styles.actionLink}>
                <IconApiToken size={16} />
                API-Token
              </Link>
              <Link href={`/w/${slug}/settings/connect`} className={styles.actionLink}>
                <IconConnect size={16} />
                KI-Assistent verbinden
              </Link>
            </div>
          </Section>
        ) : null}
        {canImport ? (
          <Section title="Import">
            <p className={styles.note}>Übernimm Kunden, Projekte, Aufgaben, Personen, Sätze und Zeiteinträge aus Harvest.</p>
            <div>
              <Link href={`/w/${slug}/settings/import`} className={styles.actionLink}>
                <IconImport size={16} />
                Import aus Harvest
              </Link>
            </div>
          </Section>
        ) : null}
        {canEdit ? (
          <Section title="Datenexport" note="Ein ZIP mit CSV-Dateien, für ein Backup oder vor einer Löschung.">
            <p className={styles.note}>
              Kunden, Projekte, Aufgaben, Personen, Sätze, Zeiteinträge, Retainer-Konditionen, Verträge, abgerechnete Beträge, Teams, Projektgruppen und Feiertage.
              Google-Kalenderdaten sind persönlich und nicht enthalten.
            </p>
            <div>
              <a href={`/api/w/${slug}/export`} download className={styles.actionLink}>
                <IconExport size={16} />
                Alle Daten herunterladen
              </a>
            </div>
            {isOwner ? null : <p className={styles.note}>Kostensätze sind nur für Inhaber enthalten.</p>}
          </Section>
        ) : null}
        {isOwner ? (
          <div className={deletionStyles.dangerSection}>
            <Section title="Workspace löschen">
              <DeleteWorkspace slug={slug} workspaceName={workspace.name} pending={pendingDeletion} />
            </Section>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function deadlineLabel(d: number): string {
  return d === 0 ? "Am Kündigungstermin" : `${d} Tage vor dem Kündigungstermin`;
}

/** Which contract milestones create notices, whether managers receive them, and email delivery. */
function NoticesForm({
  slug,
  canEdit,
  settings,
  noticeTeamId,
  teams,
  emailFrom,
  unconfirmed,
}: {
  slug: string;
  canEdit: boolean;
  settings: NoticeSettings;
  noticeTeamId: string | null;
  teams: { id: string; name: string }[];
  emailFrom: string | null;
  unconfirmed: number;
}) {
  const { run, pending } = useRun();
  const [s, setS] = useState(settings);
  const [team, setTeam] = useState(noticeTeamId ?? "");
  const [error, setError] = useState<string | null>(null);
  const toggle = (key: "deadlineDays" | "endDays", d: number, on: boolean) =>
    setS((prev) => ({ ...prev, [key]: on ? [...prev[key], d] : prev[key].filter((x) => x !== d) }));
  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        run(
          async () => {
            const r = await updateNoticeSettings(slug, s);
            if (!r.ok || team === (noticeTeamId ?? "")) return r;
            return setNoticeTeam(slug, team || null);
          },
          { success: "Hinweis-Einstellungen gespeichert.", onError: setError },
        );
      }}
    >
      <fieldset className={styles.stack} disabled={!canEdit || pending} style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className={styles.sectionTitle} style={{ fontSize: "var(--text-sm)", marginBottom: "var(--space-2)" }}>
          Hinweis senden
        </legend>
        {DEADLINE_MILESTONES.map((d) => (
          <Check key={`d${d}`} label={deadlineLabel(d)} checked={s.deadlineDays.includes(d)} onChange={(on) => toggle("deadlineDays", d, on)} />
        ))}
        {END_MILESTONES.map((d) => (
          <Check
            key={`e${d}`}
            label={`${d} Tage vor dem Enddatum`}
            hint="Verträge ohne automatische Verlängerung."
            checked={s.endDays.includes(d)}
            onChange={(on) => toggle("endDays", d, on)}
          />
        ))}
        <Check label="Am Tag nach Vertragsende" hint="Wenn kein späterer Vertrag erfasst ist." checked={s.onExpiry} onChange={(on) => setS({ ...s, onExpiry: on })} />
        <Check label="Am Tag der automatischen Verlängerung" checked={s.onRenewal} onChange={(on) => setS({ ...s, onRenewal: on })} />
      </fieldset>
      <Switch
        label="Manager erhalten auch Hinweise zu Projekten, die sie leiten"
        text="Manager erhalten auch Hinweise zu Projekten, die sie leiten"
        checked={s.managers}
        disabled={!canEdit || pending}
        onChange={(on) => setS({ ...s, managers: on })}
      />
      {teams.length ? (
        <Field
          label="Zusätzlich an ein Team senden"
          hint="Mitglieder, die das Projekt leiten, erhalten die Projekthinweise. Hinweise gehen nur an Personen, die den Vertrag sehen dürfen: Inhaber, Administratoren, die verantwortliche Person und die Manager des Projekts."
        >
          <Select
            value={team}
            disabled={!canEdit || pending}
            onChange={(e) => setTeam(e.target.value)}
            options={[{ value: "", label: "Kein Team" }, ...teams.map((t) => ({ value: t.id, label: t.name }))]}
          />
        </Field>
      ) : null}
      <fieldset className={styles.stack} disabled={!canEdit || pending} style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className={styles.sectionTitle} style={{ fontSize: "var(--text-sm)", marginBottom: "var(--space-2)" }}>
          Projektbudgets
        </legend>
        <p className={styles.note}>
          Ein Festpreis- oder Stundenprojekt löst einen Hinweis aus bei 80 Prozent des Stundenbudgets, beim Überschreiten des Budgets und 7 Tage vor dem Enddatum,
          für Inhaber, Administratoren und die Manager des Projekts, in der Glocke.
        </p>
        <Check
          label="Budgethinweise auch per E-Mail"
          hint={emailFrom ? undefined : "E-Mail-Versand ist nicht eingerichtet."}
          checked={s.budgetEmail === true}
          onChange={(on) => setS({ ...s, budgetEmail: on })}
        />
      </fieldset>
      {canEdit ? (
        <p className={styles.note}>
          <strong>E-Mail-Versand: {emailFrom ? "ein" : "nicht eingerichtet"}.</strong>{" "}
          {emailFrom ? `Jeder Hinweis wird zusätzlich von ${emailFrom} an die Empfänger gesendet.` : "Hinweise erscheinen in der App, bis der E-Mail-Versand eingerichtet ist."}
        </p>
      ) : null}
      {canEdit && unconfirmed > 0 ? (
        <p className={styles.note} role="status">
          <strong>
            {unconfirmed === 1 ? "1 Hinweis-E-Mail ist unbestätigt" : `${unconfirmed} Hinweis-E-Mails sind unbestätigt`}.
          </strong>{" "}
          {unconfirmed === 1 ? "Der Versand wurde gestartet" : "Jeder Versand wurde gestartet"}, aber das Ergebnis wurde nicht gespeichert, daher wurde nicht erneut gesendet. Prüf das
          Log des E-Mail-Anbieters, ob {unconfirmed === 1 ? "sie angekommen ist" : "sie angekommen sind"}.
        </p>
      ) : null}
      <FormError error={error} />
      {canEdit ? (
        <div>
          <Button type="submit" loading={pending}>
            Hinweise speichern
          </Button>
        </div>
      ) : null}
    </form>
  );
}

/** "Standard hourly rate for estimates": the last rate an hours budget estimate falls back to. */
function StandardRate({ slug, cents }: { slug: string; cents: number | null }) {
  const { run, pending } = useRun();
  const [value, setValue] = useState(moneyInputValue(cents));
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        run(() => saveStandardRate(slug, value), { success: "Standardsatz gespeichert.", onError: setError });
      }}
    >
      <Field label="Standard-Stundensatz für Schätzungen" hint="Optional. In Euro, zum Beispiel 150,00.">
        <MoneyInput value={value} onChange={setValue} placeholder="0,00" />
      </Field>
      <FormError error={error} />
      <div>
        <Button type="submit" loading={pending}>
          Satz speichern
        </Button>
      </div>
    </form>
  );
}

function dollarsText(cents: number): string {
  return moneyInputValue(cents);
}

/** The monthly spend limit, with this month's spend beside it. */
function AssistantLimit({ slug, assistant }: { slug: string; assistant: { spentCents: number; limitCents: number } }) {
  const { run, pending } = useRun();
  const saved = moneyInputValue(assistant.limitCents);
  const [limit, setLimit] = useState(saved);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        run(() => updateAssistantLimit(slug, limit), { success: "Assistenten-Limit gespeichert.", onError: setError });
      }}
    >
      <div className={styles.formRow}>
        <Field label="Monatliches Limit" hint="In Euro.">
          <MoneyInput value={limit} onChange={setLimit} placeholder="0,00" style={{ maxWidth: 120 }} />
        </Field>
        <Field label="Assistent-Ausgaben diesen Monat">
          <p className={styles.readout}>
            {dollarsText(assistant.spentCents)} € von {dollarsText(assistant.limitCents)} €
          </p>
        </Field>
      </div>
      <FormError error={error} />
      <div>
        <Button variant="primary" type="submit" loading={pending} disabled={limit.trim() === saved}>
          Limit speichern
        </Button>
      </div>
    </form>
  );
}

function Section({ title, note, id, children }: { title: string; note?: string; id?: string; children: ReactNode }) {
  return (
    <section className={styles.section} id={id}>
      <div className={styles.sectionHead}>
        <h2 className={styles.sectionTitle}>{title}</h2>
        {note ? <p className={styles.note}>{note}</p> : null}
      </div>
      <div className={styles.sectionBody}>{children}</div>
    </section>
  );
}

/** The workspace logo: fetched from the workspace's first domain, or uploaded. The browser tab keeps the LohnLab icon. */
function WorkspaceLogo({
  slug,
  canEdit,
  logo,
  domain,
}: {
  slug: string;
  canEdit: boolean;
  logo: WorkspaceLogoInfo;
  domain: string | null;
}) {
  const { run, pending } = useRun();
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const source = logo.url ? (logo.source === "fetched" && domain ? `Von ${domain}` : "Hochgeladenes Bild") : "Kein Logo";

  return (
    <div className={styles.stack}>
      <div className={styles.logoRow}>
        <Logo name={logo.name} colorKey={logo.slug} src={logo.url} size={32} />
        <span className={styles.logoText}>
          <span className={styles.logoLabel}>Workspace-Logo</span>
          <span className={styles.logoSource}>{source}</span>
        </span>
        {canEdit ? (
          <>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                setError(null);
                const data = new FormData();
                data.set("file", file);
                run(() => uploadWorkspaceLogo(slug, data), { success: "Logo hochgeladen.", onError: setError });
              }}
            />
            <IconButton
              size="sm"
              label={domain ? `Logo von ${domain} laden` : "Logo von der Workspace-Domain laden"}
              icon={<IconFetch size={16} />}
              disabled={pending}
              onClick={() => {
                setError(null);
                run(() => refreshWorkspaceLogo(slug), { success: "Logo geladen.", onError: setError });
              }}
            />
            <IconButton
              size="sm"
              label="Logo hochladen"
              icon={<IconUploadImage size={16} />}
              disabled={pending}
              onClick={() => fileRef.current?.click()}
            />
            <IconButton
              size="sm"
              label="Logo entfernen"
              icon={<IconDelete size={16} />}
              disabled={pending || !logo.url}
              onClick={() => {
                setError(null);
                run(() => removeWorkspaceLogo(slug), { success: "Logo entfernt.", onError: setError });
              }}
            />
          </>
        ) : null}
      </div>
      <FormError error={error} />
    </div>
  );
}

function WorkspaceForm({
  slug,
  canEdit,
  workspace,
  timezones,
}: {
  slug: string;
  canEdit: boolean;
  workspace: Workspace;
  timezones: string[];
}) {
  const { run, pending } = useRun();
  const [name, setName] = useState(workspace.name);
  const [timezone, setTimezone] = useState(workspace.timezone);
  const [weekStartsOn, setWeekStartsOn] = useState(String(workspace.weekStartsOn));
  const [notesRequired, setNotesRequired] = useState(workspace.notesRequired);
  const [target, setTarget] = useState(String(workspace.billableTargetPct));
  const [error, setError] = useState<string | null>(null);
  const dirty =
    name !== workspace.name ||
    timezone !== workspace.timezone ||
    weekStartsOn !== String(workspace.weekStartsOn) ||
    notesRequired !== workspace.notesRequired ||
    target !== String(workspace.billableTargetPct);

  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        run(
          () =>
            updateWorkspace(slug, {
              name,
              timezone,
              weekStartsOn: Number(weekStartsOn),
              notesRequired,
              billableTargetPct: target,
            }),
          { success: "Einstellungen gespeichert.", onError: setError },
        );
      }}
    >
      <Field label="Name des Workspace">
        <Input value={name} onChange={(e) => setName(e.target.value)} disabled={!canEdit} />
      </Field>
      <div className={styles.formRow}>
        <Field label="Zeitzone" hint="Eintragsdaten und Monatssperren folgen dieser Zeitzone.">
          <Select
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            disabled={!canEdit}
            options={timezones.map((tz) => ({ value: tz, label: tz.replace(/_/g, " ") }))}
          />
        </Field>
        <Field label="Woche beginnt am">
          <Select
            value={weekStartsOn}
            onChange={(e) => setWeekStartsOn(e.target.value)}
            disabled={!canEdit}
            options={[
              { value: "1", label: "Montag" },
              { value: "0", label: "Sonntag" },
            ]}
          />
        </Field>
      </div>
      <Field label="Abrechenbarkeitsziel" hint="Anteil der verfügbaren Stunden, die abgerechnet werden sollen, von 0 bis 100 Prozent.">
        <Input
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          disabled={!canEdit}
          inputMode="numeric"
          style={{ maxWidth: 120 }}
        />
      </Field>
      <Check
        label="Notiz Pflicht"
        hint="Jeder Zeiteintrag braucht eine Notiz."
        checked={notesRequired}
        onChange={setNotesRequired}
        disabled={!canEdit}
      />
      <FormError error={error} />
      {canEdit ? (
        <div>
          <Button variant="primary" type="submit" loading={pending} disabled={!dirty}>
            Einstellungen speichern
          </Button>
        </div>
      ) : null}
    </form>
  );
}

function Domains({ slug, canEdit, domains, myDomain }: { slug: string; canEdit: boolean; domains: string[]; myDomain: string }) {
  const { run, pending } = useRun();
  const [error, setError] = useState<string | null>(null);
  const hasMine = domains.includes(myDomain);

  return (
    <div className={styles.stack}>
      {domains.length ? (
        <ul className={styles.list}>
          {domains.map((d) => (
            <li key={d} className={styles.listRow}>
              <span className={styles.listMain}>{d}</span>
              {canEdit ? (
                <IconButton
                  size="sm"
                  label={`${d} entfernen`}
                  icon={<IconClose size={16} />}
                  disabled={pending}
                  onClick={() => {
                    setError(null);
                    run(() => removeWorkspaceDomain(slug, d), { success: `${d} entfernt.`, onError: setError });
                  }}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.note}>Keine Domains. Beitritt nur per Einladung.</p>
      )}
      {canEdit && myDomain && !hasMine ? (
        <div>
          <Button
            disabled={pending}
            onClick={() => {
              setError(null);
              run(() => addWorkspaceDomain(slug), { success: `Personen unter ${myDomain} können jetzt beitreten.`, onError: setError });
            }}
          >
            Personen unter {myDomain} automatisch beitreten lassen
          </Button>
        </div>
      ) : null}
      <FormError error={error} />
    </div>
  );
}

function Months({ slug, canEdit, months }: { slug: string; canEdit: boolean; months: MonthRow[] }) {
  const { run, pending } = useRun();
  const [reopening, setReopening] = useState<string | null>(null);

  return (
    <>
      <ul className={styles.list}>
        {months.map(({ month, lock }) => (
          <li key={month} className={styles.listRow}>
            <span className={styles.listMain}>
              <span>{formatMonth(month)}</span>
              {lock ? <span className={styles.tag}>Geschlossen{lock.by ? ` von ${lock.by}` : ""}</span> : null}
            </span>
            {canEdit ? (
              lock ? (
                <IconButton
                  size="sm"
                  label={`${formatMonth(month)} wieder öffnen`}
                  icon={<IconUnlock size={16} />}
                  disabled={pending}
                  onClick={() => setReopening(month)}
                />
              ) : (
                <IconButton
                  size="sm"
                  label={`${formatMonth(month)} schließen`}
                  icon={<IconLock size={16} />}
                  disabled={pending}
                  onClick={() => run(() => closeMonth(slug, month), { success: `${formatMonth(month)} geschlossen.` })}
                />
              )
            ) : null}
          </li>
        ))}
      </ul>
      <Dialog
        open={reopening !== null}
        onClose={() => setReopening(null)}
        width="sm"
        title={reopening ? `${formatMonth(reopening)} wieder öffnen` : "Monat wieder öffnen"}
        description="Danach können Einträge in diesem Monat wieder hinzugefügt, geändert und gelöscht werden, und Satzänderungen gelten wieder. Das Audit-Log vermerkt die Wiedereröffnung."
        footer={
          <>
            <Button variant="quiet" onClick={() => setReopening(null)}>
              Abbrechen
            </Button>
            <Button
              variant="danger"
              loading={pending}
              onClick={() => {
                const month = reopening;
                if (!month) return;
                run(() => reopenMonth(slug, month), {
                  success: `${formatMonth(month)} wieder geöffnet.`,
                  onOk: () => setReopening(null),
                });
              }}
            >
              Monat wieder öffnen
            </Button>
          </>
        }
      />
    </>
  );
}
