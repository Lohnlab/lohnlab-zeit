# LohnLab Zeit: Chrome-Extension

Manifest-V3-Timer **und** automatische Browser-Aktivitätserfassung für Projektzeiten. Segmente (aktiver Tab, Idle, Fokus) werden an die App gesendet und erscheinen unter Zeit als „Aus dem Browser“, inkl. optionaler KI-Zusammenfassung.

Technische Referenz: [`docs/research/activity-tracking-technologies.md`](../docs/research/activity-tracking-technologies.md).

## Laden (Entwicklung)

1. In Chrome: `chrome://extensions` → Entwicklermodus → **Entpackte Erweiterung laden** → Ordner `extension/` wählen.
2. Extension öffnen → **Mit LohnLab Zeit anmelden**. Die Connect-Seite der App öffnet sich. Nach der Anmeldung **Erweiterung verbinden**.
3. Für eine lokale App die App-URL in den Einstellungen auf die lokale Adresse setzen, zum Beispiel `http://localhost:3003`.
4. Fallback, falls die Anmeldung nicht klappt: **Anmeldung klappt nicht**, dann Token mit `reports:read` und `time:write` sowie Konto-ID eintragen.

## Nutzung

### Timer (wie bisher)

- Aktive Tab-Domain und Titel stehen oben.
- Projekt und Aufgabe wählen → **Start**. Notiz ist vorausgefüllt.
- **Regel speichern**: Domain → Projekt/Aufgabe für den nächsten Besuch.
- Läuft ein Timer: großes **Stoppen**, Badge in der Toolbar.

### Automatische Erfassung

- Im Hintergrund: aktiver http(s)-Tab, Fensterfokus, Idle/Sperre.
- Zustände in Statusleiste und Badge: Erfasst, Idle, Pause, Nicht fokussiert, Fehler.
- Segmente landen in einer Sync-Warteschlange und gehen an `POST /api/activity/segments`.
- In der App (eigener Time-Screen): Block **Aus dem Browser**, Übernehmen / Anpassen / Verwerfen, **Mit KI zusammenfassen**.
- Pause in der Statusleiste stoppt die Erfassung, nicht den Harvest-Timer.

## Datenschutz

Die Extension liest nur URL und Seitentitel des aktiven Tabs sowie Zeiten. Kein Seiteninhalt, keine Screenshots, kein Keylogging. Das Zugangstoken liegt in `chrome.storage.local`, nicht in Chrome-Sync. Siehe [lohnlab.de/datenschutz](https://lohnlab.de/datenschutz).

## CORS

Aufrufe an `/api/v2` und `/api/activity` aus dem Extension-Kontext. Origin `chrome-extension://…` erhält CORS-Header.

## Erkennung in der Web-App

Ein Content-Script setzt auf LohnLab-Zeit-Origins das Attribut `data-lohnlab-zeit-extension` und feuert das Event `lohnlab-zeit-extension`. Dieselbe Seite `/chrome-erweiterung/verbinden` übergibt nach der Web-Anmeldung Token, Konto-ID und App-URL per `postMessage`. Das Content-Script reicht das an den Hintergrund weiter. Die Store-ID muss dafür nicht bekannt sein.

## Chrome Web Store

Unterlagen: [`store/listing.de.md`](store/listing.de.md) und [`store/permissions.md`](store/permissions.md).

1. [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) mit Google-Konto (einmalig ca. 5 USD Registrierung).
2. ZIP packen:
   ```sh
   sh scripts/pack-chrome-extension.sh
   ```
   Ergebnis: `extension/store/lohnlab-zeit-extension.zip`.
3. Neues Item anlegen: ZIP hochladen, Name „LohnLab Zeit“, Texte aus `store/listing.de.md`, Kategorie Produktivität.
4. Datenschutz: `https://lohnlab.de/datenschutz`. Die Live-Seite muss Chrome-Erweiterung, Mac-App, Aktivitätsdaten und die optionale KI-Zusammenfassung nennen, bevor die Prüfung startet.
5. Screenshots (1280×800 oder 640×400) unter `store/screenshots/`, Icon 128×128.
6. Host-Berechtigungen mit `store/permissions.md` begründen.
7. Zur Prüfung einreichen.
8. Nach Veröffentlichung die Store-URL in Render als Env setzen:
   `NEXT_PUBLIC_CHROME_EXTENSION_STORE_URL=https://chromewebstore.google.com/detail/…`

## Manuelle MV3-Prüfung

1. Extension laden, über die Web-Anmeldung verbinden, Tracking an. Popup zeigt Status „Erfasst“ auf einem http(s)-Tab.
2. Popup schließen, 2 Minuten auf derselben Seite bleiben, Popup öffnen: Live-Dauer und Heute-Summe passen (± Idle-Schwelle).
3. Anderes Fenster fokussieren: Status „Nicht fokussiert“, Segment schließt. Zurück: neues Segment.
4. Idle (System-Idle oder Warten > Idle-Schwelle): Badge/Popup „Idle“, keine Surfzeit weiterlaufen.
5. Laptop Sleep > 5 Min, aufwachen: Gap wird verworfen (Sleep-Guard), kein Riesenblock.
6. Offline (DevTools Network Offline) oder API stoppen: Queue wächst, Badge Fehler/`!` bei 401. Online: „Jetzt syncen“ leert die Queue.
7. Mitternacht lokal: Segment splitten (Heartbeat über Mitternacht oder Tageswechsel im Popup).
8. chrome://, neue Registerkarte, Denylist-Domain: Status „Ignoriert“, kein Segment.
9. Harvest-Timer starten: Badge zeigt Timer-Zeit, Tracking läuft parallel.
10. In der App unter Zeit: Block „Aus dem Browser“, Übernehmen / Anpassen / Verwerfen / Empfohlene übernehmen / Mit KI zusammenfassen.

## Architektur (kurz)

- `background.js`: Events + Alarme, ruft `evaluateState` / Sync / Badge. Nimmt die Connect-Übergabe entgegen.
- `tracker.js`: eine Wahrheit für Zustand und offenes Segment (Storage, kein RAM-only).
- `session.js`: `chrome.storage.local` Queue und Heute-Liste.
- `storage.js`: Einstellungen und Token in `chrome.storage.local`.
- `sync.js`: Batch an `/api/activity/segments`.
- `badge.js` / `popup.*`: Zustandsanzeige und Mini-Timeline.
- `content.js`: Erkennung in der Web-App und Übergabe der Anmeldung.

## Privacy (Chrome Web Store)

Single purpose: Timer und automatische Browser-Aktivitätserfassung für LohnLab Zeit.

Erfasst: URL, Host, Seitentitel (gekürzt), Start/Ende, Idle-Anteil. Nicht: Seiteninhalt, Screenshots, Keystrokes, Cookies anderer Sites.

Daten gehen an die App-URL von LohnLab Zeit. Datenschutz: https://lohnlab.de/datenschutz
