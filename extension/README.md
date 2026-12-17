# LohnLab Zeit: Chrome-Extension

Manifest-V3-Timer für Projektzeiten. Start/Stop über die Harvest-API (`/api/v2`), Daten erscheinen in der App und sind über den bestehenden MCP lesbar.

## Laden (Entwicklung)

1. In Chrome: `chrome://extensions` → Entwicklermodus → **Entpackte Erweiterung laden** → Ordner `extension/` wählen.
2. In LohnLab Zeit: **Einstellungen** → **API-Tokens** → Token mit `reports:read` und `time:write` anlegen. Konto-ID notieren.
3. Extension öffnen → Zahnrad → App-URL (z. B. `https://zeit-ef8q.onrender.com` oder `http://localhost:3003`), Konto-ID, Token speichern.

## Nutzung

- Aktive Tab-Domain und Titel stehen oben.
- Projekt und Aufgabe wählen → **Start**. Notiz ist vorausgefüllt.
- **Regel speichern**: Domain → Projekt/Aufgabe für den nächsten Besuch.
- Läuft ein Timer: großes **Stoppen**, Badge in der Toolbar.

## Datenschutz

Die Extension liest nur URL und Seitentitel des aktiven Tabs für die Notiz und Domain-Regeln. Kein Seiteninhalt, keine Screenshots.

## CORS

Aufrufe laufen aus dem Extension-Kontext mit `host_permissions`. Zusätzlich erlaubt `/api/v2` Origin `chrome-extension://…` (OPTIONS + CORS-Header), falls ein Preflight nötig wird.

## Erkennung in der Web-App

Ein Content-Script setzt auf LohnLab-Zeit-Origins das Attribut `data-lohnlab-zeit-extension` und feuert das Event `lohnlab-zeit-extension`. Die App zeigt nach ca. drei Minuten Nutzung einen Hinweis, wenn die Extension fehlt. Mit installierter Extension bleibt der Hinweis aus.

## Chrome Web Store

1. [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) mit Google-Konto (einmalig ca. 5 USD Registrierung).
2. Extension als ZIP packen (Inhalt von `extension/`, nicht den äußeren Repo-Ordner). Beispiel:
   ```sh
   cd extension && zip -r ../lohnlab-zeit-extension.zip . -x '*.DS_Store'
   ```
3. Neues Item anlegen: ZIP hochladen, Name „LohnLab Zeit“, Kurz- und Langbeschreibung auf Deutsch, Kategorie Produktivität.
4. Datenschutz: `https://lohnlab.de/datenschutz` (Single Purpose: Timer und Domain-Regeln für LohnLab Zeit; nur Tab-URL/Titel).
5. Screenshots (1280×800 oder 640×400), Icon 128×128.
6. Host-Berechtigungen begründen (API der Zeit-App, aktive Tab-URL für Notiz/Regeln).
7. Zur Prüfung einreichen. Review oft 1–3 Werktage (manchmal länger).
8. Nach Veröffentlichung die Store-URL in Render als Env setzen:
   `NEXT_PUBLIC_CHROME_EXTENSION_STORE_URL=https://chromewebstore.google.com/detail/…`
   Dann zeigt der In-App-Hinweis den Store-Link statt GitHub.

Unveröffentlicht bleibt der Hinweis auf dieses README / den GitHub-Ordner.
