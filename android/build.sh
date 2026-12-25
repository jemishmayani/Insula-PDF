#!/bin/bash
# Builds and signs the Android app without Android Studio. Needs: aapt, dalvik-exchange (or d8), zipalign, apksigner, a JDK and an android.jar.
set -e; cd "$(dirname "$0")"; SDK=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}; rm -rf build; mkdir -p build/{gen,cls,assets,dex} ../dist
cp -r ../src build/assets/www
aapt package -f -m -J build/gen -M AndroidManifest.xml -S res -I "$SDK"
javac -nowarn -source 8 -target 8 -encoding utf-8 -bootclasspath "$SDK" -d build/cls $(find java build/gen -name '*.java')
(cd build/cls && jar cf ../cls.jar .)
if command -v d8 >/dev/null; then d8 --min-api 26 --lib "$SDK" --output build/dex build/cls.jar; else dalvik-exchange --dex --min-sdk-version=26 --output=build/dex/classes.dex build/cls; fi
aapt package -f -0 arsc -M AndroidManifest.xml -S res -A build/assets -I "$SDK" -F build/raw.apk
(cd build/dex && aapt add ../raw.apk classes.dex >/dev/null)
zipalign -f -p 4 build/raw.apk build/aligned.apk
# Every update must be signed with the same key. Without ANDROID_KEYSTORE a throwaway key is made, good for testing only.
KEY=${ANDROID_KEYSTORE:-build/test.keystore}; export PASS=${ANDROID_KEYSTORE_PASSWORD:-testing}
[ -f "$KEY" ] || keytool -genkeypair -keystore "$KEY" -storepass "$PASS" -keypass "$PASS" -alias insula -keyalg RSA -keysize 3072 -validity 12000 -dname "CN=Insula PDF"
V=$(sed -n 's/.*android:versionName="\([^"]*\)".*/\1/p' AndroidManifest.xml)
apksigner sign --ks "$KEY" --ks-pass env:PASS --out ../dist/Insula-PDF-$V-Android.apk build/aligned.apk
apksigner verify --verbose --min-sdk-version 26 ../dist/Insula-PDF-$V-Android.apk | head -5
