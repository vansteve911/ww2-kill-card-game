#!/usr/bin/env bash
# 二战杀（ww2kill）一键初始化与构建脚本（git clone 后直接执行）
#
# 用法：
#   bash scripts/setup.sh

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"

if ! command -v node >/dev/null 2>&1; then
  echo "[错误] 未找到 node，请先安装 Node.js >= 18" >&2
  exit 1
fi
if ! command -v pnpm >/dev/null 2>&1; then
  echo "[错误] 未找到 pnpm，请先执行: npm install -g pnpm" >&2
  exit 1
fi

echo "[setup] 1/3 安装依赖..."
(cd "$ROOT/app" && pnpm install)

echo "[setup] 2/3 构建无名杀核心引擎与二战杀扩展..."
(cd "$ROOT/app" && pnpm -F noname build)
mkdir -p "$ROOT/app/dist"
cp -R "$ROOT/app/apps/core/dist"/. "$ROOT/app/dist/"

echo "[setup] 3/3 同步分发包 (app/dist-lite)..."
bash "$ROOT/scripts/sync-dist.sh"

echo ""
echo "=============================================="
echo " 初始化完成！"
echo " 启动游戏：bash scripts/start.sh"
echo " （可选）安装素材包：bash scripts/install-media.sh <素材包目录>"
echo "=============================================="
