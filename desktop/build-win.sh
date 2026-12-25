#!/bin/bash
# Builds the Windows app folder and its installer. Works on Linux and macOS with makensis (nsis) installed.
set -e; cd "$(dirname "$0")/.."
npx electron-builder --win dir --x64 --publish never
L=$PWD/dist/uninstall-list.nsh; (cd dist/win-unpacked; find . -type f -printf '  Delete "$INSTDIR\\%P"\n' | tr / '\\'; find . -mindepth 1 -depth -type d -printf '  RMDir "$INSTDIR\\%P"\n' | tr / '\\') > "$L"
cd desktop; makensis -V2 "-DSRC=$PWD/../dist/win-unpacked" "-DLIST=$L" "-DOUT=$PWD/../dist/Insula-PDF-$(node -p "require('../package.json').version")-Setup-Windows.exe" installer.nsi
