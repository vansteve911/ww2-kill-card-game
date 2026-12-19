#!/usr/bin/env bash
# 启动二战杀本地服务（默认 http://127.0.0.1:8090/）
#
# 用法：
#   bash scripts/start.sh [端口]

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${1:-${PORT:-8090}}"

if [ ! -d "$ROOT/app/dist-lite" ]; then
  echo "[start] 未找到 app/dist-lite，先自动执行初始化构建..."
  bash "$ROOT/scripts/setup.sh"
fi

echo "[start] 正在启动二战杀服务: http://127.0.0.1:${PORT}/"
WW2_PORT="$PORT" PORT="$PORT" exec node "$ROOT/scripts/ww2-serve.mjs"
