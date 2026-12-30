#!/bin/bash
# Prints the guide: the app's preview, then the phone's own print screen, which must show the pages. Use: print.sh NAME [soft] [old]
N=${1:-now}; O=tests/out; mkdir -p $O; P=com.insula.pdf; X=""; [ "$3" = old ] && X="--ez old true"; T=$O/print-$N$3.txt
pic() { adb exec-out screencap -p > $O/print-$N$3-$1.png; }; say() { adb logcat -d | grep -oE "PRINT $1[^\"]*" | tail -1; }; wait() { for i in $(seq $2); do L=$(say "$1"); [ -n "$L" ] && return 0; sleep 1; done; return 1; }
adb logcat -c; adb shell am force-stop $P; adb shell am start -W -n $P/.MainActivity --ez print true $X > /dev/null
wait preview 60; echo "$L" | tee $T; sleep 1; adb exec-out screencap -p > $O/print-$N$3-preview.png; wait handed 30; echo "$L" | tee -a $T; sleep 14; adb exec-out screencap -p > $O/print-$N$3-system.png
TOP=$(adb shell dumpsys activity activities | grep -E "ResumedActivity" | head -1 | grep -oE "com\.[^ ]+"); echo "on top: $TOP" | tee -a $T
adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb shell cat /sdcard/u.xml | tr '>' '\n' | grep -oE '(text|content-desc)="[^"]+"' | cut -c1-120 | head -30 | tee -a $T
adb logcat -d | grep -iE "AndroidRuntime|print|chromium" | grep -vE "uiautomator|RuntimeInit|boot image|profiling" | tail -60 | cut -c1-300 >> $T; adb shell am force-stop com.android.printspooler; adb shell am force-stop $P
case "$TOP" in *printspooler*) echo "PRINT $N ok";; *) [ "$2" = soft ] && { echo "::warning::android $N: the print screen did not open"; exit 0; }; echo "::error::android $N: the print screen did not open ($L, $TOP)"; exit 1;; esac
