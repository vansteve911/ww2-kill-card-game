/**
 * 用例中的「牌」字符串解析与创建。
 *
 * 用例写法：`杀♠3`、`闪♦4`、`装甲集群♦2`（显示名 + 花色符号 + 点数）。
 * 内部名沿用三国杀（sha / shan / jiu ...），显示名由 data/rename.json 覆盖。
 */
import { lib, game, get } from "noname";

export const SUIT_NAME: Record<string, string> = {
	"♠": "spade",
	"♥": "heart",
	"♣": "club",
	"♦": "diamond",
};
export const SUIT_SYMBOL: Record<string, string> = {
	spade: "♠",
	heart: "♥",
	club: "♣",
	diamond: "♦",
};

export interface CardSpec {
	raw: string;
	/** 内部牌名（sha / shan / ...） */
	name?: string;
	/** spade / heart / club / diamond */
	suit?: string;
	number?: number;
	hasSuit: boolean;
	hasNumber: boolean;
}

let displayToId: Map<string, string> | null = null;

/** 显示名（中文）→ 内部牌名 */
export function cardNameMap(): Map<string, string> {
	if (displayToId) return displayToId;
	const map = new Map<string, string>();
	for (const id of Object.keys(lib.card || {})) {
		const disp = (lib.translate as any)?.[id];
		if (typeof disp === "string" && disp && !map.has(disp)) map.set(disp, id);
	}
	// 允许直接使用内部名
	for (const id of Object.keys(lib.card || {})) map.set(id, id);
	displayToId = map;
	return map;
}

export function numberFromText(text: string): number | undefined {
	const t = text.trim().toUpperCase();
	if (!t) return undefined;
	if (t === "J") return 11;
	if (t === "Q") return 12;
	if (t === "K") return 13;
	if (t === "A") return 1;
	const n = parseInt(t, 10);
	return Number.isFinite(n) ? n : undefined;
}

export function numberToText(n: number | undefined): string {
	if (n == null) return "";
	if (n === 1) return "1";
	if (n === 11) return "J";
	if (n === 12) return "Q";
	if (n === 13) return "K";
	return String(n);
}

/** 解析 `杀♠3` / `闪♦4` / `♠5` / `♦` 之类的片段 */
export function parseCardToken(raw: string): CardSpec {
	const text = String(raw ?? "").trim();
	const suitChar = (text.match(/[♠♥♣♦]/) || [])[0];
	let namePart = text;
	let numPart = "";
	let suit: string | undefined;
	let hasSuit = false;
	if (suitChar) {
		hasSuit = true;
		const idx = text.indexOf(suitChar);
		namePart = text.slice(0, idx).trim();
		numPart = text.slice(idx + 1).trim();
		suit = SUIT_NAME[suitChar];
	}
	const number = numPart ? numberFromText(numPart) : undefined;
	const name = namePart ? cardNameMap().get(namePart) : undefined;
	return {
		raw: text,
		name,
		suit,
		number,
		hasSuit,
		hasNumber: number != null,
	};
}

/** 用例里的「名称」是否是一张牌（而不是技能/占位符） */
export function isCardName(text: string): boolean {
	return cardNameMap().has(String(text ?? "").trim());
}

/** 牌 → 用例字符串（如 杀♠3） */
export function formatCard(card: any): string {
	if (!card) return "";
	const name = (lib.translate as any)?.[card.name] || card.name || "";
	const rawSuit = get.suit(card);
	const rawNumber = get.number(card);
	const suit = rawSuit && rawSuit !== "none" ? SUIT_SYMBOL[rawSuit] || "" : "";
	const num = rawNumber ? numberToText(rawNumber) : "";
	return `${name}${suit}${num}`;
}

/** 一张牌是否匹配 spec（spec 未写的字段不比较） */
export function cardMatches(card: any, spec: CardSpec): boolean {
	if (!card) return false;
	if (spec.name && card.name !== spec.name) return false;
	if (spec.hasSuit && get.suit(card) !== spec.suit) return false;
	if (spec.hasNumber && get.number(card) !== spec.number) return false;
	return true;
}

export function playerCards(player: any, position = "hej"): any[] {
	return player.getCards(position).slice();
}

/** 在玩家手牌/装备/判定区中找第一张匹配的实体牌 */
export function findPlayerCard(player: any, token: string, position = "hej"): any | undefined {
	const spec = typeof token === "string" ? parseCardToken(token) : token;
	if (!spec.name) return undefined;
	return playerCards(player, position).find(card => cardMatches(card, spec as CardSpec));
}

/** 创建一张实体牌（不放入牌堆，初始在 ui.special） */
export function createCard(token: string | CardSpec): any {
	const spec = typeof token === "string" ? parseCardToken(token) : token;
	// 判定牌用例可能只写「♥5」：用基础牌名占位，花色/点数才是判定需要的
	const name = spec.name || (spec.hasSuit && spec.hasNumber ? "sha" : undefined);
	if (!name) throw new Error(`无法识别的牌：${spec.raw}`);
	return game.createCard(name, spec.suit, spec.number);
}

/** 把牌插到牌堆顶（按传入顺序：第一个在顶） */
export function putOnDeckTop(tokens: string[]): any[] {
	const created: any[] = [];
	for (const token of tokens) {
		try {
			const card = createCard(token);
			card.remove();
			if (ui.cardPile.firstChild) ui.cardPile.insertBefore(card, ui.cardPile.firstChild);
			else ui.cardPile.appendChild(card);
			created.push(card);
		} catch (e) {
			console.error("放牌堆顶失败", token, e);
		}
	}
	// 逐个 insertBefore 会让最后一张在顶；倒序插入以保持 tokens[0] 在顶
	if (created.length > 1) {
		for (let i = created.length - 1; i >= 0; i--) {
			const card = created[i];
			card.remove();
			if (ui.cardPile.firstChild) ui.cardPile.insertBefore(card, ui.cardPile.firstChild);
			else ui.cardPile.appendChild(card);
		}
	}
	return created;
}
