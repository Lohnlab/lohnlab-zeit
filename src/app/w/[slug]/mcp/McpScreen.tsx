"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { createApiToken, revokeApiToken, type ApiTokenRow } from "@/server/usage/actions";
import { baueAnleitung, keyMoeglich, type GeminiVariante } from "@/mcp/anleitungen";
import { WerkzeugLogo } from "@/mcp/WerkzeugLogo";
import { MCP_VERBINDEN_WERKZEUG_IDS, MCP_WERKZEUGE, verbindungsName, werkzeugAusVerbindungsname, type McpWerkzeugId } from "@/mcp/werkzeuge";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { Field } from "@/ui/Field";
import { IconButton } from "@/ui/IconButton";
import { IconBack, IconCheck, IconClients, IconCopy, IconDelete, IconLock, IconNext, IconProjects, IconReports, IconTeam, IconTime } from "@/ui/icons";
import { Select } from "@/ui/Select";
import { useToast } from "@/ui/Toast";
import { Check, FormError, useRun } from "../_manage/shared";
import { accessFor, accessLabel, isConnection, scopesFor, type AccessId, type Role } from "../settings/connect/connect";
import manage from "../_manage/manage.module.css";
import styles from "./mcp.module.css";

const noSubscription = () => () => {};

const FUNKTIONEN = [
  { icon: IconTime, label: "Stunden lesen" },
  { icon: IconTime, label: "Zeit erfassen" },
  { icon: IconProjects, label: "Projekte" },
  { icon: IconReports, label: "Berichte" },
  { icon: IconClients, label: "Kunden" },
] as const;

const FAKTEN = [
  { icon: IconTeam, text: "Die Verbindung handelt in deinem Namen und sieht nur, was du in der App siehst." },
  { icon: IconLock, text: "Du meldest dich einmal im Browser an. Einen Key brauchst du dafür nicht." },
  { icon: IconCheck, text: "Den Zugriff entziehst du jederzeit hier auf dieser Seite." },
] as const;

function when(iso: string | null): string {
  if (!iso) return "noch nicht genutzt";
  return new Date(iso).toLocaleDateString("de-DE", { day: "numeric", month: "short", year: "numeric" });
}

function UrlFeld({ url, onCopy }: { url: string; onCopy: () => void }) {
  return (
    <div className={styles.urlZeile}>
      <code className={styles.url} title={url}>
        {url || "…"}
      </code>
      <Button variant="primary" size="sm" icon={<IconCopy />} onClick={onCopy} disabled={!url}>
        Kopieren
      </Button>
    </div>
  );
}

export function McpScreen({
  slug,
  tokens,
  role: roleName,
  memberId,
}: {
  slug: string;
  tokens: ApiTokenRow[];
  role: string;
  memberId: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const { run, pending } = useRun();
  const role = roleName as Role;
  const origin = useSyncExternalStore(noSubscription, () => window.location.origin, () => "");
  const url = origin ? `${origin}/api/mcp` : "";
  const connections = tokens.filter((t) => isConnection(t.name) && !t.revokedAt && (!t.createdById || t.createdById === memberId));

  const [werkzeug, setWerkzeug] = useState<McpWerkzeugId | null>(null);
  const [variante, setVariante] = useState<GeminiVariante>("cli");
  const [keyWerkzeug, setKeyWerkzeug] = useState<McpWerkzeugId | null>(null);
  const [access, setAccess] = useState<AccessId>("time");
  const [rates, setRates] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ werkzeug: McpWerkzeugId; token: string } | null>(null);
  const [revoking, setRevoking] = useState<ApiTokenRow | null>(null);
  const [funktionenOffen, setFunktionenOffen] = useState(false);

  const anleitung = useMemo(
    () => (werkzeug && url ? baueAnleitung({ werkzeug, variante, serverUrl: url, token: created?.werkzeug === werkzeug ? created.token : null }) : null),
    [werkzeug, variante, url, created],
  );
  const keyAnleitung = created && url ? baueAnleitung({ werkzeug: created.werkzeug, variante, serverUrl: url, token: created.token }) : null;
  const levels = accessFor(role);

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.show({ message: `${what} kopiert.` });
    } catch {
      toast.show({ message: "Kopieren wurde abgelehnt. Markiere den Text und kopiere ihn manuell.", tone: "error" });
    }
  }

  function oeffneAnleitung(id: McpWerkzeugId) {
    setCreated(null);
    setKeyWerkzeug(null);
    setVariante("cli");
    setWerkzeug(id);
  }

  function createKey() {
    if (!keyWerkzeug) return;
    run(() => createApiToken(slug, verbindungsName(keyWerkzeug), scopesFor(access, role, rates)), {
      onError: setError,
      onOk: (r) => {
        setError(null);
        setCreated({ werkzeug: keyWerkzeug, token: r.token });
        setWerkzeug(keyWerkzeug);
        setKeyWerkzeug(null);
        router.refresh();
      },
    });
  }

  return (
    <div className={styles.page}>
      <Link href={`/w/${slug}/connectors`} className={manage.back}>
        <IconBack size={14} />
        Konnektoren
      </Link>
      <header className={styles.head}>
        <h1 className={styles.title}>LohnLab Zeit woanders nutzen</h1>
        <p className={styles.lead}>Verbinde Claude, ChatGPT, Gemini, Langdock, Cursor oder ein anderes KI-Werkzeug mit LohnLab Zeit.</p>
      </header>

      <section className={styles.karte}>
        <div>
          <h2 className={styles.heroTitel}>Nutze jetzt den LohnLab Zeit MCP.</h2>
          <p className={styles.heroText}>Kopiere die Serveradresse und füge sie in deinem KI-Werkzeug ein. Danach meldest du dich einmal hier an und erlaubst den Zugriff.</p>
        </div>
        <UrlFeld url={url} onCopy={() => copy(url, "Adresse")} />
        <div className={styles.chips}>
          {FUNKTIONEN.map((f) => (
            <span key={f.label} className={styles.chip}>
              <f.icon />
              {f.label}
            </span>
          ))}
          <button type="button" className={styles.chip} onClick={() => setFunktionenOffen(true)}>
            Alle Funktionen
          </button>
        </div>
        <ul className={styles.fakten}>
          {FAKTEN.map((f) => (
            <li key={f.text} className={styles.fakt}>
              <f.icon />
              <span>{f.text}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.karte}>
        <p className={styles.eyebrow}>Anleitung für dein Werkzeug</p>
        <div className={styles.kacheln}>
          {MCP_VERBINDEN_WERKZEUG_IDS.map((id) => (
            <button key={id} type="button" className={styles.kachel} onClick={() => oeffneAnleitung(id)}>
              <WerkzeugLogo werkzeug={id} groesse="sm" />
              <span className={styles.kachelName}>{MCP_WERKZEUGE[id].name}</span>
              <IconNext className={styles.kachelPfeil} />
            </button>
          ))}
        </div>
      </section>

      <section className={styles.karte}>
        <div className={styles.listeKopf}>
          <p className={styles.eyebrow}>Deine Verbindungen</p>
          <Button variant="quiet" size="sm" onClick={() => setKeyWerkzeug("other")}>
            Key erstellen
          </Button>
        </div>
        {connections.length === 0 ? (
          <p className={styles.leer}>Noch nichts verbunden. Nach der Anmeldung in deinem Werkzeug erscheint es hier.</p>
        ) : (
          <ul className={styles.liste}>
            {connections.map((t) => {
              const id = werkzeugAusVerbindungsname(t.name);
              return (
                <li key={t.id} className={styles.zeile}>
                  <WerkzeugLogo werkzeug={id} groesse="sm" />
                  <div className={styles.zeileText}>
                    <p className={styles.zeileName}>{t.name}</p>
                    <p className={styles.zeileMeta}>
                      {accessLabel(t.scopes)} · zuletzt {when(t.lastUsedAt)}
                    </p>
                  </div>
                  <IconButton label={`${t.name} trennen`} icon={<IconDelete />} size="sm" onClick={() => setRevoking(t)} />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {werkzeug && anleitung ? (
        <Dialog
          open
          onClose={() => {
            setWerkzeug(null);
            setCreated(null);
          }}
          title={anleitung.titel}
          description={anleitung.einleitung}
          width="lg"
          scroll
          footer={
            <>
              {keyMoeglich(werkzeug) && !created ? (
                <Button
                  variant="quiet"
                  onClick={() => {
                    setKeyWerkzeug(werkzeug);
                    setWerkzeug(null);
                  }}
                >
                  Anmeldung klappt nicht
                </Button>
              ) : null}
              <Button
                variant="primary"
                onClick={() => {
                  setWerkzeug(null);
                  setCreated(null);
                }}
              >
                Fertig
              </Button>
            </>
          }
        >
          <div className={styles.dialogForm}>
            <div className={styles.feld}>
              <span className={styles.feldLabel}>MCP-Server-URL</span>
              <UrlFeld url={url} onCopy={() => copy(url, "Adresse")} />
            </div>
            {anleitung.hatVarianten ? (
              <div className={styles.varianten} role="tablist" aria-label="Variante">
                {(
                  [
                    { id: "cli" as const, label: "Gemini CLI" },
                    { id: "app" as const, label: "Gemini-App" },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    role="tab"
                    aria-selected={variante === option.id}
                    className={`${styles.variante} ${variante === option.id ? styles.varianteAktiv : ""}`}
                    onClick={() => setVariante(option.id)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            ) : null}
            {anleitung.hinweis ? <p className={anleitung.hinweisArt === "warnung" ? styles.warnung : styles.hinweis}>{anleitung.hinweis}</p> : null}
            <ol className={styles.schritte}>
              {anleitung.schritte.map((schritt) => (
                <li key={schritt.titel} className={styles.schritt}>
                  <p className={styles.schrittTitel}>{schritt.titel}</p>
                  {schritt.pfad ? (
                    <p className={styles.pfad}>
                      {schritt.pfad.map((teil) => (
                        <span key={teil}>{teil}</span>
                      ))}
                    </p>
                  ) : null}
                  {schritt.text ? <p>{schritt.text}</p> : null}
                  {schritt.felder?.map((f) => (
                    <FeldZeile key={f.label} feld={f} onCopy={copy} />
                  ))}
                  {schritt.code ? (
                    <div className={styles.feldWert}>
                      <pre className={styles.code}>{schritt.code}</pre>
                      <IconButton label="Befehl kopieren" icon={<IconCopy />} onClick={() => copy(schritt.code ?? "", "Befehl")} />
                    </div>
                  ) : null}
                  {schritt.aktion ? (
                    <div>
                      <a href={schritt.aktion.href} className={styles.chip} target={schritt.aktion.href.startsWith("http") || schritt.aktion.href.startsWith("/") ? "_blank" : undefined} rel="noopener">
                        {schritt.aktion.label}
                      </a>
                    </div>
                  ) : null}
                  {schritt.hinweis ? <p className={styles.hinweis}>{schritt.hinweis}</p> : null}
                </li>
              ))}
            </ol>
          </div>
        </Dialog>
      ) : null}

      {keyWerkzeug ? (
        <Dialog
          open
          onClose={() => setKeyWerkzeug(null)}
          title="Key erstellen"
          description="Nur wenn die Anmeldung in deinem Werkzeug nicht klappt. Der Key wird einmal angezeigt."
          width="md"
          footer={
            <>
              <Button variant="quiet" onClick={() => setKeyWerkzeug(null)}>
                Abbrechen
              </Button>
              <Button variant="primary" onClick={createKey} loading={pending}>
                Key erstellen
              </Button>
            </>
          }
        >
          <div className={styles.dialogForm}>
            <Field label="Werkzeug">
              <Select
                aria-label="Werkzeug"
                value={keyWerkzeug}
                options={MCP_VERBINDEN_WERKZEUG_IDS.filter((id) => keyMoeglich(id) || id === keyWerkzeug).map((id) => ({ value: id, label: MCP_WERKZEUGE[id].name }))}
                onChange={(e) => setKeyWerkzeug(e.target.value as McpWerkzeugId)}
              />
            </Field>
            <Field label="Zugriff" hint="Keine Verbindung liest Kosten, Marge oder Kostensätze.">
              <Select aria-label="Zugriff" value={access} options={levels.map((a) => ({ value: a.id, label: a.label }))} onChange={(e) => setAccess(e.target.value as AccessId)} />
            </Field>
            <Check label="Abrechnungssätze und Gebühren einbeziehen" hint="Fügt Abrechnungssätze und Beträge hinzu, soweit deine Rolle sie in der App sieht." checked={rates} onChange={setRates} />
            <FormError error={error} />
          </div>
        </Dialog>
      ) : null}

      {created && keyAnleitung && !werkzeug ? (
        <Dialog
          open
          onClose={() => setCreated(null)}
          title={keyAnleitung.titel}
          description="Kopiere den Key jetzt. Er wird nicht erneut angezeigt."
          width="lg"
          scroll
          footer={
            <Button variant="primary" onClick={() => setCreated(null)}>
              Fertig
            </Button>
          }
        >
          <AnleitungInhalt anleitung={keyAnleitung} url={url} variante={variante} onVariante={setVariante} onCopy={copy} />
        </Dialog>
      ) : null}

      {revoking ? (
        <Dialog
          open
          onClose={() => setRevoking(null)}
          title={`${revoking.name} trennen?`}
          description="Das Werkzeug wird ab jetzt abgelehnt. Um es erneut zu verbinden, meldest du dich dort wieder an."
          width="sm"
          footer={
            <>
              <Button variant="quiet" onClick={() => setRevoking(null)}>
                Abbrechen
              </Button>
              <Button
                variant="danger"
                loading={pending}
                onClick={() =>
                  run(() => revokeApiToken(slug, revoking.id), {
                    success: `${revoking.name} getrennt.`,
                    onOk: () => {
                      setRevoking(null);
                      router.refresh();
                    },
                  })
                }
              >
                Trennen
              </Button>
            </>
          }
        />
      ) : null}

      {funktionenOffen ? (
        <Dialog
          open
          onClose={() => setFunktionenOffen(false)}
          title="Was die KI darf"
          description="Eine Verbindung liest und ändert nur das, was du in LohnLab Zeit darfst."
          width="md"
          footer={
            <Button variant="primary" onClick={() => setFunktionenOffen(false)}>
              Fertig
            </Button>
          }
        >
          <ul className={styles.fakten}>
            <li className={styles.fakt}>Stunden, Projekte, Kunden, Aufgaben und Berichte lesen.</li>
            <li className={styles.fakt}>Zeit erfassen, ändern und Timer starten, wenn du das beim Verbinden erlaubst.</li>
            <li className={styles.fakt}>Projekte, Kunden und Personen ändern, soweit deine Rolle das in der App darf.</li>
            <li className={styles.fakt}>Kosten, Marge und Kostensätze bleiben unsichtbar.</li>
          </ul>
        </Dialog>
      ) : null}
    </div>
  );
}

function FeldZeile({ feld, onCopy }: { feld: { label: string; wert: string; kopierbar: boolean; mono: boolean }; onCopy: (text: string, what: string) => void }) {
  return (
    <div className={styles.feld}>
      <span className={styles.feldLabel}>{feld.label}</span>
      <div className={styles.feldWert}>
        <span className={feld.mono ? styles.url : undefined}>{feld.wert}</span>
        {feld.kopierbar ? <IconButton label={`${feld.label} kopieren`} icon={<IconCopy />} size="sm" onClick={() => onCopy(feld.wert, feld.label)} /> : null}
      </div>
    </div>
  );
}

function AnleitungInhalt({
  anleitung,
  url,
  variante,
  onVariante,
  onCopy,
}: {
  anleitung: ReturnType<typeof baueAnleitung>;
  url: string;
  variante: GeminiVariante;
  onVariante: (v: GeminiVariante) => void;
  onCopy: (text: string, what: string) => void;
}): ReactNode {
  return (
    <div className={styles.dialogForm}>
      <div className={styles.feld}>
        <span className={styles.feldLabel}>MCP-Server-URL</span>
        <UrlFeld url={url} onCopy={() => onCopy(url, "Adresse")} />
      </div>
      {anleitung.hatVarianten ? (
        <div className={styles.varianten} role="tablist" aria-label="Variante">
          {(
            [
              { id: "cli" as const, label: "Gemini CLI" },
              { id: "app" as const, label: "Gemini-App" },
            ] as const
          ).map((option) => (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={variante === option.id}
              className={`${styles.variante} ${variante === option.id ? styles.varianteAktiv : ""}`}
              onClick={() => onVariante(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
      ) : null}
      <ol className={styles.schritte}>
        {anleitung.schritte.map((schritt) => (
          <li key={schritt.titel} className={styles.schritt}>
            <p className={styles.schrittTitel}>{schritt.titel}</p>
            {schritt.text ? <p>{schritt.text}</p> : null}
            {schritt.felder?.map((f) => (
              <FeldZeile key={f.label} feld={f} onCopy={onCopy} />
            ))}
            {schritt.code ? <pre className={styles.code}>{schritt.code}</pre> : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
