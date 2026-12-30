#!/bin/bash
# Prints the guide: the app's preview, then the phone's own print screen, which must show the pages. Use: print.sh NAME [soft]
N=${1:-now}; O=tests/out; mkdir -p $O; P=com.insula.pdf; T=$O/print-$N.txt
say() { adb logcat -d | grep -oE "PRINT $1[^\"]*" | tail -1; }; wait() { for i in $(seq $2); do L=$(say "$1"); [ -n "$L" ] && return 0; sleep 1; done; return 1; }
adb logcat -c; adb shell am force-stop $P; adb shell am start -W -n $P/.MainActivity --ez print true > /dev/null
wait heavy 90; echo "$L" | tee $T; wait preview 60; echo "$L" | tee -a $T; wait setup 30; echo "$L" | tee -a $T; case "$L" in *"2 of"*|*"on "*sheets*) ;; *) echo "::warning::android $N: two pages did not go on a sheet: $L";; esac; adb exec-out screencap -p > $O/print-$N-preview.png; wait handed 30; echo "$L" | tee -a $T; sleep 14; adb exec-out screencap -p > $O/print-$N-system.png
TOP=$(adb shell dumpsys activity activities | grep -E "ResumedActivity" | head -1 | grep -oE "com\.[^ ]+"); echo "on top: $TOP" | tee -a $T
adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb shell cat /sdcard/u.xml | tr '>' '\n' | grep -oE '(text|content-desc)="[^"]+"' | cut -c1-120 | head -30 | tee -a $T
adb logcat -d | grep -iE "AndroidRuntime|print|chromium" | grep -vE "uiautomator|RuntimeInit|boot image|profiling" | tail -60 | cut -c1-300 >> $T; adb shell am force-stop com.android.printspooler; adb shell am force-stop $P
RED=$(/usr/bin/python3 -c "
from PIL import Image; i=Image.open('$O/print-$N-system.png').convert('RGB'); w,h=i.size; print(sum(1 for y in range(0,h,2) for x in range(0,w,2) if (lambda c:c[0]>170 and c[1]<90 and c[2]<90)(i.getpixel((x,y)))))"); echo "red points from the marks: $RED" | tee -a $T
case "$TOP" in *printspooler*) [ "$RED" -gt 60 ] && { echo "PRINT $N ok"; exit 0; }; [ "$2" = soft ] && { echo "::warning::android $N: the marks are missing on the print screen"; exit 0; }; echo "::error::android $N: the marks are missing on the print screen"; exit 1;; *) [ "$2" = soft ] && { echo "::warning::android $N: the print screen did not open"; exit 0; }; echo "::error::android $N: the print screen did not open ($L, $TOP)"; exit 1;; esac
