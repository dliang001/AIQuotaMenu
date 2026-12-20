#!/bin/bash
# Join the test entry point into the same Swift file to keep app types private.
set -euo pipefail
cd "$(dirname "$0")"
t=$(mktemp -d "${TMPDIR:?}/yuguang-tests.XXXXXXXX")
trap 'rm -rf -- "$t"' EXIT
node -e '
const fs=require("node:fs");const src=fs.readFileSync("AIQuotaMenu.swift","utf8");
const pos=src.indexOf("@main private struct Entry {");if(pos<0)throw Error("Missing entry");
const body=src.slice(0,pos).replaceAll("UserDefaults.standard","TestStore.prefs");
fs.writeFileSync(process.argv[1],body+"\n"+fs.readFileSync("PrivacyChecks.swift","utf8"));' "$t/Combined.swift"
xcrun swiftc -parse-as-library -swift-version 5 -target "$(uname -m)-apple-macosx14.0" -framework SwiftUI -framework AppKit -framework ServiceManagement "$t/Combined.swift" Language.swift -o "$t/check"
"$t/check" "$t"
