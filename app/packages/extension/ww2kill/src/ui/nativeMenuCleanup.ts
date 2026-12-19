/**
 * 移除无名杀原生模式菜单内容，但保留空的 menuContainer 壳。
 *
 * 原因：引擎的选项、武将、卡牌、扩展菜单和部分返回/暂停逻辑都引用
 * ui.menuContainer / menux.pages；直接删除整个容器会让这些逻辑空引用。
 * 这里只移除可见的模式菜单 DOM，并把原生“选项”入口隐藏。
 */
import { ui } from "noname";

function strip(): boolean {
	if (typeof document === "undefined") return false;
	const menuContainer = (ui as any).menuContainer as HTMLElement | undefined;
	if (!menuContainer) return false;
	const nativeMenu = menuContainer.querySelector(".main.menu");
	if (nativeMenu) nativeMenu.remove();
	menuContainer.classList.add("hidden");
	// 原生“选项”、圆形菜单、快捷菜单及原生联机大厅/等待房按钮均彻底隐藏，避免遗留旧菜单露出。
	try {
		for (const key of [
			"config2", "roundmenu", "shortcut", "system", "system1", "system2",
			"connectEvents", "connectEventsCount", "connectClients", "connectClientsCount",
			"createRoomButton", "connectStartButton", "connectStartBar", "connectShareButton",
		]) {
			const el = (ui as any)[key] as HTMLElement | undefined;
			if (!el) continue;
			el.style.setProperty("display", "none", "important");
			el.style.setProperty("visibility", "hidden", "important");
			el.style.setProperty("pointer-events", "none", "important");
		}
		for (const el of Array.from(document.querySelectorAll<HTMLElement>(".menubutton.connectevents, .menubutton.connectbutton"))) {
			el.style.setProperty("display", "none", "important");
			el.style.setProperty("visibility", "hidden", "important");
			el.style.setProperty("pointer-events", "none", "important");
		}
	} catch (e) {}
	return true;
}

export function installNativeMenuCleanup(): void {
	if (typeof document === "undefined" || (window as any).__ww2NativeMenuCleaned) return;
	(window as any).__ww2NativeMenuCleaned = true;
	strip();
	// 原生菜单会在游戏结束后被引擎重新创建；必须持续清理，不能只扫 10 秒。
	setInterval(() => {
		try {
			strip();
		} catch (e) {}
	}, 500);
}
