# 二战杀（ww2kill）文档

本目录仅保留开源仓库所需的公开说明；项目历史记录、内测反馈与素材生成工具均保留在 `.gitignore` 忽略的本地目录中。

## 1. 目录结构

```text
.
├── app/
│   ├── apps/core/                      # 无名杀核心引擎（含二战杀精简与适配）
│   ├── packages/server/                # 联机房主/房间服务端
│   └── packages/extension/ww2kill/     # 二战杀扩展源码（武将/技能/卡牌/模式/AI/UI）
├── scripts/
│   ├── setup.sh                        # 一键安装依赖并构建分发包
│   ├── start.sh                        # 启动本地 Web + 账号/联机服务
│   ├── sync-dist.sh                    # 重新构建扩展并同步 dist-lite
│   ├── build-lite.mjs                  # 生成精简分发包与内容哈希清单
│   ├── pack-media.sh                   # 打包可选版权素材包
│   ├── install-media.sh                # 安装解压后的可选素材包
│   ├── ww2-serve.mjs                   # 静态资源与 API 聚合服务
│   └── ww2-account-server.mjs          # 本地账号/大厅服务（配置均通过环境变量注入）
└── docs/
    └── README.md                       # 本文档
```

## 2. 本地安装与启动

环境要求：**Node.js >= 18**、**pnpm**。

```bash
# 1. 克隆仓库
git clone https://github.com/vansteve911/ww2-kill-card-game.git
cd ww2-kill-card-game

# 2. 一键安装依赖并构建（不含版权素材即可正常运行）
bash scripts/setup.sh

# 3. 启动本地服务（默认 http://127.0.0.1:8090/）
bash scripts/start.sh
```

> 开源仓库**不包含**具有版权争议的角色立绘/照片、手牌与卡牌详情图、人物台词音频、卡牌台词音频与 BGM。未安装素材包时，游戏会自动降级为纯文字/复古羊皮纸卡片与静音模式，所有核心玩法、单机/联机模式、技能与 AI 均可完整运行。

## 3. 安装可选素材包

如果你拥有离线素材包（`ww2kill-media-pack.tar.gz`）：

```bash
# 解压素材包
tar -xzf ww2kill-media-pack.tar.gz -C /tmp/

# 指定解压后的素材包目录并自动同步
bash scripts/install-media.sh /tmp/ww2kill-media-pack

# 重启服务生效
bash scripts/start.sh
```

维护者如需从本地完整环境重新打包素材包：

```bash
bash scripts/pack-media.sh ./ww2kill-media-pack.tar.gz
```

素材包目录约定（按需包含，缺失项自动跳过）：

| 子目录 | 安装目标 | 说明 |
| --- | --- | --- |
| `character-photo/` | `app/packages/extension/ww2kill/image/character-photo/` | 武将角色卡照片 |
| `character-portrait/` | `app/dist/image/character/` & `app/apps/core/image/character/` | 武将立绘（`ww2_*.jpg`） |
| `card/` | `app/packages/extension/ww2kill/image/card/` | 手牌与装备卡面图 |
| `card-detail/` | `app/packages/extension/ww2kill/image/card-detail/` | 卡牌详情高清图 |
| `audio-skill/` | `app/packages/extension/ww2kill/audio/skill/` | 人物技能台词音频 |
| `audio-card-male/` | `app/apps/core/audio/card/male/` & `app/dist/audio/card/male/` | 卡牌台词音频 |
| `audio-bgm/` | `app/packages/extension/ww2kill/audio/bgm/` | 对局背景音乐 |

## 4. 开发构建

修改 `app/packages/extension/ww2kill/src/` 后，执行：

```bash
bash scripts/sync-dist.sh
```

刷新浏览器即可看到最新改动。
