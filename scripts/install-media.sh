#!/usr/bin/env bash
# 将解压后的二战杀可选素材包安装到当前项目中，并自动重新同步分发包。
#
# 用法：
#   bash scripts/install-media.sh <解压后的素材包目录> [--no-build]
#
# 示例：
#   tar -xzf ww2kill-media-pack.tar.gz -C /tmp/
#   bash scripts/install-media.sh /tmp/ww2kill-media-pack

set -euo pipefail

if [ $# -lt 1 ] || [ "$1" = "-h" ] || [ "$1" = "--help" ]; then
  echo "用法: bash scripts/install-media.sh <解压后的素材包目录> [--no-build]"
  exit 1
fi

SRC_RAW="$1"
NO_BUILD="${2:-}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
EXT="$ROOT/app/packages/extension/ww2kill"

if [ ! -d "$SRC_RAW" ]; then
  echo "[错误] 素材包目录不存在: $SRC_RAW" >&2
  exit 1
fi

# 兼容用户传入外层父目录（内部包含 ww2kill-media-pack/）
if [ -d "$SRC_RAW/ww2kill-media-pack" ]; then
  SRC="$SRC_RAW/ww2kill-media-pack"
else
  SRC="$SRC_RAW"
fi

install_dir() {
  local sub="$1"
  local dst="$2"
  local label="$3"
  if [ -d "$SRC/$sub" ] && [ -n "$(ls -A "$SRC/$sub" 2>/dev/null)" ]; then
    mkdir -p "$dst"
    cp -R "$SRC/$sub"/. "$dst"/
    local cnt
    cnt="$(find "$SRC/$sub" -type f ! -name '.DS_Store' | wc -l | tr -d ' ')"
    echo "  ✓ 已安装 $label ($cnt files)"
  else
    echo "  - 跳过 $label（素材包中未包含 $sub/）"
  fi
}

echo "[install-media] 素材源目录: $SRC"
install_dir "character-photo" "$EXT/image/character-photo" "角色照片"
install_dir "card" "$EXT/image/card" "手牌与装备卡面"
install_dir "card-detail" "$EXT/image/card-detail" "卡牌详情图"
install_dir "audio-skill" "$EXT/audio/skill" "人物技能台词"
install_dir "audio-bgm" "$EXT/audio/bgm" "背景音乐 (BGM)"

if [ -d "$SRC/character-portrait" ] && [ -n "$(ls -A "$SRC/character-portrait" 2>/dev/null)" ]; then
  mkdir -p "$ROOT/app/dist/image/character" "$ROOT/app/apps/core/image/character"
  cp -R "$SRC/character-portrait"/. "$ROOT/app/dist/image/character/"
  cp -R "$SRC/character-portrait"/. "$ROOT/app/apps/core/image/character/"
  cnt="$(find "$SRC/character-portrait" -type f ! -name '.DS_Store' | wc -l | tr -d ' ')"
  echo "  ✓ 已安装 角色立绘 ($cnt files)"
fi

if [ -d "$SRC/audio-card-male" ] && [ -n "$(ls -A "$SRC/audio-card-male" 2>/dev/null)" ]; then
  mkdir -p "$ROOT/app/apps/core/audio/card/male" "$ROOT/app/dist/audio/card/male"
  cp -R "$SRC/audio-card-male"/. "$ROOT/app/apps/core/audio/card/male/"
  cp -R "$SRC/audio-card-male"/. "$ROOT/app/dist/audio/card/male/"
  cnt="$(find "$SRC/audio-card-male" -type f ! -name '.DS_Store' | wc -l | tr -d ' ')"
  echo "  ✓ 已安装 卡牌台词音频 ($cnt files)"
fi

if [ "$NO_BUILD" != "--no-build" ]; then
  echo "[install-media] 正在同步分发包..."
  bash "$ROOT/scripts/sync-dist.sh"
fi

echo "[install-media] 素材安装完成！运行 bash scripts/start.sh 启动游戏。"
