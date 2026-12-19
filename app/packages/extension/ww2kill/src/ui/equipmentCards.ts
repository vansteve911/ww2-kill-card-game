/**
 * 装备牌牌面接入。
 *
 * 图片全幅铺底；名称左上竖排、花色右上、类型左下、技右下。
 * 装备区里的牌只有 42px，游戏本身会隐藏所有子节点，只保留图片。
 */
import { lib, get } from "noname";
import { showCardDetail } from "./cardDetail.js";

const EQUIP_CARDS = new Set([
	"dawan", "cixiong", "zixin", "zixing", "zhuque", "guanshi", "hualiu", "huailiu", "qinggang", "qinglong",
	"zhuahuang", "zhuahuangfeidian", "chitu", "zhuge", "fangtian", "zhangba", "jueying", "dilu", "qilin",
	"hanbing", "guding", "bagua", "renwang", "tengjia", "baiyin",
]);

const EQUIP_ART_ALIAS: Record<string, string> = {
	zhuahuang: "zhuahuangfeidian",
	zixin: "zixing",
	hualiu: "huailiu",
};

const EQUIP_TYPES: Record<string, { text: string; color: string }> = {
	equip1: { text: "武器", color: "#9a3c2e" },
	equip2: { text: "防具", color: "#405862" },
	equip3: { text: "+1载具", color: "#7a5e30" },
	equip4: { text: "−1载具", color: "#565e36" },
};

function mk<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
	const el = document.createElement(tag);
	if (cls) el.className = cls;
	if (text != null) el.textContent = text;
	return el;
}

function installStyle(): void {
	if (document.getElementById("ww2-equip-card-style")) return;
	const style = mk("style");
	style.id = "ww2-equip-card-style";
	style.textContent = `
		.card.ww2-equip-card {
			--ww2-art: none; --ww2-equip-color: #405862;
			border-radius: 6px; overflow: hidden;
			background-color: #d4c6a8 !important;
			background-image: var(--ww2-art) !important;
			background-size: cover !important;
			background-position: center !important;
			background-repeat: no-repeat !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif;
		}
		.card.ww2-equip-card > .image { display: none !important; }
		.card.ww2-equip-card::after {
			content: ""; position: absolute; inset: 0; z-index: 1; pointer-events: none;
			border-radius: 6px;
			background: linear-gradient(180deg, rgba(10,13,9,.34) 0%, rgba(10,13,9,0) 27%, rgba(10,13,9,0) 68%, rgba(10,13,9,.52) 100%);
		}
		.card.ww2-equip-card > .name {
			position: absolute !important;
			top: 8px !important; left: 9px !important;
			width: 17px; height: auto !important;
			box-sizing: border-box;
			padding: 2px 1px;
			background: #e9dec6;
			border: 1px solid #5b3d27;
			border-radius: 2px;
			box-shadow: 0 1px 3px #0006;
			color: #482c1c !important;
			text-shadow: none !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-weight: 700 !important;
			font-size: 13px !important;
			line-height: 14px !important;
			text-align: center;
			writing-mode: vertical-rl;
			-webkit-writing-mode: vertical-rl;
			text-orientation: upright;
			letter-spacing: 0;
			white-space: nowrap;
			z-index: 5;
		}
		.card.ww2-equip-card > .name.long { font-size: 11px !important; line-height: 12px !important; }
		.card.ww2-equip-card > .name.longlong { font-size: 10px !important; line-height: 11px !important; }
		.card.ww2-equip-card > .info {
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
		.card.ww2-equip-card > .info > span {
			display: inline !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-weight: 700 !important;
		}
		.card.ww2-equip-card > .info.red { color: #a63b2d !important; }
		.card.ww2-equip-card > .range { display: none !important; }
		.card.ww2-equip-card > .ww2-equip-type {
			position: absolute; left: 9px; bottom: 5px; z-index: 5;
			height: 19px; box-sizing: border-box;
			display: flex; align-items: center;
			width: max-content; max-width: calc(100% - 28px);
			padding: 0 5px;
			background: #e9dec6;
			border: 1px solid var(--ww2-equip-color);
			border-left: 3px solid var(--ww2-equip-color);
			border-radius: 2px;
			color: var(--ww2-equip-color) !important;
			text-shadow: none !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-weight: 700;
			font-size: 12px;
			line-height: 1;
			white-space: nowrap;
		}
		.card.ww2-equip-card > .ww2-equip-skill {
			position: absolute; right: 5px; bottom: 5px; z-index: 7;
			width: 20px; height: 20px;
			display: flex; align-items: center; justify-content: center;
			padding: 0;
			background: #2e2017;
			border: 1px solid #b09258;
			border-radius: 3px;
			box-shadow: 0 1px 3px #0007;
			color: #e8d296;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif;
			font-size: 11px;
			font-weight: 700;
			line-height: 1;
			cursor: pointer;
			pointer-events: auto;
		}
		.card.ww2-equip-card > .ww2-equip-skill:hover { background: #5a3b29; color: #fff3cf; }
		.card.ww2-equip-card.infohidden::after { display: none; }
		.card.ww2-equip-card.infohidden > .name,
		.card.ww2-equip-card.infohidden > .info,
		.card.ww2-equip-card.infohidden > .ww2-equip-type,
		.card.ww2-equip-card.infohidden > .ww2-equip-skill { display: none !important; }
		.card.ww2-equip-card.infohidden { background-image: var(--cardback-url) !important; background-size: 100% 100% !important; }
	`;
	document.head.appendChild(style);
}

function artUrl(id: string): string {
	const base = typeof (lib as any).assetURL === "string" ? (lib as any).assetURL : "";
	const fileId = EQUIP_ART_ALIAS[id] || id;
	return `${base}extension/ww2kill/image/card/ww2_${fileId}.jpg`;
}

function typeOf(card: HTMLElement): { text: string; color: string } {
	const subtype = card.dataset.cardSubtype || "";
	return EQUIP_TYPES[subtype] || { text: "装备", color: "#405862" };
}

function equipInfo(id: string): { name: string; desc: string } {
	let name = get.translation(id) || id;
	let desc = get.translation(id + "_skill_info");
	if (!desc || desc === id + "_skill_info") desc = (lib.translate as any)?.[id + "_skill_info"];
	if (!desc) {
		desc = get.translation(id + "_info");
		if (desc === id + "_info") desc = undefined as any;
	}
	if (!desc) desc = (lib.card as any)?.[id]?.info;
	return { name, desc: desc || "暂无说明" };
}

function showEquipInfo(id: string, typeText: string, color: string): void {
	document.getElementById("ww2-equip-modal")?.remove();
	const modal = mk("div");
	modal.id = "ww2-equip-modal";
	modal.style.cssText =
		"position:fixed;inset:0;z-index:100001;background:rgba(0,0,0,.64);display:flex;" +
		"align-items:center;justify-content:center;padding:16px;box-sizing:border-box;";

	const box = mk("div");
	box.style.cssText =
		"position:relative;display:block;width:min(620px,92vw);max-height:78vh;overflow-y:auto;" +
		"box-sizing:border-box;background:#231f1a;color:#eee;border:1px solid #8d7448;" +
		"border-radius:8px;padding:16px 20px;box-shadow:0 6px 30px #0009;text-align:left;";

	const { name, desc } = equipInfo(id);
	const title = mk("h3", "", `【${name}】的装备技能`);
	title.style.cssText = "margin:0 0 10px;padding:0;color:#e8d296;font-size:18px;font-weight:700;line-height:1.4;font-family:'Songti SC','STSong','SimSun','WW2Songti',serif;";
	box.appendChild(title);

	const type = mk("div", "", typeText);
	type.style.cssText =
		`display:inline-block;margin:0 0 12px;padding:2px 10px;background:${color};color:#f0e7d5;` +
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

function ensureType(card: HTMLElement, typeText: string): void {
	let el = card.querySelector(".ww2-equip-type") as HTMLElement | null;
	if (!el) {
		el = mk("div", "ww2-equip-type");
		card.appendChild(el);
	}
	if (el.textContent !== typeText) el.textContent = typeText;
}

function ensureSkill(card: HTMLElement, typeText: string, color: string): void {
	if (card.querySelector(".ww2-equip-skill")) return;
	const btn = mk("button", "ww2-equip-skill", "技");
	btn.type = "button";
	btn.title = "查看装备技能";
	btn.setAttribute("aria-label", "查看装备技能");
	btn.addEventListener("pointerdown", e => e.stopPropagation());
	btn.addEventListener("mousedown", e => e.stopPropagation());
	btn.addEventListener("touchstart", e => e.stopPropagation());
	btn.addEventListener("click", e => {
		e.preventDefault();
		e.stopPropagation();
		const id = card.dataset.cardName || "";
		if (showCardDetail(id, () => showEquipInfo(id, typeText, color))) return;
		showEquipInfo(id, typeText, color);
	});
	card.appendChild(btn);
}

function apply(card: HTMLElement): void {
	if ((lib.config as any)?.hide_card_image) return;
	const id = card.dataset.cardName || "";
	if (!EQUIP_CARDS.has(id)) return;
	card.classList.add("ww2-equip-card");
	card.style.setProperty("--ww2-art", `url("${artUrl(id)}")`);
	const type = typeOf(card);
	card.style.setProperty("--ww2-equip-color", type.color);
	ensureType(card, type.text);
	ensureSkill(card, type.text, type.color);
}

function ensureCards(): void {
	if (typeof document === "undefined") return;
	for (const el of Array.from(document.querySelectorAll(".card")) as HTMLElement[]) apply(el);
}

function patchDefinitions(): void {
	for (const id of EQUIP_CARDS) {
		const def = (lib.card as any)?.[id];
		if (!def) continue;
		def.image = `ext:ww2kill/image/card/ww2_${id}.jpg`;
		def.fullimage = true;
		def.__ww2EquipCard = true;
	}
}

export function installEquipmentCards(): void {
	if (typeof window === "undefined") return;
	installStyle();
	patchDefinitions();
	if ((window as any).__ww2EquipCardTimer) return;
	(window as any).__ww2EquipCardTimer = setInterval(ensureCards, 500);
	ensureCards();
}
