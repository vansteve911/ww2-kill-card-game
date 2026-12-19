/**
 * 把用例的 `initial` / `final` 文本解析成结构化状态，并把 initial 注入游戏。
 *
 * 用例写法（v2）：
 *   希特勒(1) hp4 [杀♠3,闪♦4,杀♥7] 装备[]
 *   蒙哥马利(5) hp1 [闪♦6] 装备[+1马]
 *   隆美尔(4) hp4 maxHp4 主公
 *   牌堆顶固定：先{闪♦4}后{杀♥8}
 */
import { game, get, lib, ui, _status } from "noname";
import { CardSpec, createCard, findPlayerCard, formatCard, isCardName, parseCardToken } from "./cards.js";

export interface ParsedStatePlayer {
	seat: number;
	name: string;
	hp?: number;
	maxHp?: number;
	hand?: string[];
	equip?: string[];
	judge?: string[];
	turnedOver?: boolean;
	dying?: boolean;
	zhu?: boolean;
	raw: string;
}

export interface ParsedState {
	players: Map<number, ParsedStatePlayer>;
	deckTop: string[];
	lines: string[];
}

const EQUIP_ALIAS: Record<string, string> = {
	武器: "qinglong",
	防具: "bagua",
	"+1马": "dilu",
	"-1马": "chitu",
	"1马": "dilu",
	青龙偃月刀: "qinglong",
	八卦阵: "bagua",
};

function splitTokens(text: string): string[] {
	return String(text ?? "")
		.split(/[,，、]/)
		.map(s => s.trim())
		.filter(Boolean);
}

function bracket(line: string, label: string): string | undefined {
	const m = line.match(new RegExp(`${label}\\[([^\\]]*)\\]`));
	return m ? m[1] : undefined;
}

function handBracket(line: string): string | undefined {
	const cleaned = line.replace(/装备\[[^\]]*\]/g, "").replace(/判定区\[[^\]]*\]/g, "");
	const m = cleaned.match(/\[([^\]]*)\]/);
	return m ? m[1] : undefined;
}

/** 解析一手牌；跳过「+2」「摸1张」「手牌不变」等占位描述 */
export function parseHandTokens(text: string | undefined): string[] {
	if (!text) return [];
	const out: string[] = [];
	for (const raw of splitTokens(text)) {
		let t = raw.replace(/[（(].*?[)）]/g, "").trim();
		// 去掉箭头注释：闪♦4→被弃 只保留前半
		t = t.split("→")[0].trim();
		if (!t) continue;
		if (/^[+＋]\d+/.test(t)) continue;
		if (/^\d+张$/.test(t)) continue;
		if (t.includes("摸") || t.includes("不变") || t.includes("已用") || t.includes("或") || t.includes("按")) continue;
		if (!isCardName(parseCardToken(t).name || "")) continue;
		out.push(t);
	}
	return out;
}

export function parseEquipTokens(text: string | undefined): string[] {
	if (!text || !text.trim()) return [];
	const out: string[] = [];
	for (const raw of splitTokens(text)) {
		const t = raw.trim();
		if (!t) continue;
		const mapped = EQUIP_ALIAS[t] || t;
		const spec = parseCardToken(mapped);
		if (spec.name) out.push(spec.name);
	}
	return out;
}

/** 解析状态行（initial 或 final 都适用） */
export function parseStateLines(lines: string[]): ParsedState {
	const players = new Map<number, ParsedStatePlayer>();
	const deckTop: string[] = [];
	for (const line of lines || []) {
		const text = String(line || "").trim();
		if (!text) continue;
		if (/^牌堆顶/.test(text) || /^判定牌/.test(text)) {
			for (const m of text.matchAll(/\{([^}]+)\}/g)) {
				const tok = m[1].trim();
				const spec = parseCardToken(tok);
				if (spec.hasSuit && spec.hasNumber) deckTop.push(tok);
			}
			continue;
		}
		const m = text.match(/^(.+?)\((\d+)\)\s*(.*)$/);
		if (!m) continue;
		const name = m[1].trim();
		const seat = parseInt(m[2], 10);
		const rest = m[3] || "";
		if (!Number.isFinite(seat)) continue;
		const item: ParsedStatePlayer = { seat, name, raw: text };
		const hp = rest.match(/hp(\d+)/i);
		if (hp) item.hp = parseInt(hp[1], 10);
		const maxHp = rest.match(/maxHp(\d+)/i);
		if (maxHp) item.maxHp = parseInt(maxHp[1], 10);
		const hand = handBracket(rest);
		if (hand != null) item.hand = parseHandTokens(hand);
		const equip = bracket(rest, "装备");
		if (equip != null) item.equip = parseEquipTokens(equip);
		const judge = bracket(rest, "判定区");
		if (judge != null) item.judge = parseHandTokens(judge);
		if (/主公/.test(rest)) item.zhu = true;
		if (/濒死/.test(rest)) item.dying = true;
		if (/翻面/.test(rest)) item.turnedOver = true;
		players.set(seat, item);
	}
	return { players, deckTop, lines };
}

function discardCard(card: any): void {
	try {
		card.remove();
		ui.discardPile.appendChild(card);
	} catch (e) {
		console.error("清空牌失败", e);
	}
}

function clearPlayerCards(player: any): void {
	for (const c of player.getCards("h").slice()) discardCard(c);
	for (const c of player.getCards("e").slice()) discardCard(c);
	for (const c of player.getCards("j").slice()) discardCard(c);
	try {
		player.update();
	} catch (e) {}
}

/** 座位号（1~6）→ 玩家，优先用 storage.ww2TestSeat，其次 game.players[seat-1] */
export function playerBySeat(seat: number): any {
	if (!Number.isFinite(seat)) return undefined;
	const all = game.players.concat(game.dead || []);
	const byStorage = all.find((p: any) => p.storage && p.storage.ww2TestSeat === seat);
	if (byStorage) return byStorage;
	const byPos = all.find((p: any) => parseInt(p.dataset?.position, 10) === seat - 1);
	if (byPos) return byPos;
	return all[seat - 1];
}

export function seatOf(player: any): number {
	if (!player) return 0;
	if (player.storage && Number.isFinite(player.storage.ww2TestSeat)) return player.storage.ww2TestSeat;
	const pos = parseInt(player.dataset?.position, 10);
	return Number.isFinite(pos) ? pos + 1 : game.players.indexOf(player) + 1;
}

export function displayName(player: any): string {
	try {
		return get.translation(player) || player.name || "";
	} catch (e) {
		return player?.name || "";
	}
}

/** 把 initial 状态注入当前对局 */
export async function applyInitialState(caseData: any): Promise<void> {
	const parsed = parseStateLines(caseData?.initial || []);

	// 稳定座位号，并清空所有座位的手牌/装备/判定区
	game.players.forEach((p: any, i: number) => {
		p.storage.ww2TestSeat = i + 1;
		clearPlayerCards(p);
	});

	for (const [seat, item] of parsed.players) {
		const p = playerBySeat(seat);
		if (!p) {
			console.warn("初始状态：找不到座位", seat, item.raw);
			continue;
		}
		if (item.maxHp != null) p.maxHp = item.maxHp;
		if (item.hp != null) {
			p.hp = item.hp;
			// 用例只写 hp 时，保证上限足够（例如丘吉尔 hp4 / 基础上限3）
			if (p.hp > p.maxHp) p.maxHp = p.hp;
		}
		// 主帅：确保 isZhu 状态与用例一致
		if (item.zhu) {
			p.isZhu = true;
			p.identity = "zhu";
			try {
				p.setIdentity("zhu");
			} catch (e) {}
		}
		p.update();

		const handCards = (item.hand || []).map(tok => createCard(tok));
		if (handCards.length) {
			await p.gain(handCards);
		}
		for (const name of item.equip || []) {
			try {
				const card = game.createCard(name);
				await p.equip(card);
			} catch (e) {
				console.error("装备注入失败", name, e);
			}
		}
		for (const tok of item.judge || []) {
			try {
				const card = createCard(tok);
				await p.addJudge(card);
			} catch (e) {
				console.error("判定区注入失败", tok, e);
			}
		}
		if (item.turnedOver) {
			try {
				await p.turnOver(true);
			} catch (e) {
				console.error("翻面注入失败", e);
			}
		}
	}

	// 牌堆顶：按用例顺序，第一个在顶
	const topCards = parsed.deckTop.map(tok => createCard(tok));
	for (let i = topCards.length - 1; i >= 0; i--) {
		const card = topCards[i];
		try {
			card.remove();
			if (ui.cardPile.firstChild) ui.cardPile.insertBefore(card, ui.cardPile.firstChild);
			else ui.cardPile.appendChild(card);
		} catch (e) {
			console.error("牌堆顶注入失败", e);
		}
	}

	await game.delay(0);
	game.log("【测试】初始状态已注入");
}

/** 生成当前局面快照（用于断言与调试） */
export function snapshotState(): any {
	return {
		players: game.players.concat(game.dead || []).map((p: any) => ({
			seat: seatOf(p),
			name: displayName(p),
			charId: p.name,
			hp: p.hp,
			maxHp: p.maxHp,
			alive: p.isAlive(),
			turnedOver: p.isTurnedOver(),
			hand: p.getCards("h").map(formatCard),
			equip: p.getCards("e").map(formatCard),
			judge: p.getCards("j").map(formatCard),
			zhu: !!p.isZhu,
			handLimit: typeof p.getHandcardLimit === "function" ? p.getHandcardLimit() : undefined,
		})),
		deckTop: Array.from(ui.cardPile.childNodes)
			.slice(0, 5)
			.map((c: any) => formatCard(c)),
		over: !!(_status as any).over,
	};
}

export function findCardOnPlayer(player: any, token: string, position = "hej"): any {
	return findPlayerCard(player, token, position);
}

export { parseCardToken, formatCard, findPlayerCard };
