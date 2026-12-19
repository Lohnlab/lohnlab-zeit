# Research: Automatische Aktivitätserfassung

Stand: 18. Dezember 2026. Referenz für spätere Pläne (Chrome-Extension zuerst, native Desktop-App danach). Keine Produktentscheidung und kein Implementierungsauftrag.

Quellen: Hersteller-Docs (RescueTime, Timing, Toggl, Clockify), Chrome-Extension-Docs (Manifest V3), Win32/UI-Automation-Docs, Open-Source-Nachbauten (z. B. ManicTime-ähnliche Tracker).

## Kernmuster der Branche

Bekannte Tracker teilen dieselbe Architektur in zwei Schichten:

1. **Collector:** misst nur „was war gerade aktiv und wie lange“.
2. **Review / Buchung:** Mensch (oder KI) macht daraus Zeiteinträge.

Dazu kommen fast immer:

- Nur das **vorderste** Fenster bzw. der aktive Tab zählt, nicht alles Offene.
- **Idle** nach wenigen Minuten ohne Tastatur/Maus.
- **Kurze Wechsel** werden verworfen oder an den Nachbarn gehängt.
- Browser braucht Extra-Logik (URL statt nur „Chrome“), sonst ist die Desktop-App zu grob.
- Extension und Desktop dürfen sich **nicht doppelt** zählen (Ignore-Regel für den Browser-Prozess, wenn die Extension läuft).

## Chrome-Extension: so machen es die anderen

### RescueTime

- Permissions historisch: `tabs`, `idle`, Sync zur eigenen API, `storage`.
- Trackt den **aktiven Tab/Fenster** in Chrome: URL und Dauer, Kategorisierung serverseitig.
- Idle: nach einigen Minuten ohne Interaktion stoppt das Logging.
- Desktop-App trackt zusätzlich Apps. Extension ist optional, wenn die Desktop-App Browser-URLs schon auflöst, oder nötig auf Chromebook / ohne Desktop-App.
- Wichtig: Checkbox „Desktop-App läuft schon“, sonst Doppelzählung. Browser-App in Reports auf „Ignore“, Extension liefert Site-Detail.
- Hinweis MV2→MV3: ältere Store-Versionen waren zeitweise problematisch. Neuere Tracker müssen Manifest V3 und Service-Worker-Lebensdauer ernst nehmen.

Docs: [How RescueTime Works](https://help.rescuetime.com/article/245-how-rescuetime-works), [Browser Tracking](https://help.rescuetime.com/article/453-rescuetime-browser-tracking-supported-browsers-and-setup).

### Toggl Track Extension

- Primär **Button-Integrationen** in Web-Apps (Content-Scripts, `togglbutton.render`), nicht voller Desktop-Ersatz.
- **Auto-track** je Integration: nach konfigurierter Verweildauer auf der Seite Timer starten; optional Stop bei Tab/Browser schließen.
- Open Source: [toggl/track-extension](https://github.com/toggl/track-extension).
- Desktop-**Autotracker** ist getrennt und app-basiert (siehe unten).

### Clockify Extension

- Eher klassischer **Timer** im Popup (Start/Stop, Idle-Dialog), plus Auto-Start/Stop mit Browser-Start/Ende.
- **Auto Tracker** für Programme/URLs sitzt in der **Desktop-App**, nicht in der Extension. Rohdaten lokal, User wandelt in Einträge um.

### Technisches Rezept für Manifest V3 (reibungslose Erfassung)

Chrome beendet den Service Worker nach ~30 s Untätigkeit. Falsches Muster: Session nur im RAM oder `setInterval`. Dann stimmt die Zeit nur, solange DevTools offen ist.

Bewährtes Muster (u. a. Community-Timer, Chrome-Guidance):

| Ereignis / Mittel | Zweck |
| --- | --- |
| `tabs.onActivated` | Tab-Wechsel |
| `tabs.onUpdated` (URL/Titel) | Navigation in demselben Tab |
| `windows.onFocusChanged` | Pause, wenn Chrome den Fokus verliert |
| `idle.onStateChanged` + `idle.setDetectionInterval` | Idle / Locked |
| `alarms` (Heartbeat, min. 0,5 min) | Fortschritt committen, Worker wecken |
| `storage.local` / `storage.session` | Session und Tagesbuckets, nie Globals |

Regeln für Genauigkeit:

1. Zeit nur zählen, wenn aktiver Tab im **fokussierten** Fenster und Zustand `active` (nicht idle/locked).
2. Offene Session und letzte Commit-Zeit in Storage; Heartbeat schreibt Delta und setzt Commit-Punkt auf „jetzt“ (idempotent, maximal eine Heartbeat-Periode Verlust).
3. Jedes Event **leitet den Zustand neu ab** (`evaluateState`), statt Buchhaltung im RAM zu vertrauen.
4. Schreibzugriffe auf Storage serialisieren (Queue), sonst Race bei parallelen Events.
5. Lücke nach Sleep: wenn seit letztem Commit z. B. >5 Minuten, Intervall verwerfen statt als Surfzeit buchen.
6. Mitternacht lokal splitten (nicht UTC-`toISOString` für Tagesbuckets).
7. Listener **synchron top-level** registrieren (MV3 replayt Events nur dann zuverlässig).

APIs: [chrome.idle](https://developer.chrome.com/docs/extensions/reference/api/idle), [chrome.alarms](https://developer.chrome.com/docs/extensions/reference/api/alarms).

Permissions-Minimum für Browser-Timeline: `tabs`, `idle`, `alarms`, `storage`, Host-Permission zur LohnLab-API. Kein `scripting` nötig, solange kein DOM ausgelesen wird. URL/Titel reichen über `tabs`.

### Was die Extension bewusst nicht kann

- Keine anderen Desktop-Programme.
- Kein Fokus außerhalb Chrome.
- Kein zuverlässiges Multi-Monitor-Modell jenseits „welches Browser-Fenster fokussiert ist“.
- Kein Zugriff auf Fensterinhalte anderer Apps.

Dafür braucht es die native App.

## Native Desktop-App: so machen es die anderen

### Timing (Mac, inzwischen auch Windows)

- Background-Helper („Timing Tracker“), Poll ca. **1× pro Sekunde**.
- Erfasst: aktive App, Fenstertitel, wo möglich Dokumentpfad oder URL.
- Idle nach konfigurierbarer Inaktivität (Maus/Tastatur).
- **Accessibility** (auf neueren macOS umbenannt, z. B. System & App Protection Override): Titel, Dokument, URL, Mail-Betreff wo die App es freigibt.
- **Screen Recording**-Permission nur als Fallback für `CGWindowList` / Fenstertitel bei Apps, die AX leer lassen. Kein echtes Screen-Recording der Pixel.
- „Advanced Accessibility“ in wenigen Apps (Firefox, Slack, Notion): mehr Detail, kann mit Window-Managern kollidieren, deshalb abschaltbar.
- Multi-Monitor: zählt das Fenster mit Tastatur-/Pointer-Fokus, nicht alle sichtbaren Fenster.

Docs: [Timing FAQ](https://timingapp.com/help/faq), [Accessibility / Override](https://timingapp.com/help/accessibility-permission).

Technischer Stack macOS (Branche + Open-Source-Implementierungen):

1. `NSWorkspace.shared.frontmostApplication` → PID, Bundle-ID.
2. `AXUIElementCreateApplication` → `kAXFocusedWindowAttribute` → `kAXTitleAttribute` (und ggf. Dokument-URL-Attribute).
3. Fallback: `CGWindowListCopyWindowInfo` (OnScreen, ExcludeDesktop) → `kCGWindowName` für denselben PID; braucht Screen-Recording-Permission.
4. Idle: `CGEventSourceSecondsSinceLastEventType` (ohne Extra-Permission).

### ManicTime / Windows-Klassiker

- Poll ca. **1 Hz**: `GetForegroundWindow` → `GetWindowThreadProcessId` → Prozesspfad/ProductName → `GetWindowText`.
- Neuer Eintrag nur bei Wechsel von App oder Titel; Heartbeat verlängert das aktuelle Segment.
- Sehr kurze Aktivitäten (z. B. <5 s) rückwärts mergen.
- UI Automation ist **nicht** der Standardweg für „welche App ist vorne“, sondern optional für tiefere UI-Details.
- Multi-Monitor: ebenfalls nur Foreground-Fenster (wie RescueTime/Timing).

Referenz-Nachbau: [theandylee/aika](https://github.com/theandylee/aika) (ManicTime-ähnliches Datenmodell). Win32: [GetForegroundWindow](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getforegroundwindow).

### Toggl Desktop Autotracker

- Regeln: Keyword in App-Name oder Fenstertitel → Projekt/Aufgabe/Beschreibung.
- Optional Nachfrage oder sofort starten; optional Timer stoppen, wenn nichts mehr matched.
- Matching lokal; Fenstertitel laut Toggl nicht an Server für das Matching nötig.
- Meeting-Regel über Mikrofon-Nutzung (Audio wird nicht aufgezeichnet).

### Clockify Desktop Auto Tracker

- Zeichnet Programme, Fenstertitel, optional Browser-URLs, Idle-Anteil auf.
- Schwelle: nur Aktivitäten länger als X Sekunden (Default oft 10–15 s); Switching-Tolerance, damit kurze Alt-Tab-Sprünge den Block nicht zerreißen.
- Rohdaten **lokal**, oft Auto-Löschung nach ~45 Tagen; User merged/addet zu Einträgen.
- Mac App Store-Build ohne Auto Tracker; Build von der Website nötig (Permission-Modell).

### RescueTime Desktop

- Aktives Fenster (App oder Site), Sync alle paar Minuten.
- Idle-Countdown typisch 5 Minuten: kürzere Pause zählt weiter, längere nicht.
- Keine Tastenanschläge, kein Seiteninhalt, nur Fenster/App und Dauer.

## Zusammenspiel Extension + Desktop

| Produkt | Browser-Detail | Desktop-Apps | Doppelzählung vermeiden |
| --- | --- | --- | --- |
| RescueTime | Extension oder Desktop-URL-Auflösung | Desktop-Client | Flag „Desktop schon installiert“ / Browser ignorieren |
| Timing | oft über Accessibility/URL am Browser-Fenster | Timing Tracker | eine Quelle |
| Toggl | Extension = Buttons/Auto-track Seiten | Autotracker = Regeln auf App/Titel | getrennte Features |
| Clockify | Extension = Timer | Auto Tracker = Timeline lokal | Auto Tracker nur Desktop |

Empfehlung für LohnLab Zeit:

- Extension liefert **Browser-Segmente** (Domain, URL, Titel).
- Desktop liefert **App-Segmente**; wenn Bundle/Prozess ein Browser ist und Extension aktiv, Browser-Rohzeilen vom Desktop **ignorieren** oder nur als Fallback nutzen.
- Gemeinsames Backend: Segmente → Algorithmus → KI → Vorschläge.

## KI-Anreicherung (Produkt, nicht Hersteller-Standard)

Die genannten Apps nutzen vor allem Regeln, Kategorien und manuelles Review. KI-Zusammenführung (Blöcke, Kunden/Projekte, Zusammenhänge zwischen Apps) ist der geplante Differenzierer für LohnLab Zeit, auf dem Assistenten-Muster „Proposal → Confirm“.

Eingabe an die KI: nur Metadaten (Zeit, App, Titel, Domain) plus Workspace-Stammdaten. Batch, nicht bei jedem Wechsel.

## Was wir für LohnLab Zeit übernehmen sollten

### Phase Chrome (zuerst)

- MV3-Storage-Heartbeat-Muster, nicht RAM-Timer.
- Events: Tab, Fokus, Idle, Alarm.
- Domain-Regeln behalten (schon in `extension/`).
- Segmente an API; Review in der Web-App; KI-Batch auf Browser-Segmenten.

## Umsetzung in diesem Repo (Plan 1)

Chrome-Extension unter `extension/`: MV3 `evaluateState`, `storage.local`, Alarme, Sync-Queue → `POST /api/activity/segments`. Review und KI unter Zeit („Aus dem Browser“). Domain-Tests: `src/domain/activity/*.test.ts`. Bedienung und Store-Texte: `extension/README.md`.
- Kein DOM-Scraping im MVP.

### Phase Desktop (Plan 2, macOS nativ)

- Xcode / SwiftUI Menüleisten-App unter `desktop/macos/` (kein Tauri).
- Collector: `NSWorkspace`, Accessibility, `CGWindowList`-Fallback, Idle via CoreGraphics.
- Sync: `POST /api/activity/segments` mit `client=desktop-macos`, Protokoll in `desktop/PROTOCOL.md`.
- Windows später unter `desktop/windows/`, gleicher Vertrag.

### Nicht im MVP

- Screenshots / OCR.
- Keylogging.
- Tiefen-UI in jeder App.
- Stille Voll-Autonomie ohne Bestätigung.

## Weiterführende Links

- RescueTime: https://help.rescuetime.com/article/245-how-rescuetime-works
- Timing FAQ: https://timingapp.com/help/faq
- Toggl Autotracker: https://docs.toggl.com/toggl-2-0-desktop-app
- Toggl Extension (GitHub): https://github.com/toggl/track-extension
- Clockify Auto tracker: https://clockify.me/help/track-time-and-expenses/auto-tracker
- Chrome idle API: https://developer.chrome.com/docs/extensions/reference/api/idle
- Chrome alarms API: https://developer.chrome.com/docs/extensions/reference/api/alarms
- Win32 GetForegroundWindow: https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getforegroundwindow
