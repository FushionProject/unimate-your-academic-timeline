#!/bin/sh
set -eu

source_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
output_dir=${1:-"$source_dir/../bin/macos"}
mkdir -p "$output_dir"
output_dir=$(CDPATH= cd -- "$output_dir" && pwd)
build_dir=$(mktemp -d "${TMPDIR:-/tmp}/unimate-macos.XXXXXX")
trap 'rm -rf -- "$build_dir"' EXIT

sdk=$(xcrun --sdk macosx --show-sdk-path)
app="$output_dir/UniMate Companion.app"
mkdir -p "$app/Contents/MacOS"

for arch in arm64 x86_64; do
    xcrun swiftc -O -parse-as-library -swift-version 5 -sdk "$sdk" -target "$arch-apple-macosx14.0" \
        -module-cache-path "$build_dir/module-cache" "$source_dir/Companion.swift" "$source_dir/CaptureRunner.swift" "$source_dir/CompanionChat.swift" "$source_dir/DockWindowLifecycle.swift" \
        -o "$build_dir/UniMateCompanion-$arch"
done

xcrun lipo -create "$build_dir/UniMateCompanion-arm64" "$build_dir/UniMateCompanion-x86_64" \
    -output "$app/Contents/MacOS/UniMateCompanion"
cp "$source_dir/Info.plist" "$app/Contents/Info.plist"
codesign --force --sign - --timestamp=none "$app"
codesign --verify --strict "$app"
printf '%s\n' "$app"
