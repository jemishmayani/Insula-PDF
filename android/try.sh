#!/bin/bash
# Installs the app on the connected (virtual) phone, opens it, and takes pictures.
mkdir -p tests/out; adb install -r dist/Insula-PDF-*-Android.apk || { echo "::error::android: install failed"; exit 1; }
A=com.insula.pdf/.MainActivity; pic() { adb exec-out screencap -p > "tests/out/android-$1.png"; }
adb logcat -c; adb shell am start -W -n $A; sleep 25; pic home
# The same steps as in the recording of 29 December: Settings, Updates and about, Keyboard shortcuts, then the handle is pulled down.
at() { adb shell uiautomator dump /sdcard/u.xml > /dev/null 2>&1; adb shell cat /sdcard/u.xml | tr '>' '\n' | grep -E "(text|content-desc)=\"$1" | tail -1 | grep -oE '\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | tr '][,' '   '; }
# The first looks can come back empty, because the page only describes itself once somebody asks.
spot() { for i in 1 2 3 4 5 6 7 8; do B=$(at "$1"); [ -n "$B" ] && return 0; sleep 2; done; return 1; }
press() { spot "$1" || { echo "::error::android: '$1' is not on the screen. What is: $(adb shell cat /sdcard/u.xml | grep -oE '(text|content-desc|resource-id)="[^"]{1,40}"' | sort -u | head -40 | tr '\n' ' ')"; pic lost; exit 1; }; set -- $B; adb shell input tap $((($1+$3)/2)) $((($2+$4)/2)); sleep 2; }
S=$(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1); W=${S%x*}; H=${S#*x}; press "Settings"; press "Updates and about"; press "Keyboard shortcuts"; pic sheet
spot "Find any command" || { echo "::error::android: the list of shortcuts did not open"; exit 1; }; set -- $B; Y=$(($2-H*7/100)); adb shell input swipe $((W/2)) $Y $((W/2)) $((Y+H*40/100)) 350; sleep 2; pic sheet-pulled
spot "Keyboard shortcuts" || { echo "::error::android: Settings did not stay open under the sheet"; exit 1; }; adb shell cat /sdcard/u.xml | grep -q 'Find any command' && { echo "::error::android: pulling the handle did not close the sheet"; exit 1; }; echo "SHEET opened, pulled down, Settings still open"
adb shell am force-stop com.insula.pdf; adb shell am start -W -n $A --ez guide true; sleep 25; pic pdf
# The keyboard: open it for a search, close it, and make sure the page fills the screen again.
S=$(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1); W=${S%x*}; H=${S#*x}
adb shell input tap $((W*71/100)) $((H*9/100)); sleep 4; pic keyboard; adb shell input keyevent 4; sleep 3; pic after-keyboard
adb shell am force-stop com.insula.pdf; adb shell am start -W -n $A --ez selftest true; sleep 40; pic selftest
adb logcat -d > /tmp/log.txt; grep -E "chromium|AndroidRuntime|insula" /tmp/log.txt | tail -60 > tests/out/android.txt
R=$(grep -o "SELFTEST .*" /tmp/log.txt | tail -1); echo "$R"
if grep -q "FATAL EXCEPTION" /tmp/log.txt || ! adb shell pidof com.insula.pdf > /dev/null; then echo "::error::android: the app crashed: $(grep -A4 'FATAL EXCEPTION' /tmp/log.txt | tr '\n' ' ' | cut -c1-600)"; exit 1; fi
case "$R" in *"pages=3"*"Test page 2 Foot 2"*) ;; *) echo "::error::android: making a PDF failed: $R"; exit 1;; esac
case "$R" in *"helper=beside"*) ;; *) echo "::error::android: the helper did not start: $R"; exit 1;; esac
case "$R" in *"words=480/480"*"heads=Chapter 1@"*"Chapter 3@"*) ;; *) echo "::error::android: drawing a book lost something: $R"; exit 1;; esac
case "$R" in *"cam=true"*"edge=ok:made"*"grab=ok,notpdf,secure"*) ;; *) echo "::error::android: camera, page finding or web address failed: $R"; exit 1;; esac
# The document scanner: allow the camera, open it, and take a picture of the screen (the virtual phone shows a pretend room).
adb shell pm grant com.insula.pdf android.permission.CAMERA; adb logcat -c; adb shell am force-stop com.insula.pdf; adb shell am start -W -n $A --ez scan true; for i in $(seq 25); do adb logcat -d | grep -q "CAMERA [0-9]" && break; sleep 2; done; sleep 3; pic scan; adb logcat -d | grep -oE "(CAMERA [0-9]+x[0-9]+|camera [A-Za-z].*)" | tail -3
adb logcat -d | grep -qE "CAMERA [1-9][0-9]*x[1-9]" || { echo "::error::android: the document scanner got no camera picture: $(adb logcat -d | grep -E "camera |cr_VideoCapture|CameraService|CameraDevice|cr_.*[Cc]amera" | tail -12 | cut -c1-170 | tr "\n" "|") cameras: $(adb shell dumpsys media.camera | grep -m1 "Number of camera devices")"; exit 1; }
/usr/bin/python3 - <<'P' || { echo "::error::android: part of the screen stayed empty after the keyboard closed"; exit 1; }
import subprocess,sys
from PIL import Image
a,b=[Image.open(f'tests/out/android-{n}.png').convert('RGB') for n in ('pdf','after-keyboard')]; w,h=a.size
row=lambda i,y:[i.getpixel((x,y)) for x in range(0,w,w//40)]
bad=sum(sum(abs(p-q) for p,q in zip(c,d))>60 for y in (h*90//100,h*93//100) for c,d in zip(row(a,y),row(b,y)))
print('different points in the bottom bar:',bad); sys.exit(bad>16)
P
# The page fills the screen after the keyboard, in many ways, and mends itself when it does not.
bash android/keys.sh now || exit 1
