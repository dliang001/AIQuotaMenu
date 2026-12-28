#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
APP="$PWD/build/AIQuotaMenu.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
plutil -lint Info.plist
cp LICENSE "$APP/Contents/Resources/LICENSE.txt"
cp Info.plist "$APP/Contents/Info.plist"
node --check accounts.mjs
node --check quota.mjs
node --check deadlines.mjs
node --check grants.mjs
node --check rewards.mjs
node --check benefits.mjs
node --check profiles.mjs
cp accounts.mjs quota.mjs deadlines.mjs grants.mjs rewards.mjs benefits.mjs profiles.mjs "$APP/Contents/Resources/"
xcrun swiftc -parse-as-library -swift-version 5 -target "$(uname -m)-apple-macosx14.0" -O -framework SwiftUI -framework AppKit -framework ServiceManagement AIQuotaMenu.swift Language.swift -o "$APP/Contents/MacOS/AIQuotaMenu"
codesign -fs - --identifier app.aiquotamenu.desktop "$APP"
codesign -v --strict "$APP"
if [[ "${1:-}" == '--install' ]]; then
  dest="$HOME/Applications/AIQuotaMenu.app"
  if [[ -e "$dest" ]]; then
    [[ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$dest/Contents/Info.plist")" == 'app.aiquotamenu.desktop' ]] || { printf 'Unexpected existing bundle\n'; exit 1; }
    if pgrep -x AIQuotaMenu >/dev/null; then printf 'Quit AIQuotaMenu before updating\n'; exit 1; fi
  fi
  mkdir -p "$HOME/Applications"
  ditto "$APP" "$dest"
  codesign -v --strict "$dest"
  printf 'Installed: %s\n' "$dest"
fi
