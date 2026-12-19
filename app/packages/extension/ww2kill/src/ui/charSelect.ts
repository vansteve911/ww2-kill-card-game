/**
 * 选将界面增强层：
 * - 自动接管「请选择你的…」选将 chooseControl，兼容单机与联机（含客机）；
 * - 统一标题与候选按钮字号、间距，彻底消除原生按钮边缘重叠；
 * - 每个候选角色分两行显示：第一行角色名（点击选将），第二行「[查看技能]」（打开角色双卡详情）；
 * - 候选区下方提供「帮助」按钮，与主界面帮助弹层一致。
 */
import { lib, get, ui } from "noname";
import { showCharacterDetailById } from "./characterCards.js";
import { showWw2Help } from "./landing.js";

const STYLE_ID = "ww2-char-select-style";
const OVERLAY_ID = "ww2-char-select";

function mk<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
	const el = document.createElement(tag);
	if (cls) el.className = cls;
	if (text != null) el.textContent = text;
	return el;
}

function installStyle(): void {
	if (document.getElementById(STYLE_ID)) return;
	const style = mk("style");
	style.id = STYLE_ID;
	style.textContent = `
		body.ww2-char-select-active #arena > .dialog,
		body.ww2-char-select-active #window > .dialog,
		body.ww2-char-select-active #control {
			visibility: hidden !important;
			pointer-events: none !important;
		}
		#${OVERLAY_ID} {
			position: fixed !important;
			left: 50% !important;
			top: 50% !important;
			transform: translate(-50%, -50%) !important;
			z-index: 99992 !important;
			width: min(760px, 92vw);
			max-width: 92vw;
			height: auto !important;
			padding: 20px 24px 18px;
			box-sizing: border-box;
			background: rgba(24, 18, 13, 0.92);
			border: 1px solid #b59258;
			border-radius: 10px;
			box-shadow: 0 14px 40px rgba(0, 0, 0, 0.78), inset 0 0 0 1px rgba(255, 224, 160, 0.14);
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif;
			color: #f7e7c2;
			display: flex !important;
			flex-direction: column !important;
			align-items: center !important;
			gap: 16px !important;
		}
		#${OVERLAY_ID} * {
			position: relative !important;
			box-sizing: border-box !important;
		}
		#${OVERLAY_ID} .ww2-cs-title {
			display: block !important;
			width: 100%;
			font-size: 20px;
			font-weight: 700;
			line-height: 1.4;
			letter-spacing: 0.05em;
			color: #f5dfb0;
			text-align: center;
			text-shadow: 0 2px 6px rgba(0, 0, 0, 0.85);
			margin: 0;
		}
		#${OVERLAY_ID} .ww2-cs-list {
			display: flex !important;
			flex-wrap: wrap !important;
			justify-content: center !important;
			align-items: stretch !important;
			gap: 14px !important;
			width: 100% !important;
		}
		#${OVERLAY_ID} .ww2-cs-card {
			display: flex !important;
			flex-direction: column !important;
			align-items: center !important;
			justify-content: space-between !important;
			gap: 8px !important;
			min-width: 112px;
			padding: 10px 12px 9px;
			background: rgba(45, 33, 23, 0.92);
			border: 1px solid #a88754;
			border-radius: 7px;
			box-shadow: 0 4px 12px rgba(0, 0, 0, 0.55), inset 0 0 0 1px rgba(34, 21, 13, 0.75);
			cursor: pointer;
			transition: transform 0.12s ease, background 0.15s ease, border-color 0.15s ease;
		}
		#${OVERLAY_ID} .ww2-cs-card:hover {
			background: rgba(64, 46, 31, 0.96);
			border-color: #e6c684;
			transform: translateY(-2px);
		}
		#${OVERLAY_ID} .ww2-cs-card:active {
			transform: scale(0.97);
		}
		#${OVERLAY_ID} .ww2-cs-name {
			font-family: inherit;
			font-size: 18px;
			font-weight: 700;
			line-height: 1.3;
			color: #fff2d2;
			white-space: nowrap;
			text-align: center;
		}
		#${OVERLAY_ID} .ww2-cs-skill {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			padding: 3px 10px;
			border: 1px solid #c9a46a;
			border-radius: 4px;
			background: linear-gradient(180deg, rgba(96, 65, 42, 0.95), rgba(62, 41, 27, 0.96));
			color: #f7e7c2;
			font-family: inherit;
			font-size: 13px;
			line-height: 1.3;
			cursor: pointer;
			white-space: nowrap;
			transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
		}
		#${OVERLAY_ID} .ww2-cs-skill:hover {
			background: linear-gradient(180deg, rgba(122, 82, 52, 0.98), rgba(82, 53, 34, 0.98));
			border-color: #f0cf8b;
			color: #fff;
		}
		#${OVERLAY_ID} .ww2-cs-footer {
			display: flex;
			justify-content: center;
			width: 100%;
			padding-top: 2px;
		}
		#${OVERLAY_ID} .ww2-cs-help {
			min-width: 96px;
			height: 32px;
			padding: 0 18px;
			border: 1px solid #a88754;
			border-radius: 5px;
			background: rgba(45, 33, 23, 0.92);
			color: #ead7b2;
			font-family: inherit;
			font-size: 14px;
			line-height: 30px;
			cursor: pointer;
			transition: background 0.15s ease, color 0.15s ease;
		}
		#${OVERLAY_ID} .ww2-cs-help:hover {
			background: #5a3b29;
			color: #fff3cf;
		}
		@media (max-width: 760px), (orientation: landscape) and (max-height: 620px) {
			#${OVERLAY_ID} {
				width: min(640px, 94vw);
				padding: 12px 14px 12px;
				gap: 10px;
			}
			#${OVERLAY_ID} .ww2-cs-title {
				font-size: 15px;
			}
			#${OVERLAY_ID} .ww2-cs-list {
				gap: 10px;
			}
			#${OVERLAY_ID} .ww2-cs-card {
				min-width: 96px;
				padding: 8px 10px 7px;
				gap: 6px;
			}
			#${OVERLAY_ID} .ww2-cs-name {
				font-size: 15px;
			}
			#${OVERLAY_ID} .ww2-cs-skill {
				font-size: 12px;
				padding: 2px 8px;
			}
			#${OVERLAY_ID} .ww2-cs-help {
				height: 28px;
				line-height: 26px;
				font-size: 13px;
				padding: 0 14px;
			}
		}
	`;
	document.head.appendChild(style);
}

function findCharIdByLabel(label: string): string | null {
	const clean = label.replace(/（[^）]*）$/g, "").trim();
	if (!clean) return null;
	const chars = (lib.character as Record<string, any>) || {};
	for (const id of Object.keys(chars)) {
		if (!id.startsWith("ww2_")) continue;
		if (get.translation(id) === clean || id === clean) return id;
	}
	for (const id of Object.keys(chars)) {
		if (get.translation(id) === clean || id === clean) return id;
	}
	return null;
}

function findSelectionPrompt(): string | null {
	const captions = Array.from(document.querySelectorAll("#arena > .dialog .caption, #window > .dialog .caption")) as HTMLElement[];
	for (const cap of captions) {
		const text = (cap.textContent || "").trim();
		if (text.startsWith("请选择你的") || text.includes("请选择你的角色") || text.includes("请选择你的武将")) return text;
	}
	return null;
}

function getNativeControlButtons(): HTMLElement[] {
	const control = document.getElementById("control");
	if (!control) return [];
	const items = Array.from(control.querySelectorAll(".control > div")) as HTMLElement[];
	return items.filter(el => (el.textContent || "").trim().length > 0);
}

let lastKey = "";

function clearOverlay(): void {
	lastKey = "";
	document.body?.classList.remove("ww2-char-select-active");
	document.getElementById(OVERLAY_ID)?.remove();
}

function syncCharSelect(): void {
	if (typeof document === "undefined") return;
	if (document.getElementById("ww2-landing")) {
		clearOverlay();
		return;
	}
	const prompt = findSelectionPrompt();
	const nativeBtns = prompt ? getNativeControlButtons() : [];
	if (!prompt || !nativeBtns.length) {
		clearOverlay();
		return;
	}

	const entries = nativeBtns.map(btn => {
		const raw = (btn.textContent || "").trim();
		const displayName = raw.replace(/（[^）]*）$/g, "").trim();
		const charId = findCharIdByLabel(displayName);
		return { btn, displayName, charId };
	});
	// 仅在全部按钮都是候选武将时接管，避免误伤其他 chooseControl 弹窗。
	if (!entries.every(e => Boolean(e.charId))) {
		clearOverlay();
		return;
	}

	const key = `${prompt}|${entries.map(e => e.charId).join(",")}`;
	document.body.classList.add("ww2-char-select-active");
	if (key === lastKey && document.getElementById(OVERLAY_ID)) return;
	lastKey = key;

	document.getElementById(OVERLAY_ID)?.remove();
	const overlay = mk("div");
	overlay.id = OVERLAY_ID;
	overlay.setAttribute("role", "dialog");
	overlay.setAttribute("aria-modal", "false");

	const stop = (e: Event) => e.stopPropagation();
	for (const type of ["mousedown", "mouseup", "touchstart", "touchend", "click"]) {
		overlay.addEventListener(type, stop, false);
	}

	overlay.appendChild(mk("div", "ww2-cs-title", prompt));

	const list = mk("div", "ww2-cs-list");
	for (const entry of entries) {
		const card = mk("div", "ww2-cs-card");
		card.title = `选择 ${entry.displayName}`;
		const nameEl = mk("div", "ww2-cs-name", entry.displayName);
		const skillBtn = mk("button", "ww2-cs-skill", "查看技能") as HTMLButtonElement;
		skillBtn.type = "button";
		skillBtn.title = `查看 ${entry.displayName} 的技能与介绍`;
		skillBtn.addEventListener("click", event => {
			event.preventDefault();
			event.stopPropagation();
			if (entry.charId) showCharacterDetailById(entry.charId);
		});
		card.addEventListener("click", event => {
			event.preventDefault();
			event.stopPropagation();
			// 直接调用无名杀原生 control 点击逻辑（不派发无 touches 的伪造 touchend，避免冒泡到 windowtouchend 报错）。
			if (typeof (ui as any)?.click?.control === "function") {
				(ui as any).click.control.call(entry.btn);
			} else {
				entry.btn.dispatchEvent(new MouseEvent("click", { bubbles: false, cancelable: true }));
			}
		});
		card.append(nameEl, skillBtn);
		list.appendChild(card);
	}
	overlay.appendChild(list);

	const footer = mk("div", "ww2-cs-footer");
	const helpBtn = mk("button", "ww2-cs-help", "帮助") as HTMLButtonElement;
	helpBtn.type = "button";
	helpBtn.title = "查看游戏规则与帮助";
	helpBtn.addEventListener("click", event => {
		event.preventDefault();
		event.stopPropagation();
		showWw2Help();
	});
	footer.appendChild(helpBtn);
	overlay.appendChild(footer);

	document.body.appendChild(overlay);
}

export function installCharSelectUi(): void {
	if (typeof document === "undefined" || (window as any).__ww2CharSelectUi) return;
	(window as any).__ww2CharSelectUi = true;
	installStyle();
	const obs = new MutationObserver(() => syncCharSelect());
	obs.observe(document.body, { childList: true, subtree: true });
	setInterval(syncCharSelect, 250);
	syncCharSelect();
}
