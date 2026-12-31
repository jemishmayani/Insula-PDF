#!/bin/bash
# Several photos sent to the app at once must become one PDF, and a picture shared from the app must arrive as a picture.
O=tests/out; mkdir -p $O; P=com.insula.pdf; end() { adb logcat -d | grep -E "MANY|AndroidRuntime|insula" | tail -20; echo "::error::android: $1"; exit 1; }
say() { adb logcat -d | grep -oE "MANY $1[^\"]*" | tail -1; }; wait() { for i in $(seq $2); do [ -n "$(say "$1")" ] && return 0; sleep 1; done; return 1; }
adb logcat -c; adb shell am force-stop $P; adb shell am start -W -n $P/.MainActivity --ez many true > /dev/null
wait pages 60 || end "two photos sent at once did not open"; adb exec-out screencap -p > $O/android-many.png; case "$(say pages)" in *pages=2*) ;; *) end "two photos sent at once gave $(say pages)";; esac
wait shared 20 || end "sharing a picture failed"; for i in $(seq 10); do D=$(adb shell dumpsys activity activities | grep -oE 'typ=[a-z]+/[a-z0-9.+-]+|act=android.intent.action.CHOOSER' | sort -u | tr '\n' ' '); case "$D" in *CHOOSER*) break;; esac; sleep 1; done; sleep 2; adb exec-out screencap -p > $O/android-share.png
echo "SHARE $D"; K=$(adb logcat -d | grep -oE "SHARED [a-z/+.-]+" | tail -1); [ "$K" = "SHARED image/png" ] || end "a picture was shared as: $K"; case "$D" in *CHOOSER*) ;; *) end "the share screen did not open: $D";; esac
adb shell input keyevent 4; adb shell am force-stop $P; echo "SHARE $(say pages), a picture is shared as a picture"
