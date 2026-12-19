# Activity-Segment-Protokoll (Extension und Desktop)

Gemeinsamer Vertrag für `POST /api/activity/segments`. Server: `src/app/api/activity/segments/route.ts`.

## Segment

| Feld | Typ | Regel |
| --- | --- | --- |
| `clientSegmentId` | string | UUID, 8–64 Zeichen, eindeutig je Member |
| `startedAt` / `endedAt` | ISO-8601 UTC | `endedAt` > `startedAt` |
| `host` | string | Domain (Extension) oder Bundle-ID / App-Stamm (Desktop), max. 253 |
| `title` | string | Kontext-Titel (Desktop: Projekt, Site, Postfach), max. 300 |
| `url` | string oder null | nur http(s), max. 2048; Desktop-Chrome liefert die Tab-URL |
| `client` | string | `chrome-extension`, `desktop-macos`, `desktop-windows` |

## Auth

- Header `Authorization: Bearer <API-Token>`
- Header `Harvest-Account-Id: <Konto-ID>`
- Scope `time:write` für POST, `reports:read` für GET

## Defaults (Clients)

| Parameter | Default |
| --- | --- |
| Idle | 5 Minuten |
| Min. Segment | 15 Sekunden |
| Switch-Tolerance | 10 Sekunden |
| Sleep-Guard | Lücke > 5 Minuten verwerfen |
| Poll (Desktop) | ca. 1 Hz |
| Batch Sync | max. 40–200 Segmente |

## Doppelzählung

Desktop ignoriert Browser, wenn `browserViaExtension` aktiv ist. Default für LohnLab Desktop: **aus** (die App trackt Chrome inkl. URL selbst). Extension nur einschalten, wenn die Desktop-Browser-Erfassung ausbleibt. Nicht parallel beide Wege für denselben Nutzer.

## macOS-Download

Nutzer-DMG (Developer ID + Notary): siehe [`macos/README.md`](macos/README.md) Abschnitt „Download für Nutzer“ und Releases unter `https://github.com/Lohnlab/lohnlab-zeit/releases`.

## Zwischenstand (Briefing)

`POST /api/activity/briefing` mit demselben Token wie Segmente (`time:write`). Body: `{ locale?: "de", segments: [...] }` (gleiche Felder wie Segment-POST, optional `appName`, `contextKey`). Antwort: `{ ok, summary, themes: [{ title, minutes, apps, note? }], source: "ai" | "heuristic" }`. Read-only, schreibt keine Einträge.
