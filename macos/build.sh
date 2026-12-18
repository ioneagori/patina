#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build dist
work=$(mktemp -d "$PWD/build/mac.XXXXXX")
app="$work/Patina.app"
mkdir -p "$app/Contents/"{MacOS,Resources}
cp macos/Info.plist "$app/Contents/"
plutil -lint "$app/Contents/Info.plist"
cp -R web LICENSE assets/update-public.txt "$app/Contents/Resources/"
iconutil -c icns assets/Patina.iconset -o "$app/Contents/Resources/Patina.icns"
for arch in arm64 x86_64; do
  xcrun swiftc -O -swift-version 5 -target "$arch-apple-macos13.0" macos/main.swift macos/Updates.swift macos/Output.swift -o "$work/$arch"
done
exe="$app/Contents/MacOS/Patina"
lipo -create "$work/arm64" "$work/x86_64" -output "$exe"
lipo "$exe" -verify_arch arm64 x86_64
codesign --force --sign - --timestamp=none "$app"
codesign --verify --strict --verbose "$app"
if [[ "${1:-}" == "--test" ]]; then "$exe" --smoke-test; fi
pkg=dist/Patina-macOS-universal.pkg
pkgbuild --component "$app" --install-location /Applications --identifier io.github.ioneagori.patina --version 1.29.2 "$pkg"
pkgutil --payload-files "$pkg" > "$work/files"
grep 'Patina.app/Contents/Resources/Patina.icns' "$work/files"
grep 'Patina.app/Contents/MacOS/Patina' "$work/files"
shasum -a 256 "$pkg"
