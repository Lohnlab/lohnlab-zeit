<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# LohnLab Zeit: nächste Schritte

Diese Datei ist der Arbeitsplan. Lies sie, bevor du etwas änderst, deployest oder committest. `docs/setup/AGENT-SETUP.md` beschreibt die Upstream-Installation und nennt Vercel als Standardhost. Für LohnLab gilt dieser Plan. Der Upstream-Text bleibt als technische Referenz (Migrationen, Env-Namen, Cron-Pfade), nicht als Auftrag.

Stand: 18. Dezember 2026. Alles hier ist lokal und nicht committet. Es gibt noch kein eigenes Git-Remote und keinen Live-Betrieb.

## Festgelegt, nicht erneut aufmachen

- Produktname überall, wo wir etwas anpassen: **LohnLab Zeit**. Nicht SolidTime, nicht Agency time tracker, nicht Momentic.
- Repo: dieses Verzeichnis, `github.com/Lohnlab/lohnlab-zeit`. Die Historie enthält das MIT-Upstream `web-shredder/time-tracker` und die LohnLab-Commits. Wir geben uns nicht als Autoren des Originals aus.
- Stack: Next.js 16, React 19, TypeScript, pnpm, Supabase (Postgres, Auth, RLS). Host für die App wird **Render**. Die Datenbank bleibt Supabase. Vercel ist nicht der Plan, auch wenn `vercel.json` die Cron-Zeiten enthält.
- Supabase, einziges Projekt für diese App: Name „LohnLab Zeit“, Ref `xmqzblamuhfvxsffrwiu`, Organisation Lohnlab Software GmbH (`kjqdalwviuflaxktkuuq`), Region Frankfurt `eu-central-1`. Andere Projekte (Cockpit, eSign, Verwaltung und alle übrigen) nicht anfassen.
- Fachlich ist das die Projektzeiterfassung (Kunden, Projekte, Retainer, Budgets), nicht die Stempeluhr nach Arbeitszeitgesetz. Die Mitarbeiter-App kommt später und liegt im Repo `lohnlab-app`. Keinen AGPL-Code aus SolidTime oder anderen Projekten dorthin oder hierher kopieren.
- Datenschutz und Impressum sind die Seiten von lohnlab.de. Keine zweite Police und kein Impressum in der App schreiben. Keine Firmenadresse, keine HRB und keine Support-Adresse erfinden. Eine früher geratene Adresse bleibt draußen.

## Schon erledigt

- Supabase-Projekt ist angelegt und gesund. Migrationen `0001` bis `0065` stehen in `app.schema_migrations`. Nicht noch einmal alle einspielen.
- Lokale Anmeldung mit Passwort ist nur für die Entwicklung da. Nutzer und Passwort stehen in `.env` (`E2E_EMAIL`, `E2E_PASSWORD`, `ALLOW_PASSWORD_SIGN_IN=1`). Passwort nie ausgeben, nie in Produktion setzen.
- Wortmarke: `public/brand/wordmark.png` (navy) und `public/brand/wordmark-on-dark.png` (weiß), Produktname ZEIT in Türkis, rechts unter „Lab“, aus dem offiziellen LohnLab-Logo. Komponente `src/brand/wordmark.tsx`. Eingebaut in Kopfzeile, Anmeldung, öffentliche Seiten, Docs, Timerfenster und Linkvorschau. Nicht neu zeichnen, solange sich die Wortmarken auf lohnlab.de nicht ändern.
- Rechtliches: `src/brand/links.ts` und `src/brand/source.tsx`. Footer und Kontomenü verlinken `https://lohnlab.de/datenschutz`, `https://lohnlab.de/impressum` und `https://github.com/Lohnlab/lohnlab-zeit` als „Source code (MIT)“. `/privacy` und `/terms` leiten dorthin weiter (307). Die Herkunft steht im README.
- `.env` hält die lokalen Schlüssel und ist nicht im Repo. Der Code liest `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` und `SUPABASE_SERVICE_ROLE_KEY`. `DATABASE_URL` fehlt noch.

## Regeln für jeden Schritt

- Nicht nach `upstream` pushen und nicht deployen, bevor es ausdrücklich heißt. Secrets nie committen.
- `origin` ist `github.com/Lohnlab/lohnlab-zeit`. `upstream` ist `web-shredder/time-tracker`. Niemals nach upstream pushen.
- Uncommittete Arbeit nicht verwerfen und nicht auf `upstream` zurücksetzen. Dort fehlt die LohnLab-Marke. Die Schlüssel heißen `NEXT_PUBLIC_SUPABASE_ANON_KEY` und `SUPABASE_SERVICE_ROLE_KEY`. Andere Namen nur gemeinsam mit `.env` ändern.
- `supabase/.temp/` nicht committen.
- Port 3000 kann von einem anderen Prozess belegt sein. Den nicht beenden. Dev-Server auf dem nächsten freien Port starten und die URL nennen. Zuletzt lief die App auf `http://localhost:3003`.
- Docker ist nicht installiert. `supabase start` geht lokal nicht. Für SQL am Cloud-Projekt: Supabase-CLI mit `supabase db query --linked --project-ref xmqzblamuhfvxsffrwiu`, oder das Supabase-MCP `execute_sql` nur auf diesem Ref. Der Schlüsselbund-Eintrag der CLI ist kein Management-API-JWT. Nicht als `SUPABASE_ACCESS_TOKEN` verwenden.
- Oberfläche: Deutsch ist Quell- und Default-Sprache (`src/i18n/`). Weitere Sprachen über denselben Mechanismus wie die LohnLab-App (Kataloge, `txt`/`t`, Cockpit-Domain `zeit_ui`). Keine Massenänderung ohne Auftrag.
- Keine Gedankenstriche in Texten, die Menschen lesen (Doku, UI, Commits).

## 1. Marke

Erledigt in diesem Stand: Wortmarke unter `public/brand/`, Momentic-Dateien entfernt, README und `TRADEMARKS.md` nennen nur noch die Herkunft, Quellcode-Link zeigt auf dieses Repo. Tests dürfen den alten Produktnamen als Fixture behalten.

Tab-Icon: `public/brand/icon.png` und `src/app/favicon.ico`, die LohnLab-Bildmarke aus dem Cockpit. Die breite Wortmarke nicht als Favicon quetschen.

## 2. Lokal prüfen

Ziel: Der Arbeitsstand läuft, bevor irgendetwas öffentlich wird.

- `pnpm check` im Repo. Fehler beheben, bevor der nächste Schritt beginnt.
- Dev-Server starten, ohne den Prozess auf Port 3000 zu killen. `/sign-in` muss 200 liefern, die Wortmarke (`/brand/wordmark.png` und `wordmark-on-dark.png`) zeigen, „Datenschutz“, „Impressum“ und „Source code (MIT)“ enthalten und weder Momentic noch die alten Linktexte Privacy/Terms.
- `/privacy` muss nach `https://lohnlab.de/datenschutz` weiterleiten, `/terms` nach `https://lohnlab.de/impressum`.
- Mit dem bestehenden Dev-Nutzer anmelden (Passwort nur aus `.env` lesen, nicht ausgeben). Prüfen: Wortmarke in der Kopfzeile, auf dem Handy nicht zu einem Quadrat gequetscht, im Kontomenü die drei Links. Dark Mode: weiße Wortmarke.
- Optional `pnpm seed-dev`, aber nur im lokalen Workspace mit der Adresse `e2e`. Das Skript lehnt andere Workspaces ab. Nicht gegen Produktion.

## 3. Datenbank-URL nachziehen

Ziel: Import, einige Skripte und `pnpm migrate --via database` haben eine Verbindung. Die App selbst läuft ohne sie, die Anmeldung auch.

- `DATABASE_URL` fehlt in `.env`. Den Menschen nach dem Datenbankpasswort fragen oder es im Supabase-Dashboard des Projekts `xmqzblamuhfvxsffrwiu` holen. Pooler-String, Port 6543. Die Skripte stellen für Session-Arbeit auf 5432 um. Wert nur in `.env` schreiben, nie in den Chat, nie ins Repo.
- Bestehende Migrationen nicht erneut ausführen. Neue Migrationen nur über `scripts/migrate.ts` und danach in `app.schema_migrations` prüfen.
- Fertig, wenn ein harmloses `select 1` über diese URL klappt und der Wert ausschließlich in `.env` steht.

## 4. Git

Erledigt: eigenes Repo `github.com/Lohnlab/lohnlab-zeit`, `origin` dorthin, `upstream` bleibt `web-shredder/time-tracker`. Volle Historie ist lokal. Nicht nach upstream pushen, nicht force-pushen.

## 5. Auf Render bringen, nur auf Wunsch

Ziel: Eine HTTPS-URL, an der sich später per Google anmelden lässt. Datenbank bleibt das Supabase-Projekt oben.

- Render-MCP (`user-render`), Workspace „LohnLab GmbH“. Vorher `list_workspaces` und `select_workspace`. Kein zweites Supabase-Projekt, kein Vercel-Projekt.
- Web-Service für dieses Repo: Node 22, `pnpm install --frozen-lockfile`, `pnpm build`, Start `pnpm start`. Region möglichst Frankfurt, nahe bei `eu-central-1`.
- Env in Render setzen, Werte aus `.env` kopieren, ohne sie zu drucken: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL` sobald vorhanden, `NEXT_PUBLIC_BRAND_NAME=LohnLab Zeit`, `NEXT_PUBLIC_BRAND_CREDIT=off`, die drei `NEXT_PUBLIC_BRAND_*_URL` auf `/brand/…`, `APP_URL` auf die öffentliche Origin, `CRON_SECRET` neu mit `openssl rand -hex 32`.
- Niemals nach Render: `ALLOW_PASSWORD_SIGN_IN`, `E2E_EMAIL`, `E2E_PASSWORD`. In Produktion gibt es keine Passwort-Anmeldung.
- `vercel.json` plant sechs Jobs. Auf Render dieselben Pfade als Cron anlegen, jeder mit `Authorization: Bearer <CRON_SECRET>`:
  - `GET /api/cron/notices` täglich 11:00 UTC
  - `GET /api/cron/deletions` täglich 11:30 UTC
  - `GET /api/cron/reminders` stündlich zur Minute 5
  - `GET /api/cron/asana` täglich 10:00 UTC (bleibt wirkungslos, bis Asana eingerichtet ist)
  - `GET /api/cron/invoices` täglich 12:15 UTC (Rechnungsmodul nicht einschalten, solange niemand es will)
  - `GET /api/cron/demo` täglich 09:00 UTC (nur relevant, wenn ein öffentlicher Demo-Workspace gewollt ist)
- Ohne Header muss jeder Cron 401 antworten. Mit Header ein JSON mit `ok`.
- Hostname ist nicht entschieden. Vor DNS fragen. Nicht still `zeit.lohnlab.de` anlegen. Nach der Wahl: `APP_URL` setzen, Supabase Site URL und Redirect URLs nachziehen, Zertifikat prüfen, `curl` auf `/sign-in` ergibt 200.
- Fertig, wenn `/sign-in` öffentlich die Wortmarke und die drei Links zeigt und das Passwortformular fehlt.

## 6. Microsoft-Anmeldung

Ziel: Produktion meldet nur über Microsoft (Entra) an. Das ist der vorgesehene Weg der App.

In Microsoft Entra (Tenant Lohnkonzepte) App-Registrierung „LohnLab Zeit“, Typ Web. Redirect-URI: `https://xmqzblamuhfvxsffrwiu.supabase.co/auth/v1/callback`. Client-Secret anlegen.

Dann im Supabase-Projekt (nur dieses Ref):

1. Authentication, Provider Azure, Client-ID und Secret eintragen. Azure URL: `https://login.microsoftonline.com/<tenant-id>`. Google als Login-Provider auslassen (Google Calendar bleibt separat).
2. Site URL auf die Produktions-Origin. Redirect URLs: die Produktions-URL mit Pfad und Query (die App kehrt nach `/auth/callback?next=…` zurück) und für die Entwicklung `http://localhost:*/**` sowie `http://127.0.0.1:*/**` (jeder Port, Port 3000 kann belegt sein).

Fertig, wenn ein Mensch mit seinem Microsoft-Konto auf `/start` oder in einen Workspace kommt. Den Microsoft-Bildschirm kann nur der Mensch abschließen.

## 7. Ersten echten Workspace anlegen

Ziel: Ein Workspace von LohnLab, kein Seed.

- Den Menschen den Workspace anlegen lassen (Name und Web-Adresse mit ihm abstimmen, nichts raten).
- `pnpm seed-dev` nicht auf diesem Workspace ausführen.
- Den Dev-Nutzer aus `.env` nicht in Produktion anlegen.

## 8. E-Mail über Resend

Ziel: Einladungen und Hinweise gehen als Mail raus. Ohne diesen Schritt zeigt die App den Link nur zum Kopieren. Das ist erlaubt, solange niemand Mails erwartet.

- Den Menschen fragen: welches Absenderpostfach, welche Domain ist in Resend verifiziert. Keine Adresse einsetzen, die niemand genannt hat.
- `RESEND_API_KEY` und `BRAND_EMAIL_FROM` gemeinsam setzen, Anzeigename „LohnLab Zeit“. Eine nackte Adresse bekommt den Produktnamen als Anzeigename. Optional `BRAND_REPLY_TO`.
- In der Entwicklung `EMAIL_DRY_RUN=1`, damit nichts wirklich rausgeht. In Render diesen Schalter nicht setzen.
- Fertig, wenn unter Einstellungen, Hinweise, „Email delivery: on.“ steht und eine Einladung an eine vom Menschen genannte Adresse ankommt. `APP_URL` muss vorher die öffentliche Origin sein, sonst ist der Link in der Mail falsch.

## 9. Assistent

Ziel: Der eingebaute Assistent (Log, Ask, Manage) antwortet. Das ist kein neuer Dienst.

- Auf Render gibt es kein Vercel-OIDC. `AI_GATEWAY_API_KEY` aus dem Vercel-AI-Gateway setzen, sonst antwortet der Assistent mit dem Fehler, er könne nicht antworten.
- Erst nach Schritt 5. Ausgabenlimit pro Workspace nicht erhöhen, ohne zu fragen.
- Fertig, wenn eine Frage zu den Stunden des eigenen Workspaces eine Antwort liefert und ein Schreibvorschlag erst nach Bestätigung in der Oberfläche landet.

## 10. Google Calendar

Ziel: Personen können ihren Kalender nur lesend als Vorschläge anbinden. Die Funktion bleibt aus, solange die drei Variablen fehlen. So soll es bleiben, bis der Hinweis auf lohnlab.de steht.

- Vor dem Einschalten im Repo der LohnLab-Website den Satz zur Google Calendar Limited Use auf die Datenschutzseite bringen (nur lesen, nur für Vorschläge, nicht für Werbung). Nicht eine zweite Policy in diese App zurückbauen. Die alte In-App-Seite hatte diesen Satz. Die Weiterleitung hat ihn aus der App genommen.
- Dann, mit dem Menschen: Google Calendar API am selben OAuth-Client, Redirect `<APP_URL>/api/google/calendar/callback`, Variablen `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `CALENDAR_TOKEN_KEY` (`openssl rand -base64 32`). Den Schlüssel später nicht wechseln, sonst sind alle Verbindungen weg.
- Fertig, wenn die Funktion in den Einstellungen sichtbar ist und ein Testkonto Events als Vorschläge sieht, ohne dass die App Events verändert.

## 11. MCP anschließen, nicht neu bauen

Ziel: Eine KI kann Zeiten und Projekte der angemeldeten Person lesen und, wenn der Mensch das freigibt, schreiben.

Der Server existiert schon: `POST /api/mcp`, Beschreibung in `docs/setup/MCP.md`. 61 Harvest-Werkzeuge auf `/api/v2` plus App-Tools (Retainer, Verträge, Monatssperre, Billing-Grid, Gruppen, Feiertage, Settings, Notices). OAuth mit PKCE und dynamischer Registrierung, oder ein Bearer-Token aus Einstellungen, „Connect an AI assistant“. Nicht einen zweiten Server daneben bauen.

- Nach dem Deploy `APP_URL` prüfen, damit die OAuth-Metadaten die öffentliche Adresse nennen.
- Für Cursor ein Token mit dem vom Menschen gewählten Zugriff anlegen und in die MCP-Konfiguration legen. Token nur einmal sichtbar, nicht in den Chat schreiben, nicht committen.
- Ein deutschsprachiger LohnLab-MCP mit Vorbereitung und Bestätigung (wie Lohnkonzepte) ist eine spätere Produktentscheidung. Erst fragen. Die bestehenden MCP-Werkzeuge nicht noch einmal nachbauen.

## 12. Später, erst nach Frage

Diese Punkte nicht nebenbei anfangen.

- **Kundenbetrieb.** Wer Workspaces anlegen darf, welcher Hostname, welche Preise. Subunternehmer (Supabase, Render, Google, Resend, AI-Gateway) gehören in die AVV. Quelle dafür ist das Word-Dokument, nicht diese App und nicht eine neu geschriebene Passage. Siehe die LohnLab-Regel zur AVV. Nichts am Vertrag ändern, ohne dass es ausdrücklich darum geht.
- **Mitarbeiter-App.** Zeiterfassung für Beschäftigte im Repo `lohnlab-app`. Das ist ein anderes Produkt als diese Projektzeiten. Schnittstelle später über die vorhandene API oder den MCP, kein Einbau der Next-App in die App, kein AGPL-Code.
- **Deutsche Oberfläche.** Infrastruktur und Default sind umgesetzt (`src/i18n/`, Deutsch als Quelle). Weitere Screens oder Hilfe-Texte nur als eigener Auftrag nachziehen.
- **Asana, Harvest-Import, Rechnungen, öffentlicher Demo-Workspace.** Die Module sind im Code. Einschalten nur, wenn jemand sie für LohnLab will. Der Rechnungs-Cron legt sonst nichts Sinnvolles an, der Demo-Cron auch nicht.
- **Hilfe-Screenshots** unter `docs/images/` zeigen noch die Upstream-Oberfläche. Neu erzeugen, wenn die Wortmarke stabil ist und das Skript `pnpm help-screenshots` lokal durchläuft. Nicht von Hand erfinden.
- **KI-Autofill aus Aktivitätsdaten.** Zielbild: strukturierte Signale (welche App oder Oberfläche wann im Vordergrund war, grobe Arbeitsschritte mit klarer Struktur) werden gesammelt und von einer angebundenen KI (API-Key, voraussichtlich dasselbe `AI_GATEWAY_API_KEY` wie der Assistent) zu Zeiteinträgen und Vorschlägen verdichtet. Die KI soll Zusammenhänge erkennen (App A danach App B, laufende Kunden und Projekte, Kalendertermine) und möglichst wenig manuelle Nachpflege nötig machen. Ein robuster Algorithmus für sauberes Befüllen und Regeln bleibt sinnvoll als Rückgrat und Fallback; die KI ersetzt nicht die Bestätigung durch den Menschen und schreibt nicht stillschweigend ab. Datenschutz: Opt-in, Zweckbindung, Hinweis auf lohnlab.de, Subunternehmer in der AVV. Kein Desktop-Agent, kein Screen-Recording und keine Massenheuristik ohne eigenen Auftrag. Passt fachlich zu Kalender-Vorschlägen und Assistent, ist aber ein eigenes Produktstück.

## Reihenfolge

1. Lokal mit `pnpm check` und der Anmeldung gegenlesen, wenn am Code etwas geändert wurde.
2. `DATABASE_URL` nur in `.env`.
3. Render, nur auf Wunsch, ohne Passwort-Anmeldung, mit Crons.
4. Microsoft-Anmeldung, dann den ersten echten Workspace.
5. Resend, Assistent, Kalender (Kalender erst nach dem Satz auf lohnlab.de).
6. MCP-Token für Cursor.
7. Kunden, App, Übersetzung, optionale Module und KI-Autofill aus Aktivitätsdaten nur nach einem eigenen Auftrag.
