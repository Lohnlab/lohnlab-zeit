# LohnLab Zeit (macOS)

Native Menüleisten-App (SwiftUI, Xcode). Erfasst die Vordergrund-App und synct Segmente an dieselbe API wie die Chrome-Extension.

Siehe [`../PROTOCOL.md`](../PROTOCOL.md) und [`docs/research/activity-tracking-technologies.md`](../../docs/research/activity-tracking-technologies.md).

## Voraussetzungen

- macOS mit Xcode (Lizenz: `sudo xcodebuild -license accept`)
- Optional [XcodeGen](https://github.com/yonaskolb/XcodeGen), wenn du `project.yml` neu generierst. Das `.xcodeproj` liegt bereits im Repo.

## Bauen und starten (Entwicklung)

```sh
cd desktop/macos
xcodebuild -scheme LohnLabZeitActivity -configuration Debug \
  -derivedDataPath build DEVELOPMENT_TEAM=4B6CST538N \
  CODE_SIGN_STYLE=Automatic CODE_SIGN_IDENTITY="Apple Development" build
rm -rf "/Applications/LohnLab Zeit.app" "/Applications/LohnLab Zeit Activity.app"
cp -R "build/Build/Products/Debug/LohnLab Zeit.app" /Applications/
# Build-Kopie entfernen, sonst erscheinen zwei Apps in Spotlight/Programme-Suche
rm -rf "build/Build/Products/Debug/LohnLab Zeit.app"
open -a "/Applications/LohnLab Zeit.app"
```

Nur die App unter **Programme** starten. Die Kopie unter `desktop/macos/build/…` nicht parallel behalten.

Oder in Xcode: `LohnLabZeitActivity.xcodeproj` öffnen, Scheme **LohnLabZeitActivity**, Run.

## Erster Start

1. Am besten die signierte App nach `/Applications` kopieren (stabile Freigabe in macOS).
2. App starten. Anmeldung mit Microsoft oder E-Mail und Passwort, wie in der Web-App. Microsoft öffnet die Web-Anmeldung und übernimmt eine bestehende Sitzung. URL, Konto-ID und Token musst du nicht eintragen.
3. Für Fenstertitel: Systemeinstellungen → Datenschutz und Sicherheit → Bedienungshilfen → LohnLab Zeit einschalten.
4. Wenn der Schalter schon an ist, die App aber „Noch nicht erkannt“ zeigt: Eintrag entfernen (`−`), App beenden, App neu starten, wieder einschalten. Optional: `tccutil reset Accessibility de.lohnlab.zeit.activity`
5. Tracking (App-Name) läuft auch ohne Bedienungshilfen. Review in der Web-App unter Zeit.

## Download für Nutzer (Release)

Normale Nutzer laden eine **notarised DMG** (kein Mac App Store):

1. In der Web-App auf **Mac-App** klicken. Die Seite `/mac-app` erklärt die Nutzung. Der Button **Herunterladen** dort öffnet `/download/macos`, und diese Adresse leitet auf die aktuelle Datei. Die DMG liegt auch bei den [GitHub Releases](https://github.com/Lohnlab/lohnlab-zeit/releases) (`LohnLab-Zeit-x.y.z.dmg`).
2. DMG öffnen, **LohnLab Zeit** nach **Programme** ziehen.
3. App starten und mit Microsoft oder E-Mail und Passwort anmelden.
4. Bedienungshilfen freigeben (siehe oben).

Gatekeeper akzeptiert die App, wenn sie mit **Developer ID** signiert und bei Apple notarisisiert wurde.

## Release bauen (Maintainer)

Team-ID: `4B6CST538N`. Version steht in [`project.yml`](project.yml) (`MARKETING_VERSION`).

### Einmalig

1. Zertifikat **Developer ID Application** im [Apple Developer Portal](https://developer.apple.com/account/resources/certificates/list) oder über Xcode → Settings → Accounts → Manage Certificates anlegen und in die Keychain legen.
2. Prüfen: `security find-identity -v -p codesigning | grep 'Developer ID Application'`
3. App Store Connect API-Key (`.p8`, Key-ID, Issuer-UUID) anlegen.
4. `cp scripts/notarize.env.example .notarize.env` und Werte eintragen (Datei ist gitignored).

### DMG erzeugen

```sh
cd desktop/macos
./scripts/release-dmg.sh
```

Ergebnis unter `dist/LohnLab-Zeit-<version>.dmg` (Ordner `dist/` ist gitignored).

Nur lokal ohne Notary testen (Gatekeeper blockiert dann oft): `SKIP_NOTARY=1 ./scripts/release-dmg.sh`

### Auf GitHub veröffentlichen

```sh
VERSION=$(grep MARKETING_VERSION project.yml | head -1 | sed 's/.*"\(.*\)".*/\1/')
gh release create "desktop-macos-v${VERSION}" \
  "dist/LohnLab-Zeit-${VERSION}.dmg" \
  --repo Lohnlab/lohnlab-zeit \
  --title "LohnLab Zeit macOS ${VERSION}" \
  --notes "macOS-Menüleisten-App. DMG öffnen, App nach Programme ziehen, Bedienungshilfen freigeben."
```

## Datenschutz

Nur App-Bundle-ID, Fenstertitel, optional URL, Zeiten. Kein Seiteninhalt, keine Screenshots der Pixel, kein Keylogging. Siehe [lohnlab.de/datenschutz](https://lohnlab.de/datenschutz).
