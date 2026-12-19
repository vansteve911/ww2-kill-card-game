# 二战杀（ww2kill）

基于开源项目《无名杀》（noname）二次开发的二战题材桌面卡牌游戏：包含「轴心国 vs 同盟国」团队对抗、「二战杀身份局」、完整 AI 对手、移动端/桌面端自适应界面及多人联机支持。

详细说明请参见 [`docs/README.md`](docs/README.md)。

## 快速开始

环境要求：Node.js >= 18、pnpm。

```bash
# 1. 克隆仓库
git clone https://github.com/vansteve911/ww2-kill-card-game.git
cd ww2-kill-card-game

# 2. 一键安装依赖并构建（无需任何额外素材即可直接运行）
bash scripts/setup.sh

# 3. 启动本地服务（默认 http://127.0.0.1:8090/）
bash scripts/start.sh
```

## 关于版权素材与可选素材包

由于角色立绘/照片、手牌与卡牌详情图、人物台词音频、卡牌台词音频及 BGM 涉及版权限制，**本开源仓库不包含上述图片与音频素材**。未安装素材包时，游戏会自动以纯文字/复古羊皮纸卡面与静音模式完整运行。

如果你拥有解压后的离线素材包目录，可通过脚本一键安装：

```bash
bash scripts/install-media.sh /path/to/ww2kill-media-pack
```

维护者可从本地完整环境打包独立素材包：

```bash
bash scripts/pack-media.sh ./ww2kill-media-pack.tar.gz
```

## 开源许可与声明

- 本项目遵循 **GNU General Public License v3.0（GPLv3）** 开放源代码，详见 [`LICENSE`](LICENSE)。
- 本作中由作者原创的角色设定、卡牌文案及相关内容，著作权归“毒瘤帮”与 Vansteve911 共同所有，© 2011–2026。
- 本游戏涉及的历史符号、音乐与台词均出于还原二战历史背景之目的，不代表开发者对任何极端意识形态的认同或支持。
