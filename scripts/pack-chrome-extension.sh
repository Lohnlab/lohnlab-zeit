#!/bin/sh
# Pack the Chrome extension for the Web Store. The ZIP contains the files of
# extension/, not the outer repository folder.
set -eu
root=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
out="$root/extension/store/lohnlab-zeit-extension.zip"
mkdir -p "$root/extension/store"
rm -f "$out"
cd "$root/extension"
zip -r "$out" manifest.json icons src _locales -x '*.DS_Store'
echo "$out"
