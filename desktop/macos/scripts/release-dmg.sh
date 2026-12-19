#!/usr/bin/env bash
# Build a Developer-ID-signed, notarised DMG for LohnLab Zeit (macOS).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPO_ROOT="$(cd "$ROOT/../.." && pwd)"
cd "$ROOT"

TEAM_ID="${APPLE_TEAM_ID:-4B6CST538N}"
SCHEME="LohnLabZeitActivity"
APP_NAME="LohnLab Zeit"
BUNDLE_ID="de.lohnlab.zeit.activity"
DIST="$ROOT/dist"
DERIVED="$ROOT/build-release"
ENV_FILE="$ROOT/.notarize.env"

red() { printf '\033[31m%s\033[0m\n' "$*" >&2; }
green() { printf '\033[32m%s\033[0m\n' "$*"; }
info() { printf '%s\n' "$*"; }

die() {
  red "error: $*"
  exit 1
}

# --- Credentials -------------------------------------------------------------

if [[ -f "$ENV_FILE" ]]; then
  # shellcheck disable=SC1090
  set -a
  # shellcheck disable=SC1091
  source "$ENV_FILE"
  set +a
fi

find_developer_id() {
  if [[ -n "${DEVELOPER_ID_NAME:-}" ]]; then
    printf '%s' "$DEVELOPER_ID_NAME"
    return
  fi
  security find-identity -v -p codesigning 2>/dev/null \
    | sed -n 's/.*"\(Developer ID Application:.*\)"/\1/p' \
    | head -1
}

DEVELOPER_ID="$(find_developer_id || true)"
if [[ -z "$DEVELOPER_ID" ]]; then
  red "Kein Zertifikat „Developer ID Application“ in der Keychain."
  info ""
  info "Einmalig anlegen:"
  info "  1. https://developer.apple.com/account/resources/certificates/list"
  info "  2. „+“ → Developer ID Application → Team $TEAM_ID"
  info "  3. Oder Xcode → Settings → Accounts → $TEAM_ID → Manage Certificates → +"
  info "     → Developer ID Application"
  info "  4. Danach: security find-identity -v -p codesigning | grep 'Developer ID'"
  info ""
  info "Vorlage für Notary: scripts/notarize.env.example → ../.notarize.env"
  exit 1
fi

info "Signatur: $DEVELOPER_ID"

NEED_NOTARY=1
if [[ "${SKIP_NOTARY:-}" == "1" ]]; then
  NEED_NOTARY=0
  red "SKIP_NOTARY=1: DMG ohne Notarisierung (nur für lokale Tests)."
fi

if [[ "$NEED_NOTARY" -eq 1 ]]; then
  [[ -n "${APPLE_API_KEY_PATH:-}" && -f "${APPLE_API_KEY_PATH}" ]] || die "APPLE_API_KEY_PATH fehlt oder Datei nicht lesbar (.notarize.env)."
  [[ -n "${APPLE_API_KEY_ID:-}" ]] || die "APPLE_API_KEY_ID fehlt (.notarize.env)."
  [[ -n "${APPLE_API_ISSUER:-}" ]] || die "APPLE_API_ISSUER fehlt (.notarize.env)."
fi

# --- Version -----------------------------------------------------------------

VERSION="$(grep -E '^\s+MARKETING_VERSION:' "$ROOT/project.yml" | head -1 | sed 's/.*"\(.*\)".*/\1/')"
BUILD="$(grep -E '^\s+CURRENT_PROJECT_VERSION:' "$ROOT/project.yml" | head -1 | sed 's/.*"\(.*\)".*/\1/')"
[[ -n "$VERSION" ]] || VERSION="0.1.0"
[[ -n "$BUILD" ]] || BUILD="1"
DMG_NAME="LohnLab-Zeit-${VERSION}.dmg"
TAG="desktop-macos-v${VERSION}"

info "Version $VERSION ($BUILD) → $DMG_NAME"

# --- Clean -------------------------------------------------------------------

rm -rf "$DIST" "$DERIVED"
mkdir -p "$DIST"

# Regenerate Xcode project if xcodegen is available
if command -v xcodegen >/dev/null 2>&1; then
  (cd "$ROOT" && xcodegen generate)
elif [[ -x /tmp/xcodegen/xcodegen/bin/xcodegen ]]; then
  (cd "$ROOT" && /tmp/xcodegen/xcodegen/bin/xcodegen generate)
fi

# --- Build -------------------------------------------------------------------

info "Release-Build…"
# CODE_SIGN_INJECT_BASE_ENTITLEMENTS=NO: sonst injiziert Xcode get-task-allow,
# und Apple Notary lehnt ab.
xcodebuild \
  -scheme "$SCHEME" \
  -configuration Release \
  -derivedDataPath "$DERIVED" \
  -destination "platform=macOS" \
  DEVELOPMENT_TEAM="$TEAM_ID" \
  CODE_SIGN_STYLE=Manual \
  CODE_SIGN_IDENTITY="$DEVELOPER_ID" \
  OTHER_CODE_SIGN_FLAGS="--timestamp" \
  ENABLE_HARDENED_RUNTIME=YES \
  CODE_SIGN_INJECT_BASE_ENTITLEMENTS=NO \
  build

APP_SRC="$DERIVED/Build/Products/Release/${APP_NAME}.app"
[[ -d "$APP_SRC" ]] || die "App nicht gefunden: $APP_SRC"

APP_DST="$DIST/${APP_NAME}.app"
ditto "$APP_SRC" "$APP_DST"

info "Codesign prüfen…"
codesign --verify --deep --strict --verbose=2 "$APP_DST"
codesign -dv --verbose=4 "$APP_DST" 2>&1 | grep -E "Authority|TeamIdentifier|Runtime" || true
if codesign -d --entitlements :- "$APP_DST" 2>/dev/null | grep -q 'get-task-allow'; then
  die "Release enthält noch get-task-allow (Notary würde ablehnen)."
fi

# --- Notary ------------------------------------------------------------------

if [[ "$NEED_NOTARY" -eq 1 ]]; then
  ZIP="$DIST/LohnLab-Zeit-${VERSION}-for-notary.zip"
  info "ZIP für Notary…"
  ditto -c -k --keepParent "$APP_DST" "$ZIP"

  KEY_DIR="$(mktemp -d)"
  cleanup_key() { rm -rf "$KEY_DIR"; }
  trap cleanup_key EXIT
  # notarytool expects AuthKey_<KEYID>.p8 in --key path parent named correctly
  KEY_COPY="$KEY_DIR/AuthKey_${APPLE_API_KEY_ID}.p8"
  cp "$APPLE_API_KEY_PATH" "$KEY_COPY"

  info "Notary submit (kann einige Minuten dauern)…"
  NOTARY_OUT="$(mktemp)"
  if ! xcrun notarytool submit "$ZIP" \
    --key "$KEY_COPY" \
    --key-id "$APPLE_API_KEY_ID" \
    --issuer "$APPLE_API_ISSUER" \
    --wait 2>&1 | tee "$NOTARY_OUT"; then
    die "notarytool submit ist fehlgeschlagen."
  fi
  if ! grep -q 'status: Accepted' "$NOTARY_OUT"; then
    SUB_ID="$(sed -n 's/.*id: \([0-9a-f-]\{36\}\).*/\1/p' "$NOTARY_OUT" | head -1)"
    if [[ -n "$SUB_ID" ]]; then
      red "Notary-Log:"
      xcrun notarytool log "$SUB_ID" \
        --key "$KEY_COPY" \
        --key-id "$APPLE_API_KEY_ID" \
        --issuer "$APPLE_API_ISSUER" || true
    fi
    rm -f "$NOTARY_OUT"
    die "Notary hat nicht Accepted gemeldet."
  fi
  rm -f "$NOTARY_OUT"

  info "Staple…"
  xcrun stapler staple "$APP_DST"
  xcrun stapler validate "$APP_DST"
  rm -f "$ZIP"
  trap - EXIT
  cleanup_key
else
  info "Notary übersprungen."
fi

# --- DMG ---------------------------------------------------------------------

info "DMG bauen…"
STAGE="$DIST/dmg-stage"
rm -rf "$STAGE"
mkdir -p "$STAGE"
ditto "$APP_DST" "$STAGE/${APP_NAME}.app"
ln -s /Applications "$STAGE/Programme"

DMG_TMP="$DIST/pack.tmp.dmg"
DMG_OUT="$DIST/$DMG_NAME"
rm -f "$DMG_TMP" "$DMG_OUT"

hdiutil create \
  -volname "LohnLab Zeit" \
  -srcfolder "$STAGE" \
  -ov -format UDZO \
  -imagekey zlib-level=9 \
  "$DMG_OUT"
rm -rf "$STAGE"
rm -f "$DMG_TMP"

if [[ "$NEED_NOTARY" -eq 1 ]]; then
  # Sign the DMG as well (recommended)
  codesign --force --sign "$DEVELOPER_ID" --timestamp "$DMG_OUT" || true
fi

# --- Assess ------------------------------------------------------------------

info "Gatekeeper-Check (App)…"
if [[ "$NEED_NOTARY" -eq 1 ]]; then
  spctl --assess --type execute --verbose=4 "$APP_DST" || red "spctl meldete einen Hinweis (manuell prüfen)."
else
  info "(ohne Notary wird spctl --assess oft scheitern; erwartet)"
fi

green "Fertig:"
info "  App: $APP_DST"
info "  DMG: $DMG_OUT"
info ""
info "GitHub Release (Beispiel):"
info "  gh release create $TAG \"$DMG_OUT\" \\"
info "    --repo Lohnlab/lohnlab-zeit \\"
info "    --title \"LohnLab Zeit macOS $VERSION\" \\"
info "    --notes \"macOS-Menüleisten-App. DMG öffnen, App nach Programme ziehen, Bedienungshilfen freigeben.\""
