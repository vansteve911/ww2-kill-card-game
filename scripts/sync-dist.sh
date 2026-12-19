#!/usr/bin/env bash
# 构建扩展并同步到分发包（无版权素材时同样可正常运行）
set -euo pipefail
cd "$(dirname "$0")/.."
cd app
pnpm -F @noname/server build
pnpm -F @noname-extension/ww2kill build

# 可选：若本地安装了武将立绘源文件，则同步至扩展与核心目录
if [ -d ../assets/character-cards/refactor ] && command -v sips >/dev/null 2>&1; then
  mkdir -p dist/image/character
  for png in ../assets/character-cards/refactor/ww2_*.png; do
    [ -e "$png" ] || continue
    name="$(basename "$png" .png)"
    case "$name" in
      *_hp3) continue ;;
    esac
    sips -s format jpeg -s formatOptions 90 "$png" --out "dist/image/character/${name}.jpg" >/dev/null
  done
fi

shopt -s nullglob
char_jpgs=(dist/image/character/ww2_*.jpg)
if [ "${#char_jpgs[@]}" -gt 0 ]; then
  cp "${char_jpgs[@]}" apps/core/extension/ww2kill/
fi

mkdir -p dist/extension
rm -rf dist/extension/ww2kill
cp -R apps/core/extension/ww2kill dist/extension/ww2kill

# 可选：若本地安装了 BGM 目录，同步到扩展包
if [ -d ../assets/bgm ]; then
  rm -rf apps/core/extension/ww2kill/audio/bgm dist/extension/ww2kill/audio/bgm
  mkdir -p apps/core/extension/ww2kill/audio/bgm dist/extension/ww2kill/audio/bgm
  cp -R ../assets/bgm/. apps/core/extension/ww2kill/audio/bgm/
  cp -R ../assets/bgm/. dist/extension/ww2kill/audio/bgm/
fi

node ../scripts/build-lite.mjs
synced_jpgs=(dist/extension/ww2kill/ww2_*.jpg)
echo "synced: ${#synced_jpgs[@]} portraits"
