# Berechtigungen für den Chrome Web Store

## tabs

Die Erweiterung braucht den aktiven Tab, um Domain und Seitentitel im Timer-Popup vorauszufüllen und um Aktivitätssegmente mit Host, URL und Titel zu bilden. Ohne diese Berechtigung kennt das Popup die aktuelle Seite nicht.

## idle

Idle und Bildschirmsperre beenden ein laufendes Segment. Sonst würde die Erweiterung Zeit weiterzählen, während niemand am Rechner sitzt.

## storage

Einstellungen, Domain-Regeln, die lokale Segment-Warteschlange und das Zugangstoken liegen in chrome.storage.local. Das Token geht nicht in Chrome-Sync.

## alarms

Manifest V3 beendet den Service Worker. Alarme wecken ihn für Heartbeat, Mitternachtsschnitt und den Abgleich der Warteschlange.

## host_permissions: https://*/* sowie localhost

Für die Aktivitätserfassung liest die Erweiterung URL und Titel des aktiven http(s)-Tabs auf beliebigen Hosts. Die Aufrufe an die API gehen nur an die konfigurierte App-URL von LohnLab Zeit, Standard https://zeit.lohnlab.de. localhost und 127.0.0.1 sind für die Entwicklung.

Die Erweiterung injiziert kein Skript in fremde Seiten. Das Content-Script läuft nur auf den Origins von LohnLab Zeit, damit die Web-App die Installation erkennt und die Anmeldeseite den Zugang an die Erweiterung übergeben kann.

## optional_host_permissions: http://*/*

Nur falls jemand eine interne http-Seite ohne TLS erfassen will. Standard bleibt https.

## Privacy-Formular

- Website-Verlauf bzw. Nutzeraktivität: Host, URL, Seitentitel und Zeiten des aktiven Tabs, nur nach Installation und Anmeldung.
- Anmeldedaten: Zugangstoken für die eigene LohnLab-Zeit-Sitzung, lokal im Browser.
- Kein Verkauf der Daten, keine Werbung, kein Modelltraining durch LohnLab.
- Datenschutz: https://lohnlab.de/datenschutz
