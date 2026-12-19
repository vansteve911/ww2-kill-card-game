/**
 * 装备区选牌浮层：
 * - 自定义角色卡隐藏了无名杀原生的 `.equips` 节点，导致含装备区的选牌/弃牌（如「弃土」「效忠」「督战」「曲线救国」等）无法直接点选装备牌；
 * - 当当前由我方操作的选牌事件中，装备区存在 `.selectable` 或 `.selected` 牌时，自动在提示条右侧弹出装备区列表浮层（每行一张牌）；
 * - 点击行直接调用 `ui.click.card.call(cardNode)`，与手牌共享选牌上限，完整兼容单机、移动端与联机模式。
 */
import { game, get, ui, _status } from "noname";

const STYLE_ID = "ww2-equip-select-style";
const PANEL_ID = "ww2-equip-select";

const SUIT_SYMBOL: Record<string, string> = {
	spade: "♠",
	heart: "♥",
	club: "♣",
	diamond: "♦",
};

const SLOT_META: Record<string, { label: string; color: string; order: number }> = {
	equip1: { label: "武器", color: "#9a3c2e", order: 1 },
	equip2: { label: "防具", color: "#405862", order: 2 },
	equip3: { label: "+1载具", color: "#7a5e30", order: 3 },
	equip4: { label: "-1载具", color: "#565e36", order: 4 },
};

function mk<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
	const el = document.createElement(tag);
	if (cls) el.className = cls;
	if (text != null) el.textContent = text;
	return el;
}

function formatRank(n: number): string {
	if (n === 1) return "A";
	if (n === 11) return "J";
	if (n === 12) return "Q";
	if (n === 13) return "K";
	return n > 0 ? String(n) : "";
}

function slotMeta(card: any): { label: string; color: string; order: number } {
	const subtype = String(get.subtype(card) || "");
	return SLOT_META[subtype] || { label: "装备", color: "#5a4a38", order: 9 };
}

function installStyle(): void {
	if (document.getElementById(STYLE_ID)) return;
	const style = mk("style");
	style.id = STYLE_ID;
	style.textContent = `
		#${PANEL_ID} {
			position: fixed !important;
			z-index: 99985 !important;
			transition: none !important;
			width: 244px;
			max-width: min(260px, 44vw);
			height: auto !important;
			padding: 9px 10px 10px;
			box-sizing: border-box !important;
			background: rgba(24, 18, 13, 0.94);
			border: 1.5px solid #c9a46a;
			border-radius: 8px;
			box-shadow: 0 10px 28px rgba(0, 0, 0, 0.78), inset 0 0 0 1px rgba(255, 224, 160, 0.14);
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif;
			color: #f5e6c8;
			display: flex !important;
			flex-direction: column !important;
			gap: 7px !important;
			user-select: none;
		}
		#${PANEL_ID} * {
			position: relative !important;
			box-sizing: border-box !important;
		}
		#${PANEL_ID} .ww2-es-header {
			display: flex !important;
			align-items: center !important;
			justify-content: space-between !important;
			padding-bottom: 6px;
			border-bottom: 1px solid rgba(181, 146, 88, 0.35);
			font-size: 13px;
			font-weight: 700;
			line-height: 1.25;
			color: #f0d399;
		}
		#${PANEL_ID} .ww2-es-count {
			font-size: 11px;
			font-weight: 400;
			color: #c8b187;
		}
		#${PANEL_ID} .ww2-es-list {
			display: flex !important;
			flex-direction: column !important;
			gap: 6px !important;
			width: 100%;
		}
		#${PANEL_ID} .ww2-es-row {
			display: flex !important;
			align-items: center !important;
			gap: 7px !important;
			width: 100%;
			height: auto !important;
			padding: 6px 8px;
			border-radius: 5px;
			background: rgba(45, 33, 23, 0.92);
			border: 1px solid #8f7245;
			color: #f3e4c3;
			font-family: inherit;
			font-size: 13px;
			line-height: 1.25;
			text-align: left;
			cursor: pointer;
			transition: background 0.14s ease, border-color 0.14s ease, transform 0.1s ease;
		}
		#${PANEL_ID} .ww2-es-row:hover:not(.is-disabled) {
			background: rgba(68, 49, 33, 0.96);
			border-color: #e6c684;
		}
		#${PANEL_ID} .ww2-es-row:active:not(.is-disabled) {
			transform: scale(0.98);
		}
		#${PANEL_ID} .ww2-es-row.is-selected {
			background: linear-gradient(180deg, rgba(108, 72, 44, 0.96), rgba(74, 48, 30, 0.98));
			border: 1.5px solid #f4cf7a;
			box-shadow: 0 0 10px rgba(244, 207, 122, 0.32);
			color: #fff8e2;
		}
		#${PANEL_ID} .ww2-es-row.is-disabled {
			opacity: 0.42;
			border-style: dashed;
			cursor: not-allowed;
		}
		#${PANEL_ID} .ww2-es-slot {
			flex-shrink: 0;
			font-size: 11px;
			font-weight: 700;
			padding: 1px 5px;
			border-radius: 3px;
			color: #fff6e0;
			min-width: 44px;
			text-align: center;
			line-height: 1.3;
		}
		#${PANEL_ID} .ww2-es-sr {
			flex-shrink: 0;
			font-weight: 700;
			font-size: 13px;
			min-width: 24px;
			white-space: nowrap;
		}
		#${PANEL_ID} .ww2-es-sr.is-red { color: #e25b4b; }
		#${PANEL_ID} .ww2-es-sr.is-blk { color: #d8d2c5; }
		#${PANEL_ID} .ww2-es-name {
			flex: 1;
			min-width: 0;
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
			font-weight: 700;
		}
		#${PANEL_ID} .ww2-es-check {
			flex-shrink: 0;
			font-size: 11px;
			padding: 1px 6px;
			border-radius: 10px;
			background: #d6a449;
			color: #1f140a;
			font-weight: 700;
			line-height: 1.25;
		}
		@media (max-width: 760px), (orientation: landscape) and (max-height: 620px) {
			#${PANEL_ID} {
				width: 204px;
				max-width: 44vw;
				padding: 6px 8px 7px;
				gap: 5px !important;
			}
			#${PANEL_ID} .ww2-es-header {
				font-size: 12px;
				padding-bottom: 4px;
			}
			#${PANEL_ID} .ww2-es-list {
				gap: 4px !important;
			}
			#${PANEL_ID} .ww2-es-row {
				padding: 4px 6px;
				gap: 5px !important;
				font-size: 12px;
			}
			#${PANEL_ID} .ww2-es-slot {
				font-size: 10px;
				min-width: 38px;
				padding: 1px 4px;
			}
			#${PANEL_ID} .ww2-es-sr {
				font-size: 12px;
				min-width: 20px;
			}
			#${PANEL_ID} .ww2-es-check {
				font-size: 10px;
				padding: 1px 5px;
			}
		}
	`;
	document.head.appendChild(style);
}

function getSelectionLimitText(): string {
	const selectedCount = ((ui as any)?.selected?.cards || []).length;
	const ev: any = _status.event;
	let range: [number, number] | null = null;
	try {
		if (ev && typeof ev.selectCard !== "undefined") {
			const s = typeof ev.selectCard === "function" ? ev.selectCard() : ev.selectCard;
			if (typeof s === "number" && s > 0) range = [s, s];
			else if (Array.isArray(s) && s.length >= 2) range = [Number(s[0]) || 0, Number(s[1]) || 0];
		}
	} catch {}
	if (range) {
		const [min, max] = range;
		if (max > 0 && max < 99) {
			return min === max ? `已选 ${selectedCount}/${max}` : `已选 ${selectedCount}/${min}~${max}`;
		}
	}
	return selectedCount > 0 ? `已选 ${selectedCount}` : "点击可选";
}

function findAnchorRect(): DOMRect | null {
	const dialog: HTMLElement | null =
		((ui as any)?.dialog as HTMLElement | null) ||
		(document.querySelector("#arena > .dialog:not(.hidden), #window > .dialog:not(.hidden)") as HTMLElement | null);
	if (dialog && dialog.isConnected) {
		const style = getComputedStyle(dialog);
		const r = dialog.getBoundingClientRect();
		if (style.display !== "none" && style.visibility !== "hidden" && r.width > 40 && r.height > 16) {
			return r;
		}
	}
	const ctrl = document.getElementById("control");
	if (ctrl && ctrl.isConnected) {
		const r = ctrl.getBoundingClientRect();
		if (r.width > 40 && r.height > 16) return r;
	}
	return null;
}

function positionPanel(panel: HTMLElement): void {
	const vw = window.innerWidth;
	const vh = window.innerHeight;
	const rect = panel.getBoundingClientRect();
	const pw = rect.width || (vw <= 760 ? 204 : 244);
	const ph = rect.height || 136;
	const anchor = findAnchorRect();

	let left: number;
	let top: number;
	if (anchor) {
		left = anchor.right + 12;
		if (left + pw > vw - 10) {
			left = Math.max(10, vw - pw - 10);
		}
		top = anchor.top;
	} else {
		left = Math.min(vw - pw - 12, Math.round(vw * 0.62));
		top = Math.round(vh * 0.44);
	}
	const maxTop = Math.max(46, vh - ph - (vh <= 500 ? 110 : 170));
	top = Math.max(46, Math.min(top, maxTop));

	const body = document.body;
	const bodyRect = body.getBoundingClientRect();
	const hasTransform = getComputedStyle(body).transform !== "none";
	if (hasTransform && body.offsetWidth > 0 && body.offsetHeight > 0) {
		const scaleX = bodyRect.width / body.offsetWidth;
		const scaleY = bodyRect.height / body.offsetHeight;
		panel.style.left = `${Math.round((left - bodyRect.left) / scaleX)}px`;
		panel.style.top = `${Math.round((top - bodyRect.top) / scaleY)}px`;
	} else {
		panel.style.left = `${Math.round(left)}px`;
		panel.style.top = `${Math.round(top)}px`;
	}
}

let lastKey = "";

function clearPanel(): void {
	lastKey = "";
	document.getElementById(PANEL_ID)?.remove();
}

function syncEquipSelect(): void {
	if (typeof document === "undefined") return;
	if (document.body.classList.contains("ww2-landing") || document.getElementById("ww2-char-select")) {
		clearPanel();
		return;
	}
	const me: any = (game as any)?.me;
	const ev: any = _status?.event;
	if (!me || !ev || typeof ev.isMine !== "function" || !ev.isMine()) {
		clearPanel();
		return;
	}
	const rawEquips: any[] = typeof me.getCards === "function" ? me.getCards("e") : [];
	if (!rawEquips || !rawEquips.length) {
		clearPanel();
		return;
	}
	const equips = rawEquips
		.filter(c => c && c.classList)
		.sort((a, b) => slotMeta(a).order - slotMeta(b).order);

	const hasInteractive = equips.some(
		c => c.classList.contains("selectable") || c.classList.contains("selected")
	);
	if (!hasInteractive) {
		clearPanel();
		return;
	}

	const countText = getSelectionLimitText();
	const key = [
		countText,
		...equips.map(c => {
			const sel = c.classList.contains("selected") ? "S" : c.classList.contains("selectable") ? "A" : "D";
			return `${c.cardid || c.name}:${sel}`;
		}),
	].join("|");

	let panel = document.getElementById(PANEL_ID);
	if (panel && key === lastKey) {
		positionPanel(panel);
		return;
	}
	lastKey = key;

	panel?.remove();
	panel = mk("div");
	panel.id = PANEL_ID;
	panel.setAttribute("role", "region");
	panel.setAttribute("aria-label", "装备区可选牌");

	const stop = (e: Event) => e.stopPropagation();
	for (const type of ["mousedown", "mouseup", "touchstart", "touchend", "click"]) {
		panel.addEventListener(type, stop, false);
	}

	const header = mk("div", "ww2-es-header");
	header.append(mk("span", undefined, "装备区牌"), mk("span", "ww2-es-count", countText));
	panel.appendChild(header);

	const list = mk("div", "ww2-es-list");
	for (const card of equips) {
		const isSelected = card.classList.contains("selected");
		const isSelectable = card.classList.contains("selectable");
		const canToggle = isSelected || isSelectable;

		const row = mk(
			"button",
			`ww2-es-row${isSelected ? " is-selected" : ""}${!canToggle ? " is-disabled" : ""}`
		) as HTMLButtonElement;
		row.type = "button";
		row.disabled = !canToggle;

		const meta = slotMeta(card);
		const slotEl = mk("span", "ww2-es-slot", meta.label);
		slotEl.style.background = meta.color;

		const suit = String(get.suit(card) || "");
		const suitSym = SUIT_SYMBOL[suit] || "";
		const rank = formatRank(Number(get.number(card)));
		const isRed = suit === "heart" || suit === "diamond";
		const srEl = mk("span", `ww2-es-sr ${isRed ? "is-red" : "is-blk"}`, `${suitSym}${rank}`);

		const cardName = get.translation(card.name) || String(card.name || "");
		const nameEl = mk("span", "ww2-es-name", cardName);
		row.title = `${meta.label} · ${suitSym}${rank} ${cardName}`;

		row.append(slotEl, srEl, nameEl);
		if (isSelected) {
			row.appendChild(mk("span", "ww2-es-check", "已选"));
		}

		if (canToggle) {
			row.addEventListener("click", event => {
				event.preventDefault();
				event.stopPropagation();
				try {
					(_status as any).clicked = false;
					if (typeof (ui as any)?.click?.card === "function") {
						(ui as any).click.card.call(card);
					}
					(_status as any).clicked = false;
				} catch (err) {
					console.error("[ww2kill] equipSelect click failed:", err);
				}
				syncEquipSelect();
			});
		}

		list.appendChild(row);
	}
	panel.appendChild(list);

	document.body.appendChild(panel);
	positionPanel(panel);
}

export function installEquipSelectUi(): void {
	if (typeof document === "undefined" || (window as any).__ww2EquipSelectUi) return;
	(window as any).__ww2EquipSelectUi = true;
	installStyle();
	const obs = new MutationObserver(() => syncEquipSelect());
	obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
	window.addEventListener("resize", () => {
		const panel = document.getElementById(PANEL_ID);
		if (panel) positionPanel(panel);
	});
	setInterval(syncEquipSelect, 180);
	syncEquipSelect();
}
