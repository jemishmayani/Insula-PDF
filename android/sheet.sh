#!/bin/bash
# The same steps as in a recording from a phone: Settings, Updates and about, Keyboard shortcuts, then a finger pulls the panel down by its handle.
# Use: sheet.sh NAME [soft]   With "soft", trouble is written down but does not stop the test.
N=${1:-now}; O=tests/out; mkdir -p $O; P=com.insula.pdf; H=$(adb shell wm size | grep -oE 'x[0-9]+' | tail -1 | tr -d x); W=$(adb shell wm size | grep -oE '[0-9]+x' | tail -1 | tr -d x)
end() { echo "SHEET $N $1" | tee $O/sheet-$N.txt; adb shell settings put global animator_duration_scale 0; adb logcat -d | grep -oE 'SHEET .*' | tail -8 | tee -a $O/sheet-$N.txt; [ "$2" = ok ] && exit 0; [ "$SOFT" = soft ] && { echo "::warning::android $N: $1"; exit 0; }; echo "::error::android $N: $1"; exit 1; }; SOFT=$2
say() { adb logcat -d | grep -oE "SHEET $1[^\"]*" | tail -1; }; wait() { for i in $(seq $2); do L=$(say "$1"); [ -n "$L" ] && return 0; sleep 1; done; return 1; }
adb shell settings put global animator_duration_scale 1; adb logcat -c; adb shell am force-stop $P; adb shell am start -W -n $P/.MainActivity --ez sheet true > /dev/null
wait open 60 || end "the panel did not open"; sleep 1; adb exec-out screencap -p > $O/android-sheet-$N.png
case "$L" in *"count=2"*"fits=true"*) ;; *) end "the panel does not fit: $L";; esac
B=$(adb shell dumpsys window | grep -iE 'type=statusBars' | grep -oE 'frame=\[0,0\]\[[0-9]+,[0-9]+\]' | head -1 | grep -oE '[0-9]+\]$' | tr -d ']'); Y=$(($(echo "$L" | grep -oE 'handle=[0-9]+' | tr -dc 0-9)+${B:-130})); echo "handle at $Y, status bar ${B:-unknown}"
adb shell input swipe $((W/2)) $Y $((W/2)) $((Y+H*3/100)) 700; sleep 2; [ -z "$(say pulled)" ] || end "a short pull closed the panel"
adb shell input swipe $((W/2)) $Y $((W/2)) $((Y+H*40/100)) 900; wait pulled 8 || end "pulling the handle did not close the panel"; sleep 1; adb exec-out screencap -p > $O/android-sheet-pulled-$N.png
case "$L" in *"settings=true"*) end "opened, sprang back, pulled down, Settings still open" ok;; *) end "Settings did not stay open: $L";; esac
