/**
 * 清理入口/菜单中残留的无名杀品牌文字，避免“无名杀”界面露出来。
 * 只替换可见文本节点，不改脚本/样式。
 */
import { game, lib, ui, _status } from "noname";

export function installWw2Branding(): void {
	if (typeof document === "undefined" || (document as any).__ww2Branding) return;
	(document as any).__ww2Branding = true;
	document.title = "二战杀";

	const style = document.createElement("style");
	style.id = "ww2-branding-style";
	style.textContent = `
		/* 启动/入口阶段隐藏原生开始菜单，避免旧模式界面闪现 */
		body.ww2-boot #window { display: none !important; }
		body.ww2-landing #splash,
		body.ww2-landing .splash,
		body.ww2-landing #loading,
		body.ww2-landing .loading { display: none !important; }
		/* 隐藏无名杀旧版悬停/弹出角色与卡牌介绍（二战杀已使用专属详情弹窗） */
		#nodeintro,
		.dialog.nodeintro { display: none !important; pointer-events: none !important; }
	`;
	document.head.appendChild(style);
	document.body.classList.add("ww2-boot");

	// 关闭无名杀旧版卡牌/角色悬停与右键节点介绍，避免鼠标悬停卡牌时露出「角色名 男 所属国家」。
	try {
		if (lib?.config) {
			(lib.config as any).hover_all = false;
			(lib.config as any).hover_handcard = false;
		}
		if ((ui as any)?.click) {
			(ui as any).click.hoverplayer = () => null;
			const origIntro = (ui as any).click.intro;
			if (typeof origIntro === "function" && !(origIntro as any).__ww2Guarded) {
				const guardedIntro = function (this: any, ...args: any[]) {
					if (this && (this.classList?.contains("player") || this.classList?.contains("card") || this.closest?.("#arena"))) {
						return;
					}
					return origIntro.apply(this, args);
				};
				(guardedIntro as any).__ww2Guarded = true;
				(ui as any).click.intro = guardedIntro;
			}
		}
	} catch {}

	// 进入对局及对局结算阶段保持 #window 可见；仅在启动加载或显示二战杀入口时隐藏。
	const syncWindowVisibility = () => {
		const landing = !!document.getElementById("ww2-landing");
		const hasPlayers = !!((game.players && game.players.length) || ((game as any).dead && (game as any).dead.length));
		const inGame = !landing && hasPlayers;
		const wasHidden = document.body.classList.contains("ww2-boot");
		document.body.classList.toggle("ww2-boot", !inGame);
		if (wasHidden && inGame) {
			const relayout = () => {
				try { (ui as any).updatec?.(); } catch {}
				try { (ui as any).updated?.(); } catch {}
			};
			relayout();
			requestAnimationFrame(relayout);
		}
	};
	syncWindowVisibility();
	setInterval(syncWindowVisibility, 100);

	const normalizeText = (raw: string): string => {
		let s = raw;
		if (s.includes("无名杀")) s = s.replaceAll("无名杀", "二战杀");
		if (s.includes("无懈可击")) s = s.replaceAll("无懈可击", "谍报行动");
		if (s.includes("无懈")) s = s.replaceAll("无懈", "抵消");
		return s;
	};
	const replace = (root: Node) => {
		const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
		const nodes: Text[] = [];
		let node: Node | null;
		while ((node = walker.nextNode())) {
			if (node.parentElement && /^(SCRIPT|STYLE|TEXTAREA)$/.test(node.parentElement.tagName)) continue;
			const v = node.nodeValue;
			if (v && (v.includes("无名杀") || v.includes("无懈"))) nodes.push(node as Text);
		}
		for (const text of nodes) text.nodeValue = normalizeText(text.nodeValue!);
	};
	replace(document.body);
	try {
		new MutationObserver(mutations => {
			for (const m of mutations) {
				if (m.type === "characterData" && m.target.nodeType === Node.TEXT_NODE) {
					const t = m.target as Text;
					if (t.nodeValue && (t.nodeValue.includes("无名杀") || t.nodeValue.includes("无懈"))) {
						t.nodeValue = normalizeText(t.nodeValue);
					}
				} else {
					for (const n of Array.from(m.addedNodes)) replace(n);
				}
			}
		}).observe(document.body, { childList: true, subtree: true, characterData: true });
	} catch (e) {}
}
