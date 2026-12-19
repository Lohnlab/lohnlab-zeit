import type { McpWerkzeugId } from "./werkzeuge";

export const MCP_SERVER_NAME = "LohnLab Zeit";
const SERVER_KEY = "lohnlab-zeit";

export const MCP_BEISPIELFRAGE = "Zeig mir die Stunden und Notizen für einen Kunden im letzten Monat.";

export type AnleitungFeld = {
  label: string;
  wert: string;
  kopierbar: boolean;
  mono: boolean;
};

export type AnleitungSchritt = {
  titel: string;
  pfad?: string[];
  text?: string;
  felder?: AnleitungFeld[];
  code?: string;
  aktion?: { label: string; href: string };
  hinweis?: string;
};

export type Anleitung = {
  titel: string;
  einleitung: string;
  hinweis?: string;
  hinweisArt?: "info" | "warnung";
  hatVarianten: boolean;
  schritte: AnleitungSchritt[];
};

export type GeminiVariante = "cli" | "app";

export type AnleitungEingabe = {
  werkzeug: McpWerkzeugId;
  variante: GeminiVariante;
  serverUrl: string;
  /** Nur wenn die Anmeldung nicht klappt und ein Token schon erzeugt wurde. */
  token?: string | null;
};

function feld(label: string, wert: string, optionen: { kopierbar?: boolean; mono?: boolean } = {}): AnleitungFeld {
  return { label, wert, kopierbar: optionen.kopierbar ?? false, mono: optionen.mono ?? false };
}

function baueAusprobieren(): AnleitungSchritt {
  return {
    titel: "Ausprobieren",
    text: "Stell der KI eine Frage zu deinen Stunden. Kommt eine Antwort mit deinen Zeiten zurück, ist alles verbunden.",
    felder: [feld("Beispielfrage", MCP_BEISPIELFRAGE, { kopierbar: true })],
  };
}

const ANMELDEN = `Bei ${MCP_SERVER_NAME} anmelden`;
const ZUGRIFF_ENTZIEHEN = "Den Zugriff entziehst du jederzeit unter Konnektoren im Menü.";

/** Link, der Cursor öffnet und LohnLab Zeit als MCP-Server vorschlägt. */
export function baueCursorDeeplink(serverUrl: string): string {
  const konfiguration = btoa(JSON.stringify({ url: serverUrl }));
  return `cursor://anysphere.cursor-deeplink/mcp/install?name=${SERVER_KEY}&config=${encodeURIComponent(konfiguration)}`;
}

/** Link, der VS Code öffnet und LohnLab Zeit als MCP-Server vorschlägt. */
export function baueVsCodeDeeplink(serverUrl: string): string {
  return `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: SERVER_KEY, type: "http", url: serverUrl }))}`;
}

function tokenHeader(token: string): string {
  return `Bearer ${token}`;
}

function baueLangdock(serverUrl: string): Anleitung {
  return {
    titel: "In Langdock verbinden",
    einleitung: `Du trägst die URL ein und meldest dich einmal bei ${MCP_SERVER_NAME} an. Einen Key brauchst du nicht.`,
    hinweis: "Du brauchst in Langdock die Berechtigung, Integrationen zu erstellen. Frag sonst deinen Langdock-Administrator.",
    hinweisArt: "info",
    hatVarianten: false,
    schritte: [
      {
        titel: "Integration erstellen",
        pfad: ["Plugins", "Erstellen", "Integration"],
        text: "Klicke im Menü links auf Plugins. Oben rechts öffnest du Erstellen und wählst im Dropdown Integration.",
      },
      {
        titel: "MCP-Server verbinden",
        text: "Wähle als Typ MCP Server verbinden. Trag die URL ein und wähle als Authentifizierungsmethode OAuth 2.0 (dynamische Client-Registrierung). Klicke danach auf Erstellen und verbinden. Fragt Langdock nach einem Symbol, öffne es über den Link unten und speichere das Bild.",
        aktion: { label: "Symbol öffnen", href: "/brand/icon.png" },
        felder: [feld("Server URL", serverUrl, { kopierbar: true, mono: true }), feld("Authentifizierungsmethode", "OAuth 2.0 (dynamische Client-Registrierung)")],
      },
      {
        titel: "Verbindung hinzufügen",
        text: `Du landest auf der Seite der neuen Integration. Klicke in Schritt 4 (Verbindung) auf Verbindung hinzufügen. Du wirst zu ${MCP_SERVER_NAME} weitergeleitet. Melde dich an und bestätige den Zugriff. Danach bist du wieder in Langdock.`,
        hinweis: ZUGRIFF_ENTZIEHEN,
      },
      {
        titel: "Alle Werkzeuge auswählen und speichern",
        text: "Klicke in Schritt 5 auf Server-Funktionen auflisten. Setze dann die Checkbox Alle auswählen, damit Langdock nicht bei jeder Aktion einzeln nachfragt. Klicke oben rechts auf Speichern.",
        hinweis: "Kommen in LohnLab Zeit neue Funktionen dazu, klicke später noch einmal auf Server-Funktionen auflisten und speichere erneut.",
      },
      baueAusprobieren(),
    ],
  };
}

function baueGemini(variante: GeminiVariante, serverUrl: string, token?: string | null): Anleitung {
  if (variante === "app") {
    return {
      titel: "In der Gemini-App verbinden",
      einleitung: `Du trägst die URL ein und meldest dich einmal bei ${MCP_SERVER_NAME} an.`,
      hinweis: "Eigene Apps gibt es in der Gemini-App derzeit nur für private Google-Konten in den USA. Mit einem Arbeitskonto nutzt du die Gemini CLI.",
      hinweisArt: "warnung",
      hatVarianten: true,
      schritte: [
        {
          titel: "Eigene App hinzufügen",
          pfad: ["Einstellungen", "Verbundene Apps", "Eigene App hinzufügen"],
          text: `Nur auf gemini.google.com im Browser. Danach steht ${MCP_SERVER_NAME} auch in der Gemini-App auf dem Handy bereit.`,
        },
        { titel: "URL eintragen", felder: [feld("MCP-Server-URL", serverUrl, { kopierbar: true, mono: true })] },
        {
          titel: ANMELDEN,
          text: `Klicke auf Weiter und bestätige den Zugriff in der ${MCP_SERVER_NAME}-Anmeldung. Die Gemini-Aktivität muss dafür eingeschaltet sein.`,
        },
        baueAusprobieren(),
      ],
    };
  }
  if (token) {
    return {
      titel: "In der Gemini CLI mit Key verbinden",
      einleitung: "Die Anmeldung hat nicht geklappt. Dieser Befehl sendet den Key im Header.",
      hatVarianten: true,
      schritte: [
        {
          titel: "Server hinzufügen",
          text: "Führe diesen Befehl im Terminal aus:",
          code: `gemini mcp add --transport http ${SERVER_KEY} ${serverUrl} --header "Authorization: ${tokenHeader(token)}"`,
        },
        baueAusprobieren(),
      ],
    };
  }
  return {
    titel: "In der Gemini CLI verbinden",
    einleitung: `Du fügst den Server mit einem Befehl hinzu und meldest dich einmal bei ${MCP_SERVER_NAME} an.`,
    hatVarianten: true,
    schritte: [
      {
        titel: "Server hinzufügen",
        text: "Führe diesen Befehl im Terminal aus:",
        code: `gemini mcp add --transport http ${SERVER_KEY} ${serverUrl}`,
        hinweis: "Ohne --transport http nutzt die CLI den falschen Verbindungstyp.",
      },
      {
        titel: ANMELDEN,
        text: `Starte gemini und gib diesen Befehl ein. Der Browser öffnet die ${MCP_SERVER_NAME}-Anmeldung. Bestätige dort den Zugriff.`,
        code: `/mcp auth ${SERVER_KEY}`,
      },
      baueAusprobieren(),
    ],
  };
}

function mitKey(werkzeug: McpWerkzeugId, serverUrl: string, token: string): Anleitung {
  const header = tokenHeader(token);
  const json = (value: unknown) => JSON.stringify(value, null, 2);
  switch (werkzeug) {
    case "code":
      return {
        titel: "In Claude Code mit Key verbinden",
        einleitung: "Die Anmeldung hat nicht geklappt. Dieser Befehl sendet den Key im Header.",
        hatVarianten: false,
        schritte: [
          {
            titel: "Server hinzufügen",
            text: "Führe diesen Befehl im Terminal aus. Der Key steht nur jetzt in der Anzeige.",
            code: `claude mcp add --transport http --scope user ${SERVER_KEY} ${serverUrl} --header "Authorization: ${header}"`,
          },
          baueAusprobieren(),
        ],
      };
    case "cursor":
      return {
        titel: "In Cursor mit Key verbinden",
        einleitung: "Die Anmeldung hat nicht geklappt. Trag diesen Block mit dem Key ein.",
        hatVarianten: false,
        schritte: [
          {
            titel: "Einstellungen eintragen",
            pfad: ["Cursor Settings", "MCP"],
            text: `Füge diesen Block in ~/.cursor/mcp.json ein. Gibt es schon andere Server, ergänze nur „${SERVER_KEY}“.`,
            code: json({ mcpServers: { [SERVER_KEY]: { url: serverUrl, headers: { Authorization: header } } } }),
          },
          baueAusprobieren(),
        ],
      };
    case "gemini":
      return baueGemini("cli", serverUrl, token);
    default:
      return {
        titel: "Mit Key verbinden",
        einleitung: "Die Anmeldung hat nicht geklappt. Das Werkzeug sendet den Key als Header. Der Key wird nur einmal angezeigt.",
        hatVarianten: false,
        schritte: [
          {
            titel: "Adresse und Header eintragen",
            felder: [feld("MCP-Server-URL", serverUrl, { kopierbar: true, mono: true }), feld("Authorization", header, { kopierbar: true, mono: true })],
            code:
              werkzeug === "other"
                ? json({ servers: { [SERVER_KEY]: { type: "http", url: serverUrl, headers: { Authorization: header } } } })
                : undefined,
          },
          baueAusprobieren(),
        ],
      };
  }
}

export function baueAnleitung({ werkzeug, variante, serverUrl, token }: AnleitungEingabe): Anleitung {
  if (token) return mitKey(werkzeug, serverUrl, token);
  const name = feld("Name", MCP_SERVER_NAME, { kopierbar: true });

  switch (werkzeug) {
    case "claude":
      return {
        titel: "In Claude verbinden",
        einleitung: `Du trägst die URL ein und meldest dich einmal bei ${MCP_SERVER_NAME} an.`,
        hatVarianten: false,
        schritte: [
          {
            titel: "Connector hinzufügen",
            pfad: ["Customize", "Connectors", "Add custom connector"],
            text: "Funktioniert in claude.ai und der Desktop-App. Bei Team und Enterprise richtet das der Owner der Organisation ein.",
          },
          {
            titel: "Name und URL eintragen",
            felder: [name, feld("Remote-MCP-Server-URL", serverUrl, { kopierbar: true, mono: true })],
          },
          {
            titel: ANMELDEN,
            text: "Unter Sign-in method wähle OAuth, dann Automatic registration (DCR). Klicke auf Add, dann auf Connect. LohnLab Zeit öffnet sich: wähle den Zugriff und klicke auf Allow.",
            hinweis: ZUGRIFF_ENTZIEHEN,
          },
          baueAusprobieren(),
        ],
      };
    case "chatgpt":
      return {
        titel: "In ChatGPT verbinden",
        einleitung: `Du trägst die URL ein und meldest dich einmal bei ${MCP_SERVER_NAME} an.`,
        hinweis: "Nur im Web und mit einem kostenpflichtigen Plan. In Business- und Enterprise-Workspaces muss ein Admin eigene Apps erlauben.",
        hinweisArt: "warnung",
        hatVarianten: false,
        schritte: [
          {
            titel: "Entwicklermodus einschalten",
            pfad: ["Einstellungen", "Apps", "Erweiterte Einstellungen", "Entwicklermodus"],
            text: "Findest du ihn dort nicht, schau unter Einstellungen, Sicherheit und Anmeldung.",
          },
          {
            titel: "App erstellen",
            pfad: ["Einstellungen", "Apps", "App erstellen"],
            felder: [
              name,
              feld("Beschreibung", "Stunden, Projekte und Berichte in LohnLab Zeit lesen und Zeit erfassen", { kopierbar: true }),
              feld("MCP-Server-URL", serverUrl, { kopierbar: true, mono: true }),
              feld("Authentifizierung", "OAuth"),
            ],
          },
          {
            titel: "Hinweis bestätigen und anmelden",
            text: `Setze den Haken beim Sicherheitshinweis, klicke auf Erstellen und melde dich bei ${MCP_SERVER_NAME} an.`,
          },
          {
            titel: "Im Chat auswählen",
            text: `Wähle ${MCP_SERVER_NAME} im Chat über das Plus-Menü aus. Apps aus dem Entwicklermodus wählst du pro Unterhaltung.`,
          },
          baueAusprobieren(),
        ],
      };
    case "gemini":
      return baueGemini(variante, serverUrl);
    case "langdock":
      return baueLangdock(serverUrl);
    case "cursor":
      return {
        titel: "In Cursor verbinden",
        einleitung: `Du trägst die URL ein und meldest dich einmal bei ${MCP_SERVER_NAME} an.`,
        hatVarianten: false,
        schritte: [
          {
            titel: "Server hinzufügen",
            text: `Der Link öffnet Cursor und schlägt ${MCP_SERVER_NAME} als MCP-Server vor. Bestätige mit Installieren.`,
            aktion: { label: "In Cursor öffnen", href: baueCursorDeeplink(serverUrl) },
          },
          {
            titel: "Oder von Hand eintragen",
            pfad: ["Cursor Settings", "MCP", "Add new MCP server"],
            text: `Füge diesen Block in ~/.cursor/mcp.json ein. Gibt es schon andere Server, ergänze nur „${SERVER_KEY}“.`,
            code: `{\n  "mcpServers": {\n    "${SERVER_KEY}": {\n      "url": "${serverUrl}"\n    }\n  }\n}`,
          },
          {
            titel: ANMELDEN,
            text: `Klicke in den MCP-Einstellungen neben ${SERVER_KEY} auf Connect und bestätige den Zugriff in der ${MCP_SERVER_NAME}-Anmeldung.`,
          },
          baueAusprobieren(),
        ],
      };
    case "muse":
      return {
        titel: "In Muse (Meta) verbinden",
        einleitung: `Du trägst die URL als eigenes Werkzeug ein und meldest dich einmal bei ${MCP_SERVER_NAME} an.`,
        hinweis: "Muse ist Metas Agent. Die genaue Stelle in den Einstellungen kann sich noch ändern. Das Prinzip bleibt: eigenes Werkzeug mit dieser URL hinzufügen.",
        hinweisArt: "info",
        hatVarianten: false,
        schritte: [
          {
            titel: "Werkzeug hinzufügen",
            pfad: ["Einstellungen", "Werkzeuge", "Werkzeug hinzufügen"],
            text: "Öffne Muse auf agent.meta.ai und füge ein eigenes Werkzeug (Custom Tool oder MCP-Server) hinzu.",
          },
          { titel: "Name und URL eintragen", felder: [name, feld("MCP-Server-URL", serverUrl, { kopierbar: true, mono: true })] },
          {
            titel: ANMELDEN,
            text: `Klicke auf Verbinden. Es öffnet sich die ${MCP_SERVER_NAME}-Anmeldung. Bestätige dort den Zugriff.`,
            hinweis: ZUGRIFF_ENTZIEHEN,
          },
          baueAusprobieren(),
        ],
      };
    case "code":
      return {
        titel: "In Claude Code verbinden",
        einleitung: `Du fügst den Server mit einem Befehl hinzu und meldest dich einmal bei ${MCP_SERVER_NAME} an.`,
        hatVarianten: false,
        schritte: [
          { titel: "Server hinzufügen", text: "Führe diesen Befehl im Terminal aus:", code: `claude mcp add --transport http ${SERVER_KEY} ${serverUrl}` },
          {
            titel: ANMELDEN,
            text: `Starte claude, gib /mcp ein und wähle ${SERVER_KEY}. Der Browser öffnet die ${MCP_SERVER_NAME}-Anmeldung. Bestätige dort den Zugriff.`,
          },
          { titel: "Verbindung prüfen", code: "claude mcp list", text: `${MCP_SERVER_NAME} sollte als verbunden erscheinen.` },
          baueAusprobieren(),
        ],
      };
    default:
      return {
        titel: "In einem anderen Werkzeug verbinden",
        einleitung: "Jedes Werkzeug, das Remote-MCP über Streamable HTTP und Anmeldung per OAuth unterstützt, funktioniert mit diesen Angaben. VS Code verbindest du mit dem Link unten.",
        hinweisArt: "info",
        hatVarianten: false,
        schritte: [
          {
            titel: "Verbindungsdaten eintragen",
            felder: [
              feld("MCP-Server-URL", serverUrl, { kopierbar: true, mono: true }),
              feld("Transport", "Streamable HTTP"),
              feld("Authentifizierung", "OAuth mit dynamischer Registrierung"),
            ],
            aktion: { label: "In VS Code öffnen", href: baueVsCodeDeeplink(serverUrl) },
          },
          {
            titel: ANMELDEN,
            text: `Starte die Verbindung im Werkzeug. Es öffnet sich die ${MCP_SERVER_NAME}-Anmeldung. Bestätige dort den Zugriff.`,
          },
          baueAusprobieren(),
        ],
      };
  }
}

/** Ob dieses Werkzeug einen Key-Ausweg anbietet, wenn die Anmeldung nicht klappt. */
export function keyMoeglich(werkzeug: McpWerkzeugId): boolean {
  return werkzeug !== "claude" && werkzeug !== "chatgpt";
}
