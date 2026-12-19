"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import type { AsanaConnectorStatus } from "@/server/asana/actions";
import { disconnectCalendar, disconnectOutlook } from "@/server/calendar/actions";
import type { CalendarSettings } from "@/server/calendar/types";
import { disconnectHubSpot, refreshHubSpot, type HubSpotPageStatus } from "@/server/hubspot/actions";
import type { Role } from "@/lib/session";
import { AsanaMark } from "@/ui/AsanaMark";
import { Button, buttonClass } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { HubSpotMark } from "@/ui/HubSpotMark";
import { IconChevronDown } from "@/ui/icons";
import { useToast } from "@/ui/Toast";
import { useRun } from "../_manage/shared";
import styles from "../_manage/manage.module.css";
import { GoogleMark } from "../time/calendar/GoogleMark";
import { OutlookMark } from "../time/calendar/OutlookMark";
import own from "./connectors.module.css";

const NOTICE: Record<string, string> = {
  denied: "HubSpot wurde nicht verbunden.",
  failed: "HubSpot konnte nicht verbunden werden. Bitte versuch es erneut.",
};

const n = (v: number) => v.toLocaleString("de-DE");

type Fact = { title: string; text: string };

function hubSpotDetail(hubspot: HubSpotPageStatus, canManage: boolean): string {
  if (!hubspot.connected) {
    return canManage ? "Firmen und Deals lesen, dann Kunden und Projekte zuordnen." : "Noch nicht verbunden.";
  }
  if (hubspot.needsReconnect) return "Das Konto muss erneut verbunden werden.";
  if (!canManage) return "Nur zum Lesen.";
  const read = `${n(hubspot.companies)} Firmen und ${n(hubspot.deals)} Deals gelesen.`;
  if (hubspot.linkedCompanies === 0 && hubspot.linkedDeals === 0) {
    return `${read} Noch keinem Kunden oder Projekt zugeordnet.`;
  }
  if (hubspot.linkedCompanies >= hubspot.companies && hubspot.linkedDeals >= hubspot.deals) {
    return `${read} Alles ist zugeordnet.`;
  }
  return `${n(hubspot.linkedCompanies)} Kunden und ${n(hubspot.linkedDeals)} Projekte zugeordnet.`;
}

function ConnectorCard({
  id,
  mark,
  title,
  status,
  statusTone,
  detail,
  error,
  facts,
  open,
  onToggle,
  actions,
  disconnect,
}: {
  id: string;
  mark: ReactNode;
  title: string;
  status: string;
  statusTone: "on" | "off" | "warn";
  detail: string;
  error?: string | null;
  facts: Fact[];
  open: boolean;
  onToggle: () => void;
  actions?: ReactNode;
  disconnect?: ReactNode;
}) {
  const panelId = `${id}-details`;
  return (
    <section className={own.card}>
      <div className={own.row}>
        <div className={own.identity}>
          <span className={own.mark} aria-hidden="true">
            {mark}
          </span>
          <div className={own.copy}>
            <div className={own.titleRow}>
              <h3 className={own.name}>{title}</h3>
              <span className={`${own.tag} ${statusTone === "on" ? own.tagOn : ""} ${statusTone === "warn" ? own.tagWarn : ""}`}>{status}</span>
            </div>
            <p className={own.detail}>{detail}</p>
            {error ? <p className={own.error}>{error}</p> : null}
          </div>
        </div>
        {actions || disconnect ? (
          <div className={own.actions}>
            <div className={own.mainActions}>{actions}</div>
            <div className={own.slot}>{disconnect}</div>
          </div>
        ) : null}
      </div>
      <button type="button" className={own.more} aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
        <IconChevronDown />
        {open ? "Weniger" : "Warum verbinden und was es tut"}
      </button>
      {open ? (
        <dl className={own.panel} id={panelId}>
          {facts.map((fact) => (
            <div className={own.fact} key={fact.title}>
              <dt>{fact.title}</dt>
              <dd>{fact.text}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </section>
  );
}

export function ConnectorsScreen({
  slug,
  role,
  calendarEnabled,
  calendar,
  hubspot,
  hubspotError,
  asana,
  asanaError,
  mcpConnections,
  mcpError,
  notice,
}: {
  slug: string;
  role: Role;
  calendarEnabled: boolean;
  calendar: CalendarSettings | null;
  hubspot: HubSpotPageStatus | null;
  hubspotError: string | null;
  asana: AsanaConnectorStatus | null;
  asanaError: string | null;
  mcpConnections: number;
  mcpError: string | null;
  notice: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const { run, pending } = useRun();
  const [confirm, setConfirm] = useState<"google" | "outlook" | "hubspot" | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const canManage = role === "owner" || role === "admin";
  const toggle = (id: string) => setOpen((current) => (current === id ? null : id));

  const googleOff = !calendarEnabled || !calendar || calendar.status === "off";
  const outlookOff = !calendarEnabled || !calendar || calendar.outlookStatus === "off";
  const hubspotNotice = notice && NOTICE[notice] ? NOTICE[notice] : null;

  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <div className={styles.titleBlock}>
          <h1 className={styles.title}>Konnektoren</h1>
          <p className={styles.subtitle}>Zwei Richtungen: LohnLab Zeit in anderen Werkzeugen nutzen, und Dienste in LohnLab Zeit anschließen.</p>
        </div>
      </div>
      <div className={own.bands}>
        <div className={own.band}>
          <div className={own.bandHead}>
            <h2 className={own.bandTitle}>LohnLab Zeit woanders nutzen</h2>
            <p className={own.bandNote}>Das ist der LohnLab Zeit Konnektor. Damit nutzt du deine Zeiten in Claude, ChatGPT, Cursor und anderen KI-Werkzeugen.</p>
          </div>
          <div className={own.list}>
            <ConnectorCard
              id="mcp"
              mark={<img src="/brand/icon.png" alt="" width={18} height={18} decoding="async" />}
              title="LohnLab Zeit"
              status={mcpError ? "Nicht gelesen" : mcpConnections > 0 ? "Verbunden" : "Nicht verbunden"}
              statusTone={mcpError ? "warn" : mcpConnections > 0 ? "on" : "off"}
              detail={
                mcpError
                  ? "Die Verbindungen konnten nicht gelesen werden."
                  : mcpConnections === 0
                    ? "Noch kein KI-Werkzeug verbunden."
                    : mcpConnections === 1
                      ? "1 Verbindung. Zeiten und Projekte in der KI nutzen."
                      : `${n(mcpConnections)} Verbindungen. Zeiten und Projekte in der KI nutzen.`
              }
              error={mcpError}
              facts={[
                { title: "Warum verbinden", text: "Damit du LohnLab Zeit in einem KI-Werkzeug nutzt: Stunden fragen, Zeit erfassen und Projekte finden, ohne die App zu öffnen." },
                { title: "Was die Verbindung tut", text: "Sie handelt in deinem Namen und sieht nur, was du in der App siehst. Du meldest dich einmal im Browser an." },
                { title: "Was sie nicht tut", text: "Sie gibt keinem anderen im Arbeitsbereich Zugriff auf deine Verbindung. Den Zugriff entziehst du jederzeit unter Einrichten." },
                {
                  title: mcpConnections > 0 ? "Was gerade läuft" : "Was du danach tun kannst",
                  text:
                    mcpConnections > 0
                      ? "Die verbundenen Werkzeuge lesen und, wenn du es erlaubt hast, Zeiten schreiben. Unter Einrichten siehst du jede Verbindung und trennst sie."
                      : "Unter Einrichten kopierst du die Serveradresse, wählst dein Werkzeug und meldest dich einmal an.",
                },
              ]}
              open={open === "mcp"}
              onToggle={() => toggle("mcp")}
              actions={
                <Link href={`/w/${slug}/connectors/mcp`} className={buttonClass("primary", "md")}>
                  Einrichten
                </Link>
              }
            />
          </div>
        </div>

        <div className={own.band}>
          <div className={own.bandHead}>
            <h2 className={own.bandTitle}>In LohnLab Zeit anschließen</h2>
            <p className={own.bandNote}>Diese Konnektoren holen Termine, Firmen, Deals und Aufgaben nach LohnLab Zeit. Die App liest sie und schreibt nichts zurück.</p>
          </div>
          <div className={own.groups}>
            <div className={own.group}>
              <h2 className={own.groupTitle}>Kalender</h2>
              <p className={own.groupNote}>Nur für dich. Termine erscheinen auf der Zeitseite als Vorschläge.</p>
              <div className={own.list}>
                <ConnectorCard
                  id="google"
                  mark={<GoogleMark size={18} />}
                  title="Google Kalender"
                  status={googleOff ? "Nicht eingerichtet" : calendar.status === "connected" ? "Verbunden" : calendar.status === "reconnect" ? "Erneut verbinden" : "Nicht verbunden"}
                  statusTone={googleOff ? "off" : calendar.status === "connected" ? "on" : calendar.status === "reconnect" ? "warn" : "off"}
                  detail={
                    googleOff
                      ? "Auf diesem Server noch nicht eingerichtet."
                      : calendar.status === "disconnected"
                        ? "Termine erscheinen auf der Zeitseite als Vorschläge."
                        : calendar.status === "reconnect"
                          ? `${calendar.email ?? "Google-Konto"}. Google teilt die Termine nicht mehr.`
                          : `${calendar.email ?? "Google-Konto"}. Termine erscheinen als Vorschläge.`
                  }
                  facts={[
                    { title: "Warum verbinden", text: "Damit du Termine auf der Zeitseite als Vorschläge siehst und Stunden schneller eintragen kannst." },
                    { title: "Was die App liest", text: "Nur deine eigenen Kalendertermine. Andere Personen im Arbeitsbereich sehen sie nicht." },
                    { title: "Was die App nicht tut", text: "Sie legt keine Termine an, ändert keine und löscht keine." },
                    {
                      title: calendar?.status === "connected" ? "Was gerade läuft" : "Was du danach tun kannst",
                      text:
                        calendar?.status === "connected"
                          ? "Die Termine werden gelesen und auf der Zeitseite vorgeschlagen. Unter Kalender wählst du die Kalender und die Regeln."
                          : "Nach dem Verbinden erscheinen die Termine als Vorschläge. Übernehmen bleibt deine Entscheidung.",
                    },
                  ]}
                  open={open === "google"}
                  onToggle={() => toggle("google")}
                  actions={
                    googleOff ? null : calendar.status === "disconnected" || calendar.status === "reconnect" ? (
                      <a href={`/api/google/calendar/start?w=${encodeURIComponent(slug)}&calendars=1`} className={buttonClass("primary", "md")}>
                        {calendar.status === "reconnect" ? "Erneut verbinden" : "Verbinden"}
                      </a>
                    ) : (
                      <Link href={`/w/${slug}/calendar`} className={buttonClass("secondary", "md")}>
                        Kalender
                      </Link>
                    )
                  }
                  disconnect={
                    !googleOff && calendar.status !== "disconnected" && calendar.status !== "reconnect" ? (
                      <Button variant="dangerQuiet" onClick={() => setConfirm("google")}>
                        Trennen
                      </Button>
                    ) : null
                  }
                />

                <ConnectorCard
                  id="outlook"
                  mark={<OutlookMark size={18} />}
                  title="Outlook Kalender"
                  status={outlookOff ? "Nicht eingerichtet" : calendar.outlookStatus === "connected" ? "Verbunden" : calendar.outlookStatus === "reconnect" ? "Erneut verbinden" : "Nicht verbunden"}
                  statusTone={outlookOff ? "off" : calendar.outlookStatus === "connected" ? "on" : calendar.outlookStatus === "reconnect" ? "warn" : "off"}
                  detail={
                    outlookOff
                      ? "Auf diesem Server noch nicht eingerichtet."
                      : calendar.outlookStatus === "disconnected"
                        ? "Termine erscheinen auf der Zeitseite als Vorschläge."
                        : calendar.outlookStatus === "reconnect"
                          ? `${calendar.outlookEmail ?? "Outlook"}. Outlook teilt die Termine nicht mehr.`
                          : `${calendar.outlookEmail ?? "Outlook"}. Termine erscheinen als Vorschläge.`
                  }
                  facts={[
                    { title: "Warum verbinden", text: "Damit du Outlook-Termine auf der Zeitseite als Vorschläge siehst und Stunden schneller eintragen kannst." },
                    { title: "Was die App liest", text: "Nur deine eigenen Outlook-Termine. Die App fragt nur das Lesen des Kalenders an." },
                    { title: "Was die App nicht tut", text: "Sie legt keine Termine an, ändert keine und löscht keine." },
                    {
                      title: calendar?.outlookStatus === "connected" ? "Was gerade läuft" : "Was du danach tun kannst",
                      text:
                        calendar?.outlookStatus === "connected"
                          ? "Die Termine werden gelesen und auf der Zeitseite vorgeschlagen. Unter Kalender wählst du die Regeln."
                          : "Nach dem Verbinden erscheinen die Termine als Vorschläge. Übernehmen bleibt deine Entscheidung.",
                    },
                  ]}
                  open={open === "outlook"}
                  onToggle={() => toggle("outlook")}
                  actions={
                    outlookOff ? null : calendar.outlookStatus === "disconnected" || calendar.outlookStatus === "reconnect" ? (
                      <a href={`/api/microsoft/calendar/start?w=${encodeURIComponent(slug)}`} className={buttonClass("primary", "md")}>
                        {calendar.outlookStatus === "reconnect" ? "Erneut verbinden" : "Verbinden"}
                      </a>
                    ) : (
                      <Link href={`/w/${slug}/calendar`} className={buttonClass("secondary", "md")}>
                        Kalender
                      </Link>
                    )
                  }
                  disconnect={
                    !outlookOff && calendar.outlookStatus !== "disconnected" && calendar.outlookStatus !== "reconnect" ? (
                      <Button variant="dangerQuiet" onClick={() => setConfirm("outlook")}>
                        Trennen
                      </Button>
                    ) : null
                  }
                />
              </div>
            </div>

            <div className={own.group}>
              <h2 className={own.groupTitle}>Arbeitsbereich</h2>
              <p className={own.groupNote}>Gilt für den ganzen Arbeitsbereich. HubSpot und Asana werden nur gelesen.</p>
              <div className={own.list}>
                <ConnectorCard
                  id="hubspot"
                  mark={<HubSpotMark size={18} />}
                  title="HubSpot"
                  status={
                    !hubspot || !hubspot.enabled
                      ? "Nicht eingerichtet"
                      : hubspot.needsReconnect
                        ? "Erneut verbinden"
                        : hubspot.connected
                          ? "Verbunden"
                          : "Nicht verbunden"
                  }
                  statusTone={!hubspot || !hubspot.enabled || !hubspot.connected ? "off" : hubspot.needsReconnect ? "warn" : "on"}
                  detail={
                    hubspotError || !hubspot
                      ? (hubspotError ?? "HubSpot konnte nicht gelesen werden.")
                      : !hubspot.enabled
                        ? "Auf diesem Server noch nicht eingerichtet."
                        : hubSpotDetail(hubspot, canManage)
                  }
                  error={hubspot?.lastError ?? hubspotNotice}
                  facts={[
                    { title: "Warum verbinden", text: "Damit du Firmen und Deals aus HubSpot findest und daraus Kunden und Projekte in LohnLab Zeit anlegen oder zuordnen kannst." },
                    { title: "Was die App liest", text: "Firmen, Kontakte, Deals und Pipelines des verbundenen HubSpot-Kontos. Das gilt für den ganzen Arbeitsbereich." },
                    { title: "Was die App nicht tut", text: "Sie schreibt nichts nach HubSpot. Stunden bleiben auf den Projekten in LohnLab Zeit." },
                    {
                      title: hubspot?.connected && !hubspot.needsReconnect ? "Was gerade läuft" : "Was du danach tun kannst",
                      text:
                        hubspot?.connected && !hubspot.needsReconnect
                          ? "HubSpot wird gelesen, beim Verbinden, mit Aktualisieren und einmal am Tag. Unter Kunden und Projekte zuordnen suchst du eine Firma oder einen Deal und bestätigst die Zuordnung."
                          : "Nach dem Verbinden liest der Server die Daten. Danach ordnest du Firmen Kunden zu und Deals Projekten. Beim Anlegen kannst du in HubSpot suchen.",
                    },
                  ]}
                  open={open === "hubspot"}
                  onToggle={() => toggle("hubspot")}
                  actions={
                    !hubspot || !hubspot.enabled || !hubspot.connected
                      ? canManage && hubspot?.enabled && !hubspot.connected ? (
                          <a href={`/api/hubspot/start?w=${encodeURIComponent(slug)}`} className={buttonClass("primary", "md")}>
                            Verbinden
                          </a>
                        ) : null
                      : canManage ? (
                          <>
                            {hubspot.needsReconnect ? (
                              <a href={`/api/hubspot/start?w=${encodeURIComponent(slug)}`} className={buttonClass("primary", "md")}>
                                Erneut verbinden
                              </a>
                            ) : (
                              <>
                                <Button
                                  variant="quiet"
                                  loading={pending}
                                  onClick={() =>
                                    run(() => refreshHubSpot(slug), {
                                      onOk: () => {
                                        toast.show({ message: "HubSpot wurde gelesen." });
                                        router.refresh();
                                      },
                                    })
                                  }
                                >
                                  Aktualisieren
                                </Button>
                                <Link href={`/w/${slug}/connectors/hubspot`} className={buttonClass("primary", "md")}>
                                  {hubspot.linkedCompanies >= hubspot.companies && hubspot.linkedDeals >= hubspot.deals && hubspot.companies + hubspot.deals > 0
                                    ? "Zuordnungen ansehen"
                                    : "Kunden und Projekte zuordnen"}
                                </Link>
                              </>
                            )}
                          </>
                        ) : null
                  }
                  disconnect={
                    canManage && hubspot?.connected ? (
                      <Button variant="dangerQuiet" onClick={() => setConfirm("hubspot")}>
                        Trennen
                      </Button>
                    ) : null
                  }
                />

                <ConnectorCard
                  id="asana"
                  mark={<AsanaMark size={18} />}
                  title="Asana"
                  status={!asana || !asana.enabled ? "Nicht eingerichtet" : asana.connected ? "Verbunden" : "Nicht verbunden"}
                  statusTone={!asana || !asana.enabled || !asana.connected ? "off" : "on"}
                  detail={
                    asanaError || !asana
                      ? (asanaError ?? "Asana konnte nicht gelesen werden.")
                      : !asana.enabled
                        ? "Auf diesem Server noch nicht eingerichtet."
                        : !asana.connected
                          ? canManage
                            ? "Projekte und Aufgaben lesen, dann den Zeitprojekten zuordnen."
                            : "Noch nicht verbunden."
                          : canManage
                            ? asana.linkedProjects === 0
                              ? `${asana.workspaceName ?? "Asana"}. Noch kein Projekt zugeordnet.`
                              : `${asana.linkedProjects} ${asana.linkedProjects === 1 ? "Projekt zugeordnet" : "Projekte zugeordnet"}.`
                            : "Nur zum Lesen."
                  }
                  facts={[
                    { title: "Warum verbinden", text: "Damit du Asana-Aufgaben auf Einträgen wählen kannst, Stunden gegen die Schätzung siehst und die Prognose offene Aufgaben nutzt." },
                    { title: "Was die App liest", text: "Die Asana-Projekte, die du zuordnest, mit offenen Aufgaben und Aufgaben der letzten 180 Tage." },
                    { title: "Was die App nicht tut", text: "Sie schreibt nichts nach Asana. Aufgaben, Kommentare und Zeiten dort bleiben unverändert." },
                    {
                      title: asana?.connected ? "Was gerade läuft" : "Was du danach tun kannst",
                      text:
                        asana?.connected
                          ? "Zugeordnete Projekte werden gelesen, wenn jemand die Aufgabenwahl öffnet, und einmal am Tag. Unter Projekte zuordnen verbindest du ein Zeitprojekt mit Asana."
                          : "Nach dem Verbinden ordnest du Zeitprojekte den Asana-Projekten zu. Danach erscheinen deren Aufgaben bei den Einträgen.",
                    },
                  ]}
                  open={open === "asana"}
                  onToggle={() => toggle("asana")}
                  error={asana?.lastError}
                  actions={
                    !asana || !asana.enabled
                      ? null
                      : !asana.connected
                        ? canManage ? (
                            <Link href={`/w/${slug}/settings/integrations`} className={buttonClass("primary", "md")}>
                              Verbinden
                            </Link>
                          ) : null
                        : canManage ? (
                            <>
                              <Link href={`/w/${slug}/settings/integrations`} className={buttonClass("secondary", "md")}>
                                Einstellungen
                              </Link>
                              <Link href={`/w/${slug}/settings/integrations/link-projects`} className={buttonClass("primary", "md")}>
                                Projekte zuordnen
                              </Link>
                            </>
                          ) : null
                  }
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title="Verbindung trennen"
        footer={
          <div className={styles.actions}>
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              Abbrechen
            </Button>
            <Button
              variant="danger"
              loading={pending}
              onClick={() => {
                const which = confirm;
                setConfirm(null);
                if (which === "google") run(() => disconnectCalendar(slug), { onOk: () => router.refresh() });
                if (which === "outlook") run(() => disconnectOutlook(slug), { onOk: () => router.refresh() });
                if (which === "hubspot")
                  run(() => disconnectHubSpot(slug), {
                    onOk: () => {
                      toast.show({ message: "HubSpot ist getrennt. Angelegte Kunden und Projekte bleiben." });
                      router.refresh();
                    },
                  });
              }}
            >
              Trennen
            </Button>
          </div>
        }
      >
        <p className={styles.muted}>
          {confirm === "hubspot"
            ? "Der Zugang, der Zwischenspeicher und die Verknüpfungen werden gelöscht. Kunden und Projekte bleiben."
            : "Die Kalenderverbindung wird getrennt. Bereits erfasste Zeiten bleiben."}
        </p>
      </Dialog>
    </div>
  );
}
