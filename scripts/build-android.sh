#!/usr/bin/env bash
# 二战杀 · 本地编译安卓 WebView 套壳 APK
# 产物输出到 downloads/ww2kill-android.apk
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ANDROID_DIR="$ROOT/android"
OUT_DIR="$ROOT/downloads"
OUT_APK="$OUT_DIR/ww2kill-android.apk"

# 自动探测 Homebrew JDK 17 与 Android SDK
if [ -z "${JAVA_HOME:-}" ]; then
  if [ -d "/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home" ]; then
    export JAVA_HOME="/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home"
  elif [ -d "/usr/local/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home" ]; then
    export JAVA_HOME="/usr/local/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home"
  fi
fi
if [ -n "${JAVA_HOME:-}" ]; then
  export PATH="$JAVA_HOME/bin:$PATH"
fi

if [ -z "${ANDROID_HOME:-}" ]; then
  for candidate in \
    "${ANDROID_SDK_ROOT:-}" \
    "$HOME/Library/Android/sdk" \
    "/opt/homebrew/share/android-commandlinetools" \
    "/usr/local/share/android-commandlinetools"
  do
    if [ -n "$candidate" ] && [ -d "$candidate" ]; then
      export ANDROID_HOME="$candidate"
      break
    fi
  done
fi
export ANDROID_SDK_ROOT="${ANDROID_HOME:-}"

if ! command -v java >/dev/null 2>&1; then
  echo "[错误] 未找到 Java (JDK 17)。请先安装 openjdk@17 并设置 JAVA_HOME。" >&2
  exit 1
fi
if [ -z "${ANDROID_HOME:-}" ] || [ ! -d "$ANDROID_HOME" ]; then
  echo "[错误] 未找到 Android SDK。请设置 ANDROID_HOME 或安装 android-commandlinetools。" >&2
  exit 1
fi

echo "JAVA_HOME=$JAVA_HOME"
echo "ANDROID_HOME=$ANDROID_HOME"
printf "sdk.dir=%s\n" "$ANDROID_HOME" > "$ANDROID_DIR/local.properties"

cd "$ANDROID_DIR"
GRADLE_BIN="gradle"
if [ -x "./gradlew" ]; then
  GRADLE_BIN="./gradlew"
elif [ -x "$HOME/Library/Android/gradle-8.7/bin/gradle" ]; then
  GRADLE_BIN="$HOME/Library/Android/gradle-8.7/bin/gradle"
fi

echo "=== 开始编译 Release APK ==="
"$GRADLE_BIN" assembleRelease --no-daemon

BUILT_APK="$ANDROID_DIR/app/build/outputs/apk/release/app-release.apk"
if [ ! -f "$BUILT_APK" ]; then
  BUILT_APK="$ANDROID_DIR/app/build/outputs/apk/release/app-release-unsigned.apk"
fi
if [ ! -f "$BUILT_APK" ]; then
  echo "[错误] 未找到编译产物 APK。" >&2
  exit 1
fi

mkdir -p "$OUT_DIR"
cp "$BUILT_APK" "$OUT_APK"

# 自动从 android/app/build.gradle 提取版本号生成 downloads/android-version.json
VER_CODE="$(grep -E '^[[:space:]]*versionCode[[:space:]]+[0-9]+' "$ANDROID_DIR/app/build.gradle" | head -n1 | awk '{print $2}')"
VER_NAME="$(grep -E '^[[:space:]]*versionName[[:space:]]+"' "$ANDROID_DIR/app/build.gradle" | head -n1 | sed -E 's/.*"([^"]+)".*/\1/')"
cat > "$OUT_DIR/android-version.json" <<EOF
{
  "versionCode": ${VER_CODE:-1},
  "versionName": "${VER_NAME:-1.0.0}",
  "apkUrl": "/downloads/ww2kill-android.apk",
  "notes": "${WW2_ANDROID_NOTES:-二战杀安卓客户端（支持自动检测与一键更新）}",
  "force": false
}
EOF

ls -lh "$OUT_APK" "$OUT_DIR/android-version.json"
echo "✅ APK 已生成：$OUT_APK (v${VER_NAME:-1.0.0}, code=${VER_CODE:-1})"
