#!/bin/bash
# Installs the app on the connected (virtual) phone, opens it, and takes pictures.
mkdir -p tests/out; adb install -r dist/Insula-PDF-*-Android.apk || { echo "::error::android: install failed"; exit 1; }
A=com.insula.pdf/.MainActivity; pic() { adb exec-out screencap -p > "tests/out/android-$1.png"; }
# The document scanner: allow the camera, open it, and take a picture of the screen (the virtual phone shows a pretend room).
adb shell pm grant com.insula.pdf android.permission.CAMERA; adb logcat -c; adb shell am force-stop com.insula.pdf; adb shell am start -W -n $A --ez scan true; for i in $(seq 25); do adb logcat -d | grep -q "CAMERA [0-9]" && break; sleep 2; done; sleep 3; pic scan; adb logcat -d | grep -oE "(CAMERA [0-9]+x[0-9]+|camera [A-Za-z].*)" | tail -3
adb logcat -d | grep -qE "CAMERA [1-9][0-9]*x[1-9]" || { echo "::error::android: the document scanner got no camera picture: $(adb logcat -d | grep -E "INSCAM|camera |cr_|CONSOLE" | cut -c32- | tail -30 | cut -c1-210 | tr "\n" "|") cameras: $(adb shell dumpsys media.camera | grep -m1 "Number of camera devices")"; exit 1; }
