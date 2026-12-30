#!/bin/bash
# Opens the guide, taps Print as a person would and looks at what the phone shows. Use: print.sh NAME
N=${1:-now}; O=tests/out; mkdir -p $O; P=com.insula.pdf; A=$P/.MainActivity; W=$(adb shell wm size | grep -oE '[0-9]+x' | tail -1); W=${W%x}
pic() { adb exec-out screencap -p > $O/print-$N-$1.png; }
dump() { adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb shell cat /sdcard/u.xml | tr '>' '\n'; }
tap() { set -- $(dump | grep -E "(text|content-desc|resource-id)=\"$1\"" | tail -1 | grep -oE '\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | tr '][,' '   '); [ -n "$4" ] && adb shell input tap $((($1+$3)/2)) $((($2+$4)/2)) || echo "PRINT $N nothing to tap"; }
adb shell am force-stop $P; adb logcat -c; adb shell am start -W -n $A --ez guide true >/dev/null; sleep 20
tap "tgTools"; sleep 3; pic tools; tap "Print"; sleep 4; pic sheet; tap "Print"; sleep 12; pic system
F=$(adb shell dumpsys activity activities | grep -E "topResumedActivity|mResumedActivity|ResumedActivity" | head -2 | tr -s ' ' | tr '\n' ' '); echo "PRINT $N on top: $F" | tee $O/print-$N.txt
adb shell dumpsys print | head -40 >> $O/print-$N.txt; dump | grep -oE '(text|content-desc)="[^"]+"' | head -40 >> $O/print-$N.txt; adb logcat -d | grep -iE "AndroidRuntime|print|insula|chromium" | tail -80 >> $O/print-$N.txt
adb shell input keyevent 4; sleep 2; adb shell am force-stop $P
