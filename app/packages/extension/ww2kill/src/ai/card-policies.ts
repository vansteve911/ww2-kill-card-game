/**
 * 批次 D：特殊卡牌的纯策略判断。
 *
 * 覆盖：
 * - 破译（内部 `huogong`）：只对敌人；优先敌方主公/核心/手牌多；无手牌或无后续收益时不无脑用；
 *   猜花色只使用公开信息（已明置/已知牌 + 自己的手牌），不读取目标隐藏手牌。
 * - 闪电战（内部 `shandian`）：只对敌人；自己要有足够的受限牌（焦土攻势/谍报行动/杀），
 *   或目标可击杀/额外回合价值高时才用；不为赌回合对盟友使用。
 * - AOE（游击战/炮火覆盖/持久战/军工动员）与会战（juedou）/焦土攻势（guohe）的阵营收益比较。
 *
 * 约束：
 * - 纯函数、无副作用、可重复调用；
 * - 只读取当前公开局面与传入的上下文；
 * - 评分符号与引擎 `get.effect_use` 一致：
 *   返回值表示「对目标而言的收益」。负值＝对目标有害（适合打敌人），正值＝对目标有益（适合帮盟友）。
 *   因此“只对敌人”的牌对敌人返回负分、对盟友返回一个很大的负数，保证不会被选中。
 */
import { get } from "noname";
import { enemyThreat, isAlly, isEnemy, knownCardsOf } from "./helpers.js";

// 兼容旧导入路径：公开已知牌工具统一放在 helpers.ts。
export { knownCardsOf } from "./helpers.js";

type AnyCard = any;
type AnyPlayer = any;

export const CARD_SUITS = ["spade", "heart", "club", "diamond"] as const;
export type CardSuit = (typeof CARD_SUITS)[number];

/** 取牌名：优先引擎 get.name（可处理 viewAs），离线测试桩回退到 card.name。 */
function cardName(card: AnyCard): string {
	try {
		const name = (get as any).name?.(card);
		if (typeof name === "string" && name) return name;
	} catch {
		// fall through
	}
	return card?.name ?? "";
}

function cardSuit(card: AnyCard): string | undefined {
	try {
		const suit = (get as any).suit?.(card);
		if (typeof suit === "string" && suit && suit !== "none") return suit;
	} catch {
		// fall through
	}
	return card?.suit;
}

function isEquip(card: AnyCard): boolean {
	if (!card) return false;
	return card.type === "equip" || card.subtype === "equip1" || card.subtype === "equip2" || card.subtype === "equip3" || card.subtype === "equip4";
}

function cardsOf(player: AnyPlayer, position = "h"): AnyCard[] {
	try {
		const cards = player?.getCards?.(position);
		if (Array.isArray(cards)) return cards;
	} catch {
		// fall through
	}
	let cards = Array.isArray(player?.cards) ? player.cards.slice(0) : [];
	if (position === "e") cards = cards.filter(isEquip);
	else if (position === "h") cards = cards.filter((card: AnyCard) => !isEquip(card));
	return cards;
}

export function countCards(player: AnyPlayer, position = "h", filter?: (card: AnyCard) => boolean): number {
	if (!player) return 0;
	try {
		if (typeof player.countCards === "function") {
			const count = player.countCards(position, filter);
			if (typeof count === "number") return count;
		}
	} catch {
		// fall through
	}
	const cards = cardsOf(player, position);
	return (filter ? cards.filter(filter) : cards).length;
}

export function isAlive(player: AnyPlayer): boolean {
	if (!player) return false;
	try {
		if (typeof player.isAlive === "function") return !!player.isAlive();
	} catch {
		// fall through
	}
	return (player.hp ?? 0) > 0;
}

// ─────────────────────────────── 破译（huogong） ───────────────────────────────

/** 破译之后还能利用公开信息继续行动的牌。 */
export const HUOGONG_FOLLOW_UP_NAMES = ["sha", "juedou", "guohe", "shunshou", "nanman", "wanjian", "jiedao"];

/** 自己手里可用于“破译后继续行动”的牌数；只读自己的手牌。 */
export function huogongFollowUp(player: AnyPlayer): number {
	return countCards(player, "h", (card: AnyCard) => HUOGONG_FOLLOW_UP_NAMES.includes(cardName(card)));
}

export type HuogongOptions = {
	/** 覆盖“后续收益”的估算，默认读取自己的手牌。 */
	followUp?: number;
	/** 测试/离线评估可直接传入公开已知牌。 */
	knownCards?: AnyCard[];
};

/**
 * 破译是否值得发动：
 * - 只对敌人，且目标必须有手牌；
 * - 敌方主公（核心）手牌 >= 2 时必用；
 * - 目标手牌 >= 3（信息量大）时可用；
 * - 否则需要自己有后续进攻牌：手牌 >= 2 且至少有 1 张，或至少有 2 张；
 * - 目标 1 张手牌、非核心、自己无后续时不用（不无脑烧牌）。
 */
export function shouldUseHuogong(player: AnyPlayer, target: AnyPlayer, options: HuogongOptions = {}): boolean {
	if (!player || !target || player === target) return false;
	if (!isAlive(player) || !isAlive(target)) return false;
	if (isAlly(player, target)) return false;
	if (!isEnemy(player, target)) return false;
	const hand = countCards(target, "h");
	if (hand <= 0) return false;
	const known = (options.knownCards ?? knownCardsOf(target, player)).length;
	const unknown = Math.max(0, hand - known);
	if (unknown <= 0) return false;
	const followUp = options.followUp ?? huogongFollowUp(player);
	if (unknown >= 3) return true;
	if (!!target.isZhu && unknown >= 2) return true;
	if (unknown >= 2 && followUp >= 1) return true;
	if (followUp >= 2) return true;
	return false;
}

/**
 * 破译的敌方目标评分（负数＝对目标有害，绝对值越大越优先）。
 * 优先敌方主公/高威胁/未知手牌多；不值得发动或已全明牌时返回 0（引擎不会选择）。
 */
export function huogongTargetScore(player: AnyPlayer, target: AnyPlayer, options: HuogongOptions = {}): number {
	if (!player || !target || player === target) return 0;
	if (isAlly(player, target)) return -1000;
	if (!shouldUseHuogong(player, target, options)) return 0;
	const hand = countCards(target, "h");
	const known = (options.knownCards ?? knownCardsOf(target, player)).length;
	const unknown = Math.max(0, hand - known);
	let score = -2;
	score -= Math.min(6, unknown);
	if (target.isZhu) score -= 5;
	score -= Math.min(3, enemyThreat(player, target) * 0.2);
	if (countCards(target, "e") > 0) score -= 0.5;
	return score;
}

// ─────────────────────────────── 丘吉尔·解密（红色手牌当破译） ───────────────────────────────

const JIEMI_PROTECTED_NAMES = ["tao", "wuzhong", "wuxie", "guohe", "shunshou", "juedou", "taoyuan", "nanman", "wanjian"];

/** 判断玩家当前手牌是否溢出（大于手牌上限，弃牌阶段本就需要弃牌）。 */
function isHandOverflow(player: AnyPlayer): boolean {
	const hand = countCards(player, "h");
	let limit = player?.hp ?? 3;
	try {
		if (typeof player?.getHandcardLimit === "function") {
			const n = Number(player.getHandcardLimit());
			if (Number.isFinite(n)) limit = n;
		}
	} catch {
		// fall through
	}
	return hand > limit;
}

/**
 * 丘吉尔「解密」目标门槛：
 * - 「解密」需要消耗实体红牌（牌差 -1），比实体破译更严格；
 * - 常规要求敌方未知手牌 >= 3；
 * - 手牌溢出（弃牌阶段本来就要弃牌）时，允许对未知手牌 >= 2 的敌方主公发动。
 */
export function shouldUseJiemiTarget(player: AnyPlayer, target: AnyPlayer, options: HuogongOptions = {}): boolean {
	if (!player || !target || player === target) return false;
	if (!isAlive(player) || !isAlive(target)) return false;
	if (!isEnemy(player, target)) return false;
	const hand = countCards(target, "h");
	if (hand <= 0) return false;
	const known = (options.knownCards ?? knownCardsOf(target, player)).length;
	const unknown = Math.max(0, hand - known);
	if (unknown >= 3) return true;
	if (unknown >= 2 && !!target.isZhu && isHandOverflow(player)) return true;
	return false;
}

/**
 * 丘吉尔「解密」选牌评分（<= 0 表示不把该红牌当破译烧掉）：
 * - 1 血时不烧红牌；
 * - 手牌未溢出时，每回合最多主动发动 1 次；
 * - 保护【救/桃】【无中生有】【无懈可击】、关键锦囊、防具/坐骑、最后 1~2 张【闪】和本回合可用【杀】；
 * - 优先拿溢出或低价值/卡手红牌换情报。
 */
export function jiemiCardScore(
	card: AnyCard,
	player: AnyPlayer,
	options: { enemies?: AnyPlayer[]; usedCount?: number } = {}
): number {
	if (!card || !player) return 0;
	if ((player.hp ?? 0) <= 1) return 0;
	const overflow = isHandOverflow(player);
	const usedCount =
		options.usedCount ??
		(() => {
			try {
				const hist = player.getHistory?.("useSkill", (e: any) => e?.skill === "ww2_jiemi");
				return Array.isArray(hist) ? hist.length : 0;
			} catch {
				return 0;
			}
		})();
	if (!overflow && usedCount >= 1) return 0;
	if (options.enemies) {
		if (!options.enemies.some(t => shouldUseJiemiTarget(player, t))) return 0;
	}

	const name = cardName(card);
	if (JIEMI_PROTECTED_NAMES.includes(name)) return 0;

	if (name === "shan") {
		const shanCount = countCards(player, "h", (c: AnyCard) => cardName(c) === "shan");
		const keepMin = (player.hp ?? 3) <= 2 ? 2 : 1;
		if (shanCount <= keepMin) return 0;
	}

	if (name === "sha") {
		// 本回合还能出杀时，不把红杀白白当破译烧掉（除非手牌溢出）。
		let usable = 1;
		try {
			if (typeof player.getCardUsable === "function") usable = Number(player.getCardUsable("sha"));
		} catch {}
		if (usable > 0 && !overflow) return 0;
	}

	if (isEquip(card)) {
		const subtype = card.subtype;
		// 防具/坐骑尽量自己装备，不拿来当破译。
		if (subtype === "equip2" || subtype === "equip3" || subtype === "equip4") return 0;
	}

	const val = typeof card.value === "number" ? card.value : Number((get as any).value?.(card, player) ?? 5);
	const threshold = overflow ? 7 : 5.5;
	if (val >= threshold) return 0;
	return Math.max(0.5, threshold - val);
}

/**
 * 猜花色评分：只使用公开已知牌与自己的手牌。
 * - 目标已明置/已知的同花色牌越多，越倾向猜该花色（手牌同花色聚集 + 可能是刚展示的牌）；
 * - 自己手里该花色越少，对方手里相对越可能有。
 */
export function huogongSuitScore(player: AnyPlayer, target: AnyPlayer, suit: string, knownCards: AnyCard[] = knownCardsOf(target, player)): number {
	if (!suit) return 0;
	let score = 0;
	for (const card of knownCards || []) {
		if (cardSuit(card) === suit) score += 3;
	}
	const own = countCards(player, "h", (card: AnyCard) => cardSuit(card) === suit);
	score += Math.max(0, 2 - own) * 0.4;
	return score;
}

/** 选择要猜的花色；完全不读取目标隐藏手牌。 */
export function pickHuogongSuit(player: AnyPlayer, target: AnyPlayer, knownCards: AnyCard[] = knownCardsOf(target, player)): CardSuit {
	let best: CardSuit = CARD_SUITS[0];
	let bestScore = -Infinity;
	for (const suit of CARD_SUITS) {
		const score = huogongSuitScore(player, target, suit, knownCards);
		if (score > bestScore) {
			best = suit;
			bestScore = score;
		}
	}
	return best;
}

/** 破译 chooseControl 的颜色选项下标，与 content 里的 colors = ["red", "black"] 对齐（0=红色，1=黑色）。 */
export function huogongColorIndex(player: AnyPlayer, target: AnyPlayer, knownCards: AnyCard[] = knownCardsOf(target, player)): number {
	const redScore = huogongSuitScore(player, target, "heart", knownCards) + huogongSuitScore(player, target, "diamond", knownCards);
	const blackScore = huogongSuitScore(player, target, "spade", knownCards) + huogongSuitScore(player, target, "club", knownCards);
	return redScore >= blackScore ? 0 : 1;
}

/** 破译 chooseControl 的选项下标，与 content 里的 suits = [♠, ♥, ♣, ♦] 对齐。 */
export function huogongSuitIndex(player: AnyPlayer, target: AnyPlayer, knownCards?: AnyCard[]): number {
	const suit = pickHuogongSuit(player, target, knownCards);
	const index = CARD_SUITS.indexOf(suit);
	return index < 0 ? 0 : index;
}

/** 破译所需（潜在）花色的公开信息：目标的已知牌。供技能层/日志复用。 */
export function huogongKnownSuits(target: AnyPlayer, viewer?: AnyPlayer): string[] {
	return knownCardsOf(target, viewer)
		.map(cardSuit)
		.filter((suit): suit is string => !!suit);
}

// ─────────────────────────────── 闪电战（shandian） ───────────────────────────────

/** 闪电战额外回合里真正能形成压力的受限牌。 */
export const SHANDIAN_FOLLOW_UP_NAMES = ["sha", "guohe", "wuxie"];

/** 手里的受限牌数量（焦土攻势/谍报行动/杀）；只读自己的手牌。 */
export function shandianFollowUpCount(player: AnyPlayer, cards?: AnyCard[]): number {
	const list = cards ?? cardsOf(player, "h");
	return list.filter((card: AnyCard) => SHANDIAN_FOLLOW_UP_NAMES.includes(cardName(card))).length;
}

export type ShandianOptions = {
	/** 覆盖受限牌数量，默认读取自己的手牌。 */
	followUp?: number;
};

/**
 * 闪电战是否值得发动：
 * - 只对敌人，且自己不能空手（没牌就没有后续）；
 * - 至少有 1 张受限牌（杀/焦土攻势/谍报行动）；
 * - 目标可击杀（1 体力）、敌方主公，或自己有 2 张以上受限牌；
 * - 自己濒死（<=2 体力）时，额外回合的摸牌/回复价值高，也允许背水一搏；
 * - 不为赌回合对盟友使用。
 */
export function shouldUseShandian(player: AnyPlayer, target: AnyPlayer, options: ShandianOptions = {}): boolean {
	if (!player || !target || player === target) return false;
	if (!isAlive(player) || !isAlive(target)) return false;
	if (isAlly(player, target)) return false;
	if (!isEnemy(player, target)) return false;
	if (countCards(player, "h") <= 0) return false;
	const followUp = options.followUp ?? shandianFollowUpCount(player);
	if (followUp <= 0) return false;
	const targetHp = target.hp ?? 4;
	if (targetHp <= 1) return true;
	if (target.isZhu) return true;
	if (followUp >= 2) return true;
	return (player.hp ?? 4) <= 2;
}

/**
 * 闪电战的敌方目标评分（负数＝对目标有害）。
 * 受限牌越多、目标越接近击杀/越是核心，分数越低（越优先）；不值得时返回 0。
 */
export function shandianTargetScore(player: AnyPlayer, target: AnyPlayer, options: ShandianOptions = {}): number {
	if (!player || !target || player === target) return 0;
	if (isAlly(player, target)) return -1000;
	if (!shouldUseShandian(player, target, options)) return 0;
	const followUp = options.followUp ?? shandianFollowUpCount(player);
	let score = -2;
	score -= Math.min(4, followUp) * 1.5;
	if ((target.hp ?? 4) <= 1) score -= 5;
	if (target.isZhu) score -= 3;
	if (countCards(target, "h") === 0) score -= 1;
	score -= Math.min(3, enemyThreat(player, target) * 0.2);
	return score;
}

// ─────────────────────────────── AOE ───────────────────────────────

export const AOE_CARD_NAMES = ["nanman", "wanjian", "taoyuan", "wugu"] as const;
export type AoeCardName = (typeof AOE_CARD_NAMES)[number];

type AoeInfo = {
	/** true＝需要目标响应，否则受伤。 */
	harmful: boolean;
	/** 响应所需的牌名。 */
	response?: "sha" | "shan";
	/** true＝全体回复。 */
	heal?: boolean;
};

const AOE_INFO: Record<string, AoeInfo> = {
	nanman: { harmful: true, response: "sha" },
	wanjian: { harmful: true, response: "shan" },
	taoyuan: { harmful: false, heal: true },
	wugu: { harmful: false },
};

export function isAoeCard(cardName: string): cardName is AoeCardName {
	return AOE_CARD_NAMES.includes(cardName as AoeCardName);
}

/**
 * 目标能打出响应牌的公开概率估计：
 * - 已知牌里有响应牌 → 视为大概率能响应；
 * - 否则只按手牌数估计（手牌越多越可能有），不读取隐藏手牌花色/牌名。
 */
export function responseCardProbability(viewer: AnyPlayer, target: AnyPlayer, need: "sha" | "shan"): number {
	if (!target) return 0;
	const known = knownCardsOf(target, viewer).filter((card: AnyCard) => cardName(card) === need);
	if (known.length > 0) return 0.9;
	const hand = countCards(target, "h");
	if (hand <= 0) return 0;
	return Math.min(0.8, 1 - Math.pow(0.72, hand));
}

/** 单名角色在 AOE 中的价值权重：主公/低血/空手牌更高。 */
function aoeTargetWeight(target: AnyPlayer): number {
	let weight = 1;
	if (target.isZhu) weight += 1.5;
	const hp = target.hp ?? 4;
	if (hp <= 2) weight += 0.75;
	else if (hp <= 3) weight += 0.25;
	if (countCards(target, "h") === 0) weight += 0.5;
	return weight;
}

/**
 * AOE 对单个目标的价值（正＝对发动者有利，负＝不利）：
 * - 伤害类：按“未响应概率 × 目标权重”，敌人为正、盟友为负；
 * - 回复类（持久战）：按治疗量，盟友为正、敌人为负。
 */
export function aoeTargetValue(player: AnyPlayer, target: AnyPlayer, cardName: string): number {
	if (!player || !target || player === target) return 0;
	if (!isAlive(target)) return 0;
	const info = AOE_INFO[cardName];
	if (!info) return 0;
	if (info.harmful && info.response) {
		const hitOdds = 1 - responseCardProbability(player, target, info.response);
		if (hitOdds <= 0) return 0;
		const value = hitOdds * aoeTargetWeight(target);
		if (isAlly(player, target)) return -value;
		if (isEnemy(player, target)) return value;
		return 0;
	}
	if (info.heal) {
		const hp = target.hp ?? 0;
		const maxHp = target.maxHp ?? hp;
		const heal = Math.max(0, Math.min(1, maxHp - hp));
		if (heal <= 0) return 0;
		const value = heal * (target.isZhu ? 2 : 1);
		if (isAlly(player, target)) return value;
		if (isEnemy(player, target)) return -value;
		return 0;
	}
	return 0;
}

/** 把 AOE 收益拆成“我方收益 gain / 我方损失 loss”，便于测试和说明。 */
export function aoeValueBreakdown(player: AnyPlayer, cardName: string, players: AnyPlayer[]): { gain: number; loss: number } {
	let gain = 0;
	let loss = 0;
	for (const target of players || []) {
		if (!target || target === player) continue;
		const value = aoeTargetValue(player, target, cardName);
		if (value > 0) gain += value;
		else loss -= value;
	}
	return { gain, loss };
}

/** AOE 净收益（正＝值得用）。 */
export function aoeValue(player: AnyPlayer, cardName: string, players: AnyPlayer[]): number {
	const { gain, loss } = aoeValueBreakdown(player, cardName, players);
	return gain - loss;
}

export type AoeOptions = {
	/** 额外阈值（默认伤害类 1，回复类 0.5），要求收益必须明显高于盟友损失。 */
	threshold?: number;
};

/**
 * AOE 是否值得使用：敌方损失必须大于盟友损失（再加一点牌的代价）。
 * - 没有敌人、或不是已知 AOE 牌时返回 false；
 * - 军工动员（wugu）对所有人补牌，净收益近似为 0，默认不用。
 */
export function shouldUseAoe(player: AnyPlayer, cardName: string, players: AnyPlayer[], options: AoeOptions = {}): boolean {
	if (!player || !Array.isArray(players)) return false;
	const info = AOE_INFO[cardName];
	if (!info) return false;
	const hasEnemy = players.some((target: AnyPlayer) => target && target !== player && isAlive(target) && isEnemy(player, target));
	if (!hasEnemy) return false;
	const { gain, loss } = aoeValueBreakdown(player, cardName, players);
	if (info.harmful) return gain > 0 && gain > loss + (options.threshold ?? 1);
	if (info.heal) return gain > loss + (options.threshold ?? 0.5);
	return false;
}

// ─────────────────────────────── 会战 / 焦土攻势 ───────────────────────────────

/**
 * 焦土攻势（guohe）的敌方目标评分：拆敌人关键牌。
 * 敌人有牌时返回负分；盟友返回大负数（默认不拆盟友）。
 */
export function guoheTargetScore(player: AnyPlayer, target: AnyPlayer): number {
	if (!player || !target || player === target) return 0;
	if (isAlly(player, target)) return -1000;
	if (!isEnemy(player, target)) return 0;
	const cards = countCards(target, "he");
	if (cards <= 0) return 0;
	let score = -2;
	score -= Math.min(3, cards) * 0.5;
	if (countCards(target, "e") > 0) score -= 1;
	if (target.isZhu) score -= 2;
	if ((target.hp ?? 4) <= 2) score -= 1;
	return score;
}

export function shouldUseGuohe(player: AnyPlayer, target: AnyPlayer): boolean {
	if (!player || !target || player === target) return false;
	if (!isAlive(player) || !isAlive(target)) return false;
	if (isAlly(player, target) || !isEnemy(player, target)) return false;
	return countCards(target, "he") > 0;
}

export type JuedouOptions = {
	/** 自己手里的【杀】数量，默认读取自己的手牌。 */
	ownShas?: number;
	/** 目标公开已知的【杀】数量，默认读取已知牌。 */
	knownShas?: number;
};

/**
 * 会战（juedou）的敌方目标评分：
 * - 只对敌人；
 * - 自己没有【杀】时不用（会战需要自己出杀）；
 * - 按自己的杀数与目标“已知杀 + 未知手牌 25%”的期望比较，明显劣势时不用；
 * - 敌人越接近击杀/越是核心，分数越低（越值得）。
 */
export function juedouTargetScore(player: AnyPlayer, target: AnyPlayer, options: JuedouOptions = {}): number {
	if (!player || !target || player === target) return 0;
	if (isAlly(player, target)) return -1000;
	if (!isEnemy(player, target)) return 0;
	const ownShas = options.ownShas ?? countCards(player, "h", (card: AnyCard) => cardName(card) === "sha");
	if (ownShas <= 0) return 0;
	const known = options.knownShas ?? knownCardsOf(target, player).filter((card: AnyCard) => cardName(card) === "sha").length;
	const hand = countCards(target, "h");
	const knownTotal = knownCardsOf(target, player).length;
	const unknown = Math.max(0, hand - knownTotal);
	const expectedTargetShas = known + unknown * 0.25;
	if (expectedTargetShas > ownShas + 0.5) return 0;
	let score = -2;
	score -= Math.max(0, ownShas - expectedTargetShas) * 1.2;
	if ((target.hp ?? 4) <= 1) score -= 2;
	if (target.isZhu) score -= 1.5;
	return score;
}

export function shouldUseJuedou(player: AnyPlayer, target: AnyPlayer, options: JuedouOptions = {}): boolean {
	if (!player || !target || player === target) return false;
	if (!isAlive(player) || !isAlive(target)) return false;
	if (isAlly(player, target) || !isEnemy(player, target)) return false;
	const ownShas = options.ownShas ?? countCards(player, "h", (card: AnyCard) => cardName(card) === "sha");
	if (ownShas <= 0) return false;
	return juedouTargetScore(player, target, options) < 0;
}
