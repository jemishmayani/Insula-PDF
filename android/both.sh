adb install -r old.apk; bash android/keys.sh old soft; adb uninstall com.insula.pdf; adb install -r dist/Insula-PDF-*-Android.apk; bash android/keys.sh new soft
for t in old new; do echo "::notice::$(tr '\n' '|' < tests/out/keys-$t.txt)"; done
