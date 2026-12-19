# HubSpot

LohnLab Zeit liest HubSpot und schreibt nichts zurück. Ein Inhaber oder Admin verbindet das HubSpot-Konto des Arbeitsbereichs auf der Seite Konnektoren. Danach liegen Firmen, Kontakte, Deals und Deal-Pipelines im Zwischenspeicher. Firmen werden mit Kunden verknüpft oder als Kunden angelegt. Deals hängen an Projekten oder erzeugen ein Projekt, jeweils nach Bestätigung.

Stunden bleiben auf den Zeit-Projekten. HubSpot hilft beim Finden.

## Was der Betreiber setzt

- `HUBSPOT_OAUTH_CLIENT_ID` und `HUBSPOT_OAUTH_CLIENT_SECRET` aus der HubSpot-App.
- `CALENDAR_TOKEN_KEY`: 32 zufällige Bytes, base64. Derselbe Schlüssel verschlüsselt die HubSpot-Token (AES-256-GCM, Arbeitsbereichs-ID als Zusatzdaten). Den Schlüssel nicht wechseln, sonst müssen alle Verbindungen neu entstehen.
- `CRON_SECRET`: der tägliche HubSpot-Lauf (`GET /api/cron/hubspot`) lehnt Anfragen ohne dieses Geheimnis ab.
- Redirects: `https://zeit.lohnlab.de/api/hubspot/callback` und lokal `http://localhost:<freier Port>/api/hubspot/callback`.

Ohne die drei HubSpot-Werte zeigt die Konnektoren-Karte einen Satz zum fehlenden Setup.

## Was der Mensch in HubSpot anlegt

1. Im HubSpot-Developer-Account eine App anlegen.
2. Redirect-URLs eintragen.
3. Nur Lese-Scopes: `oauth`, `crm.objects.companies.read`, `crm.objects.contacts.read`, `crm.objects.deals.read`, `crm.schemas.deals.read`, `crm.schemas.companies.read`, `crm.schemas.contacts.read`.
4. Die Person, die die App installiert, braucht die passenden Rechte, oft Super Admin.

Vor dem Einschalten in Produktion gehört ein Satz auf die Datenschutzseite von lohnlab.de: lesen, Zweck Zuordnung, kein Schreiben nach HubSpot. Keine zweite Policy in der App. HubSpot kommt später in die AVV, die Word-Datei bleibt die Quelle.

## Ablauf in der App

1. Konnektoren öffnen. Oben steht LohnLab Zeit woanders nutzen. Darunter Kalender, HubSpot und Asana. Google- und Outlook-Kalender bleiben persönlich. Die Kalenderwahl bleibt unter `/calendar`.
2. HubSpot verbinden. Der Server liest Firmen, Kontakte, Deals und Pipelines.
3. Unter Kunden und Projekte zuordnen nach einer Firma oder einem Deal suchen, den Vorschlag bestätigen, einen anderen Kunden oder ein anderes Projekt wählen, oder den Datensatz anlegen.
4. Beim Anlegen eines Kunden oder Projekts kann eine berechtigte Person in HubSpot suchen und die Felder füllen. Speichern setzt den Link.
5. Verknüpfte Firmen, Kontakte und Deals öffnen HubSpot mit einem Klick. HubSpot prüft die Rechte des angemeldeten HubSpot-Nutzers.

Mitglieder sehen, ob HubSpot verbunden ist, und die Links. Nur Inhaber und Admin verbinden, lesen erneut, trennen und pflegen die Verknüpfungsseite. Manager und höher dürfen beim Anlegen verknüpfen.

Trennen widerruft den Token soweit die API das hergibt und löscht Zwischenspeicher und Links. Bereits angelegte Kunden und Projekte bleiben.

## Lesen

Nach dem Verbinden ein voller Lauf. Danach inkrementell über `hs_lastmodifieddate`, ein voller Lauf höchstens einmal am Tag. Auslöser: Verbinden, der Knopf auf der Konnektoren-Seite, der Cron.

Der Client folgt Seiten, liest Zuordnungen über die Associations-API und wartet bei 429. Eine eigene Basis-URL ist in Produktion gesperrt, außer `HUBSPOT_API_ALLOW_CUSTOM=1`.

## MCP

Dieselben Server-Aktionen wie in der App. Zuerst `search_hubspot`, dann `create_client_from_hubspot` oder `create_project_from_hubspot` mit der HubSpot-ID. Typ und Pflichtfelder nicht raten. Kein zweiter MCP-Server.

## Entwicklung

`pnpm fake-hubspot` startet ein Fake auf http://localhost:4797. In `.env`:

```
HUBSPOT_OAUTH_CLIENT_ID=dev
HUBSPOT_OAUTH_CLIENT_SECRET=dev
HUBSPOT_API_BASE_URL=http://localhost:4797
```

`CALENDAR_TOKEN_KEY` muss gesetzt sein. Der Fake nimmt jeden Authorize-Aufruf an und leitet mit einem Testcode zurück.
