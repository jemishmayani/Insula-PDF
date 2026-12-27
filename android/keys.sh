#!/bin/bash
# Opens and closes the keyboard in many ways and checks that the page fills the whole screen afterwards.
# Use: keys.sh NAME [soft]   With "soft", trouble is written down but does not stop the test.
N=${1:-now}; O=tests/out; mkdir -p $O; P=com.insula.pdf; A=$P/.MainActivity; bad=0
at() { adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb shell cat /sdcard/u.xml | tr '>' '\n' | grep -E "(text|content-desc|hint|resource-id)=\"$1\"" | tail -1 | grep -oE '\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | tr '][,' '   '; }
tap() { set -- $(at "$1"); [ -n "$4" ] && adb shell input tap $((($1+$3)/2)) $((($2+$4)/2)); }
S=$(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1); W=${S%x*}; H=${S#*x}
keys() { adb shell dumpsys input_method | grep -oE 'mInputShown=(true|false)' | head -1; }
# The page number fades away by itself, so the tap can miss. Nothing is typed until the keyboard is really open.
page() { for i in 1 2 3 4; do adb shell input swipe $((W/2)) $((H*6/10)) $((W/2)) $((H*5/10)) 150; sleep 1; tap pno; sleep 3; K=$(keys); [ "$K" = mInputShown=true ] && break; done; [ "$K" = mInputShown=true ] && adb shell input text 2; sleep 1; }
check() { sleep 4; adb exec-out screencap -p > $O/keys-$N-$1.png; R=$(/usr/bin/python3 - $O/keys-$N-$1.png <<'P'
import sys
from PIL import Image
i=Image.open(sys.argv[1]).convert('L'); w,h=i.size
# The gold Edit button sits near the bottom of the page. Its lowest row tells how much of the screen the page fills.
j=Image.open(sys.argv[1]).convert('RGB'); g=lambda c:c[0]>225 and 160<c[1]<205 and c[2]<90
print(max([y for y in range(h//4,h,2) if sum(g(j.getpixel((x,y))) for x in range(w*3//4,w,4))>4] or [0])*100//h)
P
); T=ok; [ "$R" -lt 84 ] && { T=SHORT; case "$1" in enter|back|beside|quick|mended*|trimmed) bad=1;; esac; }; echo "KEYS $N $1 $T Edit button ends at $R% $K" | tee -a $O/keys-$N.txt; }
rm -f $O/keys-$N.txt; adb shell am force-stop $P; adb shell settings put secure show_ime_with_hard_keyboard 1; adb shell settings put system accelerometer_rotation 0; adb shell am start -W -n $A --ez guide true >/dev/null; sleep 20
echo "KEYS $N $(adb shell dumpsys webviewupdate | grep -iE 'current webview package|\(com\.[a-z.]*webview' | head -1), Android $(adb shell getprop ro.build.version.release)" | tee -a $O/keys-$N.txt
check start
page; adb exec-out screencap -p > $O/keys-$N-open.png; adb shell input keyevent 66; check enter
page; adb shell input keyevent 4; check back
page; adb shell input keyevent 3; sleep 3; adb shell am start -n $A >/dev/null; check home
for n in 1 2 3; do page; adb shell input keyevent 26; sleep $n; adb shell input keyevent 224; sleep 1; adb shell wm dismiss-keyguard; check sleep$n; done
page; adb shell input keyevent 187; sleep 3; adb shell am start -n $A >/dev/null; check recents
page; adb shell settings put system user_rotation 1; sleep 3; adb shell settings put system user_rotation 0; check turned
page; adb shell input tap $((W/2)) $((H*45/100)); check beside
page; adb shell input tap $((W/2)) $((H*45/100)); sleep 0.15; tap pno; sleep 0.3; adb shell input keyevent 66; check quick
# The fault that some phones show, made on purpose. Pictures before and after one touch.
for k in 1 2; do adb logcat -c; adb shell am force-stop $P; adb shell am start -W -n $A --ez guide true --ei spoil $k >/dev/null; sleep 20; adb exec-out screencap -p > $O/keys-$N-spoilt$k.png
  for i in 1 2 3; do adb shell input swipe $((W/2)) $((H*4/10)) $((W/2)) $((H*38/100)) 200; sleep 3; done; check mended$k; adb logcat -d | grep -oE 'FIT .*' | tail -6 | tee -a $O/keys-$N.txt; done
# The page's own process is stopped on purpose: the same file has to come back by itself.
adb logcat -c; adb shell am force-stop $P; adb shell am start -W -n $A --ez guide true --ez crash true >/dev/null; sleep 13; adb exec-out screencap -p > $O/keys-$N-fall1.png; sleep 22; adb exec-out screencap -p > $O/keys-$N-fall2.png
F=$(adb logcat -d | grep -c 'FIT the page process stopped'); V=$(adb shell pidof $P | wc -w); D=$(/usr/bin/python3 - $O/keys-$N-fall1.png $O/keys-$N-fall2.png <<'P'
import sys
from PIL import Image, ImageChops, ImageStat
a,b=[Image.open(f).convert('L') for f in sys.argv[1:]]; w,h=a.size; c=(0,h//12,w,h*9//10); print(round(ImageStat.Stat(ImageChops.difference(a.crop(c),b.crop(c))).mean[0]))
P
); if [ "$F" -ge 1 ] && [ "$V" -ge 1 ] && [ "$D" -le 6 ]; then R=ok; else R=LOST; bad=1; fi; echo "KEYS $N crash $R page process stopped: $F, app running: $V, screen differs by $D" | tee -a $O/keys-$N.txt
for l in RUNNING_LOW COMPLETE; do adb shell am send-trim-memory $P $l 2>&1 | head -1; sleep 2; done; check trimmed
adb logcat -d | grep -A4 'FATAL EXCEPTION' | tee -a $O/keys-$N.txt | grep -q . && bad=1
[ "$2" = soft ] && exit 0; [ $bad = 0 ] || { echo "::error::android: the screen was not whole, or a file did not come back: $(grep -E 'SHORT|LOST' $O/keys-$N.txt | tr '\n' '|')"; exit 1; }
