/**
 * 牌桌背景：作战室图板（欧洲 / 亚太分屏）。
 *
 * 资源放在游戏根目录 image/background/ww2_split.jpg；
 * 仅在用户仍使用默认背景时接管，避免覆盖用户主动选择的背景。
 */
import { game, lib, ui } from "noname";

const BG_ID = "ww2_split";
const BG_LABEL = "二战·作战室";
const BG_FILE = "image/background/ww2_split.jpg";

function assetUrl(): string {
	// 背景图是核心资源，不在扩展目录；用站点根路径，避免请求到 extension/ww2kill/image/background。
	return new URL(`/${BG_FILE}`, location.href).toString();
}

function registerMenu(): void {
	try {
		const menu = (lib as any).configMenu?.appearence?.config?.image_background;
		if (menu?.item) menu.item[BG_ID] = BG_LABEL;
	} catch {
		// 配置菜单结构在不同版本可能不同，失败不影响直接设置背景。
	}
}

function applyBackground(attempt = 0): void {
	const bg = (ui as any)?.background;
	if (!bg) {
		if (attempt < 20) setTimeout(() => applyBackground(attempt + 1), 250);
		return;
	}
	bg.style.backgroundImage = `url("${assetUrl()}")`;
	bg.style.backgroundSize = "cover";
	bg.style.backgroundPosition = "50% 50%";
	bg.style.filter = "";
	bg.style.webkitFilter = "";
}

export function installTableBackground(): void {
	if (typeof document === "undefined") return;

	const current = String((lib.config as any)?.image_background || "");
	// 只接管无名杀默认/原版背景；用户主动选择的其他背景仍然尊重。
	const defaultBackgrounds = ["", "default", "noname_bg"];
	if (current && current !== BG_ID && !defaultBackgrounds.includes(current)) return;

	registerMenu();
	if (current !== BG_ID) {
		try {
			game.saveConfig("image_background", BG_ID);
		} catch (e) {
			console.warn("[二战杀] 牌桌背景配置写入失败", e);
		}
	}
	applyBackground();
}
