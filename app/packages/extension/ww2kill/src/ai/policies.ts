/**
 * 批次 B：卖血/防御类技能的纯判断。
 *
 * 约束：
 * - 纯函数、无副作用、可重复调用；
 * - 只使用当前公开局面与传入的上下文；
 * - 技能层只负责把局面传进来，再据此设置 chooseBool / chooseControl / ai.order。
 */
import { get } from "noname";
import { allyNeed, canConsiderSellHp, isAlly, isEnemy, shouldSellHp } from "./helpers.js";

/** 与【免罪】选项顺序一致（♠ ♥ ♣ ♦）。 */
export const SKILL_SUITS = ["spade", "heart", "club", "diamond"];
/** 花色平手时的优先顺序：优先红色，避免永远落到第一项（♠）。 */
const JUDGE_SUIT_TIE_ORDER = ["heart", "diamond", "spade", "club"];
const RED_SUITS = ["heart", "diamond"];

function cardsOf(player: any, position = "h"): any[] {
	try {
		if (typeof player?.getCards === "function") {
			const cards = player.getCards(position);
			if (Array.isArray(cards)) return cards;
		}
	} catch {
		// fall through
	}
	let cards = Array.isArray(player?.cards) ? player.cards.slice(0) : [];
	if (position === "e") cards = cards.filter((card: any) => get.type?.(card) === "equip" || card?.type === "equip");
	else if (position === "h") cards = cards.filter((card: any) => !(get.type?.(card) === "equip" || card?.type === "equip"));
	return cards;
}

function countCards(player: any, position = "h", filter?: (card: any) => boolean): number {
	try {
		if (typeof player?.countCards === "function") {
			return player.countCards(position, filter) ?? 0;
		}
	} catch {
		// fall through
	}
	const cards = cardsOf(player, position);
	return (filter ? cards.filter(filter) : cards).length;
}

function isWeapon(card: any): boolean {
	try {
		const subtype = (get as any).subtype?.(card);
		if (subtype) return subtype === "equip1";
	} catch {
		// fall through
	}
	return card?.subtype === "equip1";
}

/** 牌的保留价值：优先使用引擎 get.value，其次测试/离线场景的显式 value，最后按牌名兜底。 */
export function cardKeepValue(card: any, player?: any): number {
	if (!card) return 0;
	if (typeof card.ww2Value === "number") return card.ww2Value;
	if (typeof card.value === "number") return card.value;
	try {
		const value = (get as any).value?.(card, player);
		if (typeof value === "number" && Number.isFinite(value)) return value;
	} catch {
		// fall through
	}
	const name = card.name;
	if (name === "tao") return 8;
	if (name === "wuxie") return 7;
	if (name === "shan") return 5;
	if (name === "sha") return 5;
	if (card.type === "equip") return 5;
	return 4;
}

/** 弃牌评分：恒为正（决定要弃时一定能选满），价值越低分越高。 */
export function discardScore(card: any, player?: any): number {
	return 100 - cardKeepValue(card, player) * 10;
}

// ─────────────────────────────── 血胆 ───────────────────────────────

export type XuedanPlan = "decline" | "discard" | "hp";

/** 手牌中能凑出两张同花色的花色列表。 */
export function xuedanPairSuits(hand: any[]): string[] {
	const counts: Record<string, number> = {};
	for (const card of hand || []) {
		const suit = get.suit?.(card);
		if (!suit) continue;
		counts[suit] = (counts[suit] ?? 0) + 1;
	}
	return SKILL_SUITS.filter(suit => (counts[suit] ?? 0) >= 2);
}

/** 优先弃掉总价值最低的同花色对子。 */
export function bestXuedanSuit(hand: any[], player?: any): string | undefined {
	const pairs = xuedanPairSuits(hand);
	let best: string | undefined;
	let bestValue = Infinity;
	for (const suit of pairs) {
		const total = (hand || [])
			.filter(card => get.suit?.(card) === suit)
			.reduce((sum, card) => sum + cardKeepValue(card, player), 0);
		if (total < bestValue) {
			bestValue = total;
			best = suit;
		}
	}
	return best;
}

export function xuedanSuitIndex(suit: string | undefined): number {
	const index = SKILL_SUITS.indexOf(suit ?? "");
	return index < 0 ? 0 : index;
}

/**
 * 血胆费用决策：
 * - 有同花色牌 → 优先弃牌（1 体力也一样，避免卖死自己）；
 * - 没有同花色牌 → 只有在能击杀/打残关键目标时才失去体力；
 * - 1 体力或目标是盟友 → 放弃。
 */
export function planXuedan(player: any, target: any, hand: any[] = cardsOf(player, "h")): XuedanPlan {
	if (!player || !target || player === target) return "decline";
	if (isAlly(player, target)) return "decline";
	if (xuedanPairSuits(hand).length > 0) return "discard";
	if (!canConsiderSellHp(player)) return "decline";
	const targetHp = target.hp ?? 4;
	const kill = targetHp <= 1;
	const keyTarget = !!target.isZhu || targetHp <= 2;
	return shouldSellHp(player, { kill, value: keyTarget ? 2 : 0 }) ? "hp" : "decline";
}

// ─────────────────────────────── 弃土 / 清野 ───────────────────────────────

export function isFatalDamage(player: any, damage: number): boolean {
	return !!player && (player.hp ?? 0) - Math.max(0, damage ?? 0) <= 0;
}

/**
 * 减伤类防御技能的通用判断：只有致命伤害或低血时才值得用牌换伤害。
 * `fatalOnly` 用于极端保守的场景。
 */
export function shouldReduceDamage(player: any, damage: number, options: { lowHp?: number; fatalOnly?: boolean } = {}): boolean {
	if (!player || !(damage > 0)) return false;
	if (isFatalDamage(player, damage)) return true;
	if (options.fatalOnly) return false;
	const hp = player.hp ?? 0;
	if (hp <= (options.lowHp ?? 2)) return true;
	// 高伤害后仍会进入危险血量，也值得减
	return damage >= 2 && hp - damage <= 1;
}

/** 弃土：致命/低血时必用；健康血量时若手牌或装备中有至少 2 张非高价值牌（非【救】/【抵消】且价值 <= 5），也积极发动抵消伤害。 */
export function shouldUseQitu(player: any, damage: number): boolean {
	if (!player) return false;
	const allCards = getCards(player, "he");
	if (allCards.length < 2) return false;
	if (shouldReduceDamage(player, damage)) return true;
	const expendable = allCards.filter(
		c => c?.name !== "tao" && c?.name !== "wuxie" && cardKeepValue(c, player) <= 5
	);
	return expendable.length >= 2;
}

/** 清野：至少 2 张装备可弃，且伤害致命/低血时才用（不无脑拆关键装备）。 */
export function shouldUseQingye(player: any, damage: number): boolean {
	if (!player) return false;
	if (countCards(player, "e") < 2) return false;
	return shouldReduceDamage(player, damage);
}

// ─────────────────────────────── 效忠 ───────────────────────────────

/**
 * 德国盟友是否替主公承受伤害（谨慎策略）：
 * - 盟友残血（体力 <= 2 或承受伤害后体力 <= 1）绝不替伤；
 * - 至少有 2 张可弃牌；
 * - 若主公血线健康（受伤后仍 >= 2 血），除非盟友明显更健康（>= 4 血、牌 >= 3 且血量高于主公），否则不频繁卖血；
 * - 若主公濒危/低血（<= 2 血或致死伤害），状态尚可的盟友（>= 3 血且扛得住）才替伤。
 */
export function shouldTakeDamageForAlly(ally: any, victim: any, damage: number): boolean {
	if (!ally || !victim || ally === victim) return false;
	const num = Math.max(0, damage ?? 0);
	if (num <= 0) return false;
	if (!isAlly(ally, victim)) return false;
	const allyHp = ally.hp ?? 0;
	const victimHp = victim.hp ?? 0;
	// 己方残血或扛不住时不发动
	if (allyHp <= 2 || allyHp <= num + 1) return false;
	const allyCards = countCards(ally, "he");
	if (allyCards < 2) return false;
	if (victim.isZhu) {
		// 主公处于致死或低血危险（受伤后 <= 1 血）时，状态尚可的盟友才卖血保护
		if (victimHp <= num || victimHp - num <= 1) return true;
		// 主公血线健康时，仅当盟友明显更宽裕（>=4血、>=3张牌且高于主公血量）才替伤
		return allyHp >= 4 && allyHp > victimHp && allyCards >= 3;
	}
	if (allyHp <= 3 || !!ally.isZhu) return false;
	return victimHp - num <= 1 && allyCards >= 3;
}

// ─────────────────────────────── 解围 ───────────────────────────────

/**
 * 解围：保护自己/范围内盟友；目标为敌人或高血满牌盟友时不浪费。
 */
export function shouldUseJiewei(player: any, target: any, _damage = 1): boolean {
	if (!player || !target) return false;
	if (countCards(player, "h") <= 0) return false;
	if (target !== player && !isAlly(player, target)) return false;
	if (target === player) return true;
	if (target.isZhu) return true;
	if ((target.hp ?? 4) <= 2) return true;
	if (countCards(target, "h") === 0) return true;
	return allyNeed(player, target) >= 9;
}

// ─────────────────────────────── 免罪 ───────────────────────────────

/** 判定结果的公开基础信息；不读取牌堆/隐藏牌。 */
export function judgeBaseResult(judged: any): any {
	return {
		card: judged,
		name: judged?.name,
		number: typeof judged?.number === "number" ? judged.number : ((get as any).number?.(judged) ?? 0),
		suit: get.suit?.(judged),
		color: get.color?.(judged),
	};
}

/** 用引擎的判定函数估算某个花色对应的收益。 */
export function judgeValueForSuit(judge: any, base: any, suit: string): number {
	if (typeof judge !== "function") return 0;
	const result = { ...(base || {}), suit, color: RED_SUITS.includes(suit) ? "red" : "black" };
	try {
		const value = Number(judge(result));
		return Number.isFinite(value) ? value : 0;
	} catch {
		return 0;
	}
}

/** 选期望收益最高的花色；平手时按红桃/方块/黑桃/梅花顺序，避免固定第一项。 */
export function pickJudgeSuit(judge: any, base: any): string {
	let bestSuit = "heart";
	let bestValue = -Infinity;
	for (const suit of JUDGE_SUIT_TIE_ORDER) {
		const value = judgeValueForSuit(judge, base, suit);
		if (value > bestValue) {
			bestSuit = suit;
			bestValue = value;
		}
	}
	return bestSuit;
}

/** 免罪选项下标（与技能里的 ♠ ♥ ♣ ♦ 选项一致），测试可直接断言不会固定为 0。 */
export function judgeSuitIndex(suit: string | undefined): number {
	const index = SKILL_SUITS.indexOf(suit ?? "");
	return index < 0 ? 0 : index;
}

/**
 * 免罪是否发动：改判后收益必须真的变高；小提升时只弃低价值牌，关键提升才弃关键牌。
 */
export function shouldUseMianzui(player: any, judged: any, judge: any, candidates: any[] = []): boolean {
	if (!player || !judged) return false;
	if (!Array.isArray(candidates) || candidates.length === 0) return false;
	const currentSuit = get.suit?.(judged);
	if (!currentSuit) return false;
	const base = judgeBaseResult(judged);
	const currentValue = judgeValueForSuit(judge, base, currentSuit);
	const bestSuit = pickJudgeSuit(judge, base);
	const bestValue = judgeValueForSuit(judge, base, bestSuit);
	if (bestValue <= currentValue) return false;
	if (bestValue - currentValue >= 2) return true;
	const cheapest = Math.min(...candidates.map(card => cardKeepValue(card, player)));
	return cheapest <= 6;
}

// ─────────────────────────────── 白刃 ───────────────────────────────

/**
 * 白刃：只在本回合有【杀】且能击杀/压制关键敌人时，才弃武器或翻面。
 */
export function shouldUseBairen(player: any, candidates: any[] = []): boolean {
	if (!player) return false;
	const weapons = countCards(player, "e", isWeapon);
	const turnedOver = typeof player.isTurnedOver === "function" ? !!player.isTurnedOver() : false;
	// 没有武器就只能翻面，1 体力时不冒这个险
	if (weapons <= 0 && (turnedOver || (player.hp ?? 0) <= 1)) return false;
	const shas = countCards(player, "h", (card: any) => card?.name === "sha");
	if (shas <= 0) return false;
	const inRange = (target: any) => (typeof player.inRange === "function" ? !!player.inRange(target) : true);
	const enemies = (candidates || []).filter(
		(target: any) => target && target !== player && (target.hp ?? 0) > 0 && isEnemy(player, target) && inRange(target)
	);
	if (!enemies.length) return false;
	if (enemies.some((target: any) => (target.hp ?? 0) <= 1)) return true;
	return shas >= 2 && enemies.some((target: any) => !!target.isZhu || (target.hp ?? 4) <= 2);
}

// ─────────────────────────────── 亲善共荣 ───────────────────────────────

/**
 * 亲善共荣：受伤后给来源一张低价值牌换 2 张；1 体力不冒险，也不给敌方核心送牌。
 */
export function shouldUseQinshangongrong(player: any, source: any): boolean {
	if (!player || !source || source === player) return false;
	if ((player.hp ?? 0) <= 1) return false;
	if (countCards(player, "h") <= 0) return false;
	if (isEnemy(player, source) && source.isZhu) return false;
	return true;
}
