#!/bin/bash
# Installs the app on the connected (virtual) phone, opens it twice and takes pictures.
mkdir -p tests/out; adb install -r dist/Insula-PDF-Android.apk || { echo "::error::android: install failed"; exit 1; }
adb logcat -c; adb shell am start -W -n com.insula.pdf/.MainActivity; sleep 25; adb exec-out screencap -p > tests/out/android-home.png
adb shell am force-stop com.insula.pdf; adb shell am start -W -n com.insula.pdf/.MainActivity --ez guide true; sleep 25; adb exec-out screencap -p > tests/out/android-pdf.png
adb logcat -d > /tmp/log.txt; grep -E "chromium|AndroidRuntime|insula" /tmp/log.txt | tail -60 > tests/out/android.txt
if grep -q "FATAL EXCEPTION" /tmp/log.txt || ! adb shell pidof com.insula.pdf > /dev/null; then echo "::error::android: the app crashed: $(grep -A4 'FATAL EXCEPTION' /tmp/log.txt | tr '\n' ' ' | cut -c1-600)"; exit 1; fi
