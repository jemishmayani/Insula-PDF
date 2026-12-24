#!/bin/bash
# Builds the macOS apps from any system. RCODESIGN points at the open source rcodesign tool, used for the ad-hoc signature Apple silicon needs.
set -e; cd "$(dirname "$0")/.."; rm -rf dist/stage; mkdir -p dist/stage; cp -r src package.json dist/stage; mkdir dist/stage/desktop; cp desktop/*.js desktop/icon.png dist/stage/desktop
for A in arm64 x64; do
  npx electron-packager dist/stage "Insula PDF" --platform=darwin --arch=$A --out=dist --overwrite --asar --icon=desktop/icon.icns --app-bundle-id=com.insula.pdf --app-category-type=public.app-category.productivity --electron-version=$(node -p "require('./package.json').devDependencies.electron") --extend-info=desktop/mac-types.plist
  ${RCODESIGN:-rcodesign} sign "dist/Insula PDF-darwin-$A/Insula PDF.app" > /dev/null
  (cd "dist/Insula PDF-darwin-$A" && zip -qry -9 "../Insula-PDF-Mac-$([ $A = arm64 ] && echo Apple-silicon || echo Intel).zip" "Insula PDF.app")
done; rm -rf dist/stage
