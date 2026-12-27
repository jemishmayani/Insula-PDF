#!/bin/bash
# Gives the virtual phone a tablet's screen and takes pictures: upright, on its side, and with the keyboard. Then the self test runs at that size.
O=tests/out; P=com.insula.pdf; A=$P/.MainActivity; pic() { adb exec-out screencap -p > "$O/tablet-$1.png"; }
adb shell am force-stop $P; adb shell settings put system accelerometer_rotation 0; adb shell settings put system user_rotation 0; adb shell wm size 1600x2560; adb shell wm density 320; sleep 5
adb shell am start -W -n $A >/dev/null; sleep 15; pic home
adb shell am force-stop $P; adb shell am start -W -n $A --ez guide true >/dev/null; sleep 20; pic upright
adb shell settings put system user_rotation 1; sleep 6; pic side; adb shell wm size reset; adb shell wm density reset; sleep 6; pic phone-side; adb shell wm size 1600x2560; adb shell wm density 320; sleep 4
adb logcat -c; adb shell am force-stop $P; adb shell am start -W -n $A --ez selftest true >/dev/null; for i in $(seq 40); do adb logcat -d | grep -q 'SELFTEST ' && break; sleep 3; done; pic selftest
adb logcat -d | grep -oE "(SELFTEST|STEP) .*" | cut -c1-600 | tee $O/tablet.txt; adb logcat -d | grep -E "chromium|insula|AndroidRuntime|cr_" | tail -40 >> $O/tablet.txt
adb shell wm size reset; adb shell wm density reset; adb shell settings put system user_rotation 0
