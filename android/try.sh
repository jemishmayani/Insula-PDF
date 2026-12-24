#!/bin/bash
# Installs the app on the connected (virtual) phone, opens it, and takes pictures.
mkdir -p tests/out; adb install -r dist/Insula-PDF-Android.apk || { echo "::error::android: install failed"; exit 1; }
A=com.insula.pdf/.MainActivity; pic() { adb exec-out screencap -p > "tests/out/android-$1.png"; }
adb logcat -c; adb shell am start -W -n $A; sleep 25; pic home
adb shell am force-stop com.insula.pdf; adb shell am start -W -n $A --ez guide true; sleep 25; pic pdf
# The keyboard: open it on the page number, close it, and make sure the page fills the screen again.
S=$(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1); W=${S%x*}; H=${S#*x}
adb shell input tap $((W/2)) $((H/2)); adb shell input swipe $((W/2)) $((H*6/10)) $((W/2)) $((H*5/10)) 300; adb shell input tap $((W*46/100)) $((H*13/100)); sleep 3; pic keyboard; adb shell input keyevent 4; sleep 3; pic after-keyboard
adb shell am force-stop com.insula.pdf; adb shell am start -W -n $A --ez selftest true; sleep 25; pic selftest
adb logcat -d > /tmp/log.txt; grep -E "chromium|AndroidRuntime|insula" /tmp/log.txt | tail -60 > tests/out/android.txt
R=$(grep -o "SELFTEST .*" /tmp/log.txt | tail -1); echo "$R"
if grep -q "FATAL EXCEPTION" /tmp/log.txt || ! adb shell pidof com.insula.pdf > /dev/null; then echo "::error::android: the app crashed: $(grep -A4 'FATAL EXCEPTION' /tmp/log.txt | tr '\n' ' ' | cut -c1-600)"; exit 1; fi
case "$R" in *"pages=3"*"Test page 2"*) ;; *) echo "::error::android: making a PDF failed: $R"; exit 1;; esac
python3 - <<'P' || { echo "::error::android: part of the screen stayed empty after the keyboard closed"; exit 1; }
import subprocess,sys
try: from PIL import Image
except ImportError: subprocess.run([sys.executable,'-m','pip','install','-q','--break-system-packages','pillow'],check=True); from PIL import Image
a,b=[Image.open(f'tests/out/android-{n}.png').convert('RGB') for n in ('pdf','after-keyboard')]; w,h=a.size
row=lambda i,y:[i.getpixel((x,y)) for x in range(0,w,w//40)]
bad=sum(sum(abs(p-q) for p,q in zip(c,d))>60 for y in (h*90//100,h*93//100) for c,d in zip(row(a,y),row(b,y)))
print('different points in the bottom bar:',bad); sys.exit(bad>16)
P
