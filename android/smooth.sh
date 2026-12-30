#!/bin/bash
# The way to the printer, tapped as in a recording from a phone: All tools, Print, Choose, a page range on the keyboard, the next page, Print, and Back from the phone's own print screen.
# The app looks at every frame of its print screen, and the whole way is filmed. Use: smooth.sh NAME [soft]   With "soft", trouble is written down but does not stop the test.
N=${1:-now}; SOFT=$2; O=tests/out; mkdir -p $O; P=com.insula.pdf; T=$O/smooth-$N.txt
say() { adb logcat -d | grep -oE "SMOOTH $1[^\"]*" | tail -1; }; wait() { for i in $(seq $2); do L=$(say "$1"); [ -n "$L" ] && { echo "$L"; return 0; }; sleep 1; done; return 1; }
end() { echo "$1" | tee $T; adb logcat -d | grep -oE 'SMOOTH .*' | tail -9 | tee -a $T; adb shell pkill -INT screenrecord; sleep 3; adb pull /sdcard/smooth.mp4 $O/smooth-$N.mp4 > /dev/null; adb shell settings put global animator_duration_scale 0; adb shell settings put global transition_animation_scale 0; adb shell settings put global window_animation_scale 0; adb shell am force-stop com.android.printspooler; adb shell am force-stop $P; [ "$2" = ok ] && exit 0; [ "$SOFT" = soft ] && { echo "::warning::android $N: $1"; exit 0; }; echo "::error::android $N: $1"; exit 1; }
for k in animator_duration_scale transition_animation_scale window_animation_scale; do adb shell settings put global $k 1; done
B=$(adb shell dumpsys window | grep -iE 'type=statusBars' | grep -oE 'frame=\[0,0\]\[[0-9]+,[0-9]+\]' | head -1 | grep -oE '[0-9]+\]$' | tr -d ']'); B=${B:-130}
tap() { local X=$(echo "$L" | grep -oE "$1=[0-9]+,[0-9]+" | grep -oE '[0-9]+,[0-9]+'); adb shell input tap ${X%,*} $((${X#*,}+B)); }
adb logcat -c; adb shell am force-stop $P; adb shell am start -W -n $P/.MainActivity --ez smooth true > /dev/null
wait tools 60 || end "the tools panel did not open"; adb shell screenrecord --time-limit 90 --bit-rate 6000000 /sdcard/smooth.mp4 & sleep 2
tap print; wait open 40 || end "the print screen did not open"; tap choose; wait keys 30 || end "the lower part did not ride on the keyboard"; adb exec-out screencap -p > $O/smooth-$N-keys.png
K=$L; adb shell input text 1-2; wait typed 25 || end "the page range was not taken"; L=$K; tap next; wait next 25 || end "the arrow did not work while the keyboard was open"; adb exec-out screencap -p > $O/smooth-$N-next.png
case "$L" in *lift=0px*) ;; *) end "the lower part did not come down: $L";; esac
tap go; TOP=; for i in $(seq 60); do H=$(say handed); TOP=$(adb shell dumpsys activity activities | grep -E "ResumedActivity" | head -1 | grep -oE "com\.[^ ]+"); case "$TOP" in *printspooler*) break;; esac; [ -z "$H" ] || end "the app's print screen went before the phone's was there: $H"; sleep .5; done
case "$TOP" in *printspooler*) ;; *) end "the phone's print screen did not open: $TOP";; esac
wait handed 8 || echo "the app keeps running under the phone's print screen"; sleep 6; adb exec-out screencap -p > $O/smooth-$N-system.png; adb shell input keyevent 4; sleep 1; wait handed 15 || end "the print screen stayed after going back"; sleep 2; adb exec-out screencap -p > $O/smooth-$N-back.png
case "$L" in *alone*) end "the app's print screen did not notice the phone's: $L";; esac; wait seen 5; S=$L
R=$(echo "$S" | sed 's/^SMOOTH seen //' | /usr/bin/python3 -c "
import json,sys; s=json.loads(sys.stdin.read().replace(chr(39),chr(34))); bad=[k for k,v in dict(blank=s['blank']>0,shine=s['shine']>0,size=s['low']<s['high']*.85,narrow=s['narrow']<.98,keyboard=s['steps']<3).items() if v]; print(' '.join(bad) or 'fine')"); [ "$R" = fine ] && end "smooth: $S" ok; end "not smooth ($R): $S"
