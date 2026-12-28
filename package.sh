#!/bin/bash
# Build a self-contained macOS disk image from an explicit source allowlist.
# Default output is LOCAL QA ONLY. --release fails closed without Apple credentials.
set -euo pipefail
cd "$(dirname "$0")"
mode=${1:---local}
case "$mode" in
  --release) : "${DEVELOPER_ID:?Developer ID Application required}" "${NOTARY_PROFILE:?Keychain profile required}";;
  --local) ;;
  *) printf 'usage: ./package.sh [--local|--release]\n' >&2; exit 2;;
esac
arch=$(uname -m)
case "$arch" in
  arm64) cpu=arm64; expected=3c50870c74752340f1413be9b5005f1b1d71dbbe8e1a890a9425568614a75b5b;;
  x86_64) cpu=x64; expected=c31d8e8e0312aa534472f9bbc08745cc00df11ec32038a29a52c34a486478741;;
  *) exit 2;;
esac
version=v22.24.0
base="node-$version-darwin-$cpu"
mkdir -p build
out="$PWD/build"
stage=$(mktemp -d "${TMPDIR:?}/yuguang-package.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
mkdir "$stage/src" "$stage/image" "$stage/private"
cp LICENSE AIQuotaMenu.swift Language.swift Info.plist build.sh accounts.mjs quota.mjs deadlines.mjs grants.mjs rewards.mjs benefits.mjs profiles.mjs test.mjs "$stage/src/"
if [[ -n ${NODE_ARCHIVE:-} ]]; then
  cp "$NODE_ARCHIVE" "$stage/runtime.tar.gz"
else
  /usr/bin/curl -fsS --proto '=https' --max-time 180 "https://nodejs.org/dist/$version/$base.tar.gz" -o "$stage/runtime.tar.gz"
fi
(cd "$stage" && printf '%s  runtime.tar.gz\n' "$expected" | /usr/bin/shasum -a 256 -c - && tar -xzf runtime.tar.gz "$base/bin/node" "$base/LICENSE")
node="$stage/$base/bin/node"
codesign --verify --strict -R='anchor apple generic and certificate leaf[subject.OU] = "HX7739G8FX"' "$node"
export PATH="$stage/$base/bin:/usr/bin:/bin:/usr/sbin:/sbin"
unset NODE_OPTIONS NODE_PATH
(cd "$stage/src" && HOME="$stage/private" node --test --test-reporter=dot test.mjs && ./build.sh)
app="$stage/image/AIQuotaMenu.app"
ditto --noextattr --norsrc "$stage/src/build/AIQuotaMenu.app" "$app"
cp "$node" "$app/Contents/MacOS/node"
cp "$stage/$base/LICENSE" "$app/Contents/Resources/Node-LICENSE.txt"
cp PRIVACY.md "$app/Contents/Resources/PRIVACY.md"
ln -s /Applications "$stage/image/Applications"
name="Yuguang-2.0-beta2-$arch"
if [[ "$mode" == --release ]]; then
  codesign --force --options runtime --timestamp --sign "$DEVELOPER_ID" "$app"
  codesign --verify --strict -R='anchor apple generic and certificate leaf[field.1.2.840.113635.100.6.1.13] exists' "$app"
else
  name="$name-local-only"
  codesign --force --sign - "$app"
fi
codesign --verify --deep --strict "$app"
[[ $("$app/Contents/MacOS/node" -p 'process.version') == "$version" ]]
hdiutil create -quiet -format UDZO -fs HFS+ -volname '余光 2.0 Beta' -srcfolder "$stage/image" "$stage/$name.dmg"
if [[ "$mode" == --release ]]; then
  codesign --timestamp -s "$DEVELOPER_ID" "$stage/$name.dmg"
  xcrun notarytool submit "$stage/$name.dmg" --keychain-profile "$NOTARY_PROFILE" --wait
  xcrun stapler staple "$stage/$name.dmg"
  xcrun stapler validate "$stage/$name.dmg"
  spctl --assess --type open --context context:primary-signature --verbose=2 "$stage/$name.dmg"
fi
hdiutil verify -quiet "$stage/$name.dmg"
mv "$stage/$name.dmg" "$out/"
(cd "$out" && shasum -a 256 "$name.dmg" | tee "$name.dmg.sha256")
