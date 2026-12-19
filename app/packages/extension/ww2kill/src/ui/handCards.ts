/**
 * 基本牌 / 锦囊牌牌面接入。
 *
 * 图片是底层：扩展 image/card/ww2_<id>.jpg。
 * 名称/花色/类型写在 DOM 上层；锦囊右下角是信息按钮。
 */
import { lib, get } from "noname";
import { showCardDetail } from "./cardDetail.js";

type HandKind = "basic" | "trick";

const HAND_CARDS: Record<string, HandKind> = {
	sha: "basic",
	shan: "basic",
	tao: "basic",
	jiu: "basic",
	juedou: "trick",
	shunshou: "trick",
	huogong: "trick",
	taoyuan: "trick",
	nanman: "trick",
	wanjian: "trick",
	lebu: "trick",
	guohe: "trick",
	wuzhong: "trick",
	wuxie: "trick",
	wugu: "trick",
	bingliang: "trick",
	shandian: "trick",
	jiedao: "trick",
};

function mk<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
	const el = document.createElement(tag);
	if (cls) el.className = cls;
	if (text != null) el.textContent = text;
	return el;
}

function installStyle(): void {
	if (document.getElementById("ww2-hand-card-style")) return;
	const style = mk("style");
	style.id = "ww2-hand-card-style";
	style.textContent = `
		.card.ww2-hand-card {
			--ww2-art: none;
			border-radius: 6px;
			overflow: hidden;
			background-color: #d8c8a8 !important;
			background-image: var(--ww2-art) !important;
			background-size: cover !important;
			background-position: center !important;
			background-repeat: no-repeat !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif;
		}
		.card.ww2-hand-card > .image { display: none !important; }
		.card.ww2-hand-card::after {
			content: ""; position: absolute; inset: 0; z-index: 1; pointer-events: none;
			border-radius: 6px;
			background: linear-gradient(180deg, rgba(10,13,9,.34) 0%, rgba(10,13,9,0) 27%, rgba(10,13,9,0) 68%, rgba(10,13,9,.52) 100%);
		}
		.card.ww2-hand-card > .name {
			position: absolute !important;
			top: 5px !important; left: 5px !important;
			width: 14px; height: auto !important;
			box-sizing: border-box;
			padding: 3px 1px 2px;
			background: #e9dec6;
			border: 1px solid #5b3d27;
			border-radius: 2px;
			box-shadow: 0 1px 3px #0006;
			color: #482c1c !important;
			text-shadow: none !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-weight: 700 !important;
			font-size: 12px !important;
			line-height: 13px !important;
			text-align: center;
			writing-mode: vertical-rl;
			-webkit-writing-mode: vertical-rl;
			text-orientation: upright;
			letter-spacing: 0;
			white-space: nowrap;
			z-index: 5;
		}
		.card.ww2-hand-card > .info {
			position: absolute !important;
			top: 5px !important; right: 5px !important; left: auto !important;
			display: inline-flex; align-items: center;
			width: max-content; max-width: calc(100% - 10px);
			padding: 2px 3px 1px;
			background: #e9dec6;
			border: 1px solid #6e4c30;
			border-radius: 2px;
			box-shadow: 0 1px 3px #0006;
			color: #2e2116 !important;
			text-shadow: none !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-weight: 700 !important;
			font-size: 13px !important;
			line-height: 1 !important;
			white-space: nowrap;
			word-spacing: -0.05em;
			z-index: 5;
		}
		.card.ww2-hand-card > .info > span {
			display: inline !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-weight: 700 !important;
		}
		.card.ww2-hand-card > .info.red { color: #a63b2d !important; }
		.card.ww2-hand-card > .range { display: none !important; }
		.card.ww2-hand-card > .ww2-type {
			position: absolute; left: 5px; bottom: 5px; z-index: 5;
			height: 16px; box-sizing: border-box;
			display: flex; align-items: center;
			padding: 0 4px;
			background: #e9dec6;
			border: 1px solid #564468;
			border-left: 3px solid #564468;
			border-radius: 2px;
			color: #564468 !important;
			text-shadow: none !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-weight: 700;
			font-size: 11px;
			line-height: 1;
		}
		.card.ww2-hand-card > .ww2-info-btn {
			position: absolute; right: 5px; bottom: 5px; z-index: 7;
			width: 17px; height: 17px;
			display: flex; align-items: center; justify-content: center;
			padding: 0;
			background: #2e2017;
			border: 1px solid #b09258;
			border-radius: 3px;
			box-shadow: 0 1px 3px #0007;
			color: #e8d296;
			cursor: pointer;
			pointer-events: auto;
		}
		.card.ww2-hand-card > .ww2-info-btn:hover { background: #5a3b29; color: #fff3cf; }
		.card.ww2-hand-card > .ww2-info-btn .ww2-info-glyph {
			display: flex; align-items: center; justify-content: center;
			width: 11px; height: 11px;
			box-sizing: border-box;
			border: 1.5px solid #e8d296;
			border-radius: 50%;
			font-family: Georgia, "Times New Roman", serif;
			font-size: 8px;
			font-weight: 700;
			line-height: 1;
		}
		.card.ww2-hand-card.infohidden::after { display: none; }
		.card.ww2-hand-card.infohidden > .name,
		.card.ww2-hand-card.infohidden > .info,
		.card.ww2-hand-card.infohidden > .ww2-type,
		.card.ww2-hand-card.infohidden > .ww2-info-btn { display: none !important; }
		.card.ww2-hand-card.infohidden { background-image: var(--cardback-url) !important; background-size: 100% 100% !important; }
	`;
	document.head.appendChild(style);
}

function artUrl(id: string): string {
	const base = typeof (lib as any).assetURL === "string" ? (lib as any).assetURL : "";
	return `${base}extension/ww2kill/image/card/ww2_${id}.jpg`;
}

function cardInfo(id: string): { name: string; desc: string } {
	const name = get.translation(id) || id;
	let desc = get.translation(id + "_info");
	if (!desc || desc === id + "_info") desc = (lib.translate as any)?.[id + "_info"];
	if (!desc) desc = (lib.card as any)?.[id]?.info;
	return { name, desc: desc || "暂无说明" };
}

function showInfo(id: string): void {
	document.getElementById("ww2-hand-modal")?.remove();
	const modal = mk("div");
	modal.id = "ww2-hand-modal";
	modal.style.cssText =
		"position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.64);display:flex;" +
		"align-items:center;justify-content:center;padding:16px;box-sizing:border-box;";

	const box = mk("div");
	box.style.cssText =
		"position:relative;display:block;width:min(620px,92vw);max-height:78vh;overflow-y:auto;" +
		"box-sizing:border-box;background:#231f1a;color:#eee;border:1px solid #8d7448;" +
		"border-radius:8px;padding:16px 20px;box-shadow:0 6px 30px #0009;text-align:left;";

	const { name, desc } = cardInfo(id);
	const title = mk("h3", "", `【${name}】`);
	title.style.cssText = "margin:0 0 10px;padding:0;color:#e8d296;font-size:18px;font-weight:700;line-height:1.4;font-family:'Songti SC','STSong','SimSun','WW2Songti',serif;";
	box.appendChild(title);

	const type = mk("div", "", "锦囊");
	type.style.cssText =
		"display:inline-block;margin:0 0 12px;padding:2px 10px;background:#564468;color:#f0e7d5;" +
		"border-radius:3px;font-size:12px;line-height:18px;font-family:'Songti SC','STSong','SimSun','WW2Songti',serif;";
	box.appendChild(type);

	const body = mk("div", "", desc);
	body.style.cssText = "display:block;margin:4px 0 0;color:#ddd;font-size:14px;line-height:1.75;white-space:pre-wrap;font-family:'Songti SC','STSong','SimSun','WW2Songti',serif;";
	box.appendChild(body);

	const actions = mk("div");
	actions.style.cssText = "display:flex;justify-content:flex-end;margin-top:16px;";
	const close = mk("button", "", "关闭");
	close.style.cssText = "padding:5px 16px;background:#3a3329;color:#eee;border:1px solid #8d7448;border-radius:4px;cursor:pointer;font-size:13px;";
	close.onclick = () => modal.remove();
	actions.appendChild(close);
	box.appendChild(actions);

	modal.appendChild(box);
	modal.onclick = e => {
		if (e.target === modal) modal.remove();
	};
	document.body.appendChild(modal);
}

function ensureInfoButton(card: HTMLElement): void {
	if (card.querySelector(".ww2-info-btn")) return;
	const btn = mk("button", "ww2-info-btn");
	btn.type = "button";
	btn.title = "查看卡牌详情";
	btn.setAttribute("aria-label", "查看卡牌详情");
	btn.appendChild(mk("span", "ww2-info-glyph", "i"));
	btn.addEventListener("pointerdown", e => e.stopPropagation());
	btn.addEventListener("mousedown", e => e.stopPropagation());
	btn.addEventListener("touchstart", e => e.stopPropagation());
	btn.addEventListener("click", e => {
		e.preventDefault();
		e.stopPropagation();
		const id = card.dataset.cardName || "";
		if (showCardDetail(id, () => showInfo(id))) return;
		showInfo(id);
	});
	card.appendChild(btn);
}

function ensureType(card: HTMLElement): void {
	if (card.querySelector(".ww2-type")) return;
	card.appendChild(mk("div", "ww2-type", "锦囊"));
}

function apply(card: HTMLElement): void {
	if ((lib.config as any)?.hide_card_image) return;
	const id = card.dataset.cardName || "";
	const kind = HAND_CARDS[id];
	if (!kind) return;
	card.classList.add("ww2-hand-card");
	card.classList.toggle("ww2-hand-basic", kind === "basic");
	card.classList.toggle("ww2-hand-trick", kind === "trick");
	card.style.setProperty("--ww2-art", `url("${artUrl(id)}")`);
	if (kind === "trick") ensureType(card);
	ensureInfoButton(card);
}

function ensureCards(): void {
	if (typeof document === "undefined") return;
	for (const el of Array.from(document.querySelectorAll(".card")) as HTMLElement[]) apply(el);
}

function patchDefinitions(): void {
	for (const id of Object.keys(HAND_CARDS)) {
		const def = (lib.card as any)?.[id];
		if (!def) continue;
		def.image = `ext:ww2kill/image/card/ww2_${id}.jpg`;
		def.fullimage = true;
		def.__ww2HandCard = true;
	}
}

export function installHandCards(): void {
	if (typeof window === "undefined") return;
	installStyle();
	patchDefinitions();
	if ((window as any).__ww2HandCardTimer) return;
	(window as any).__ww2HandCardTimer = setInterval(ensureCards, 500);
	ensureCards();
}
