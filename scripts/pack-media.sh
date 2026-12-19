#!/usr/bin/env bash
# 打包二战杀可选版权素材（角色立绘/照片、手牌/详情图、人物台词、卡牌语音、BGM）
# 生成独立压缩包，供维护者分发或离线安装（不进入开源 Git 仓库）。
#
# 用法：
#   bash scripts/pack-media.sh [输出路径]
# 默认输出：./ww2kill-media-pack.tar.gz

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:-$ROOT/ww2kill-media-pack.tar.gz}"
EXT="$ROOT/app/packages/extension/ww2kill"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

STAGE="$TMP/ww2kill-media-pack"
mkdir -p "$STAGE"

copy_dir() {
  local src="$1"
  local dst="$2"
  local label="$3"
  if [ -d "$src" ] && [ -n "$(ls -A "$src" 2>/dev/null)" ]; then
    mkdir -p "$dst"
    cp -R "$src"/. "$dst"/
    local cnt
    cnt="$(find "$dst" -type f ! -name '.DS_Store' | wc -l | tr -d ' ')"
    echo "  + $label: $cnt files"
  else
    echo "  - $label: (未找到，跳过)"
  fi
}

echo "[pack-media] 正在收集版权素材..."
copy_dir "$EXT/image/character-photo" "$STAGE/character-photo" "角色照片 (character-photo)"
copy_dir "$EXT/image/card" "$STAGE/card" "手牌/装备卡面 (card)"
copy_dir "$EXT/image/card-detail" "$STAGE/card-detail" "卡牌详情图 (card-detail)"
copy_dir "$EXT/audio/skill" "$STAGE/audio-skill" "人物技能台词 (audio/skill)"

# 角色立绘（ww2_*.jpg）
shopt -s nullglob
portraits=("$ROOT/app/dist/image/character"/ww2_*.jpg)
if [ "${#portraits[@]}" -eq 0 ]; then
  portraits=("$ROOT/app/apps/core/image/character"/ww2_*.jpg)
fi
if [ "${#portraits[@]}" -gt 0 ]; then
  mkdir -p "$STAGE/character-portrait"
  cp "${portraits[@]}" "$STAGE/character-portrait/"
  echo "  + 角色立绘 (character-portrait): ${#portraits[@]} files"
else
  echo "  - 角色立绘 (character-portrait): (未找到，跳过)"
fi

# 卡牌台词音频（male 目录）
if [ -d "$ROOT/app/apps/core/audio/card/male" ]; then
  copy_dir "$ROOT/app/apps/core/audio/card/male" "$STAGE/audio-card-male" "卡牌台词音频 (audio/card/male)"
elif [ -d "$ROOT/app/dist/audio/card/male" ]; then
  copy_dir "$ROOT/app/dist/audio/card/male" "$STAGE/audio-card-male" "卡牌台词音频 (audio/card/male)"
fi

# BGM（优先 assets/bgm，回退扩展内 audio/bgm）
if [ -d "$ROOT/assets/bgm" ] && [ -n "$(ls -A "$ROOT/assets/bgm" 2>/dev/null)" ]; then
  copy_dir "$ROOT/assets/bgm" "$STAGE/audio-bgm" "背景音乐 (BGM)"
else
  copy_dir "$EXT/audio/bgm" "$STAGE/audio-bgm" "背景音乐 (BGM)"
fi

# 清理 .DS_Store
find "$STAGE" -name '.DS_Store' -delete

cat >"$STAGE/README.txt" <<'EOF'
二战杀（ww2kill）可选素材包
===========================
本素材包包含角色立绘/照片、手牌与卡牌详情图、人物台词音频、卡牌台词音频与 BGM。

安装方法：
1. 将本压缩包解压到任意目录，例如 /path/to/ww2kill-media-pack
2. 在二战杀项目根目录执行：
     bash scripts/install-media.sh /path/to/ww2kill-media-pack
3. 重新启动本地服务即可生效：
     bash scripts/start.sh
EOF

mkdir -p "$(dirname "$OUT")"
OUT_TMP="${OUT}.tmp.$$"
rm -f "$OUT_TMP"
tar -czf "$OUT_TMP" -C "$TMP" "ww2kill-media-pack"
mv -f "$OUT_TMP" "$OUT"

SIZE="$(du -h "$OUT" | awk '{print $1}')"
echo "[pack-media] 打包完成: $OUT ($SIZE)"
