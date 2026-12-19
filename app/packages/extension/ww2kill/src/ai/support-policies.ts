/**
 * 批次 C：辅助/响应类技能的纯判断。
 *
 * 约束：
 * - 纯函数、无副作用、可重复调用；
 * - 辅助与响应只对盟友（用 `isAlly`，而不是硬编码阵营）；
 * - 优先主公、濒死/1 体力、无防御/无手牌盟友；
 * - 盟友安全时不浪费；不把最后一张关键防御牌（闪/救/无懈）交出去。
 *
 * 技能层只负责把局面传进来，再据此设置
 * `chooseBool` / `chooseCard` / `chooseToRespond` / `ai.result.target_use`。
 */
import { allyNeed, isAlly, knownCardsOf, scoreAllyTarget } from "./helpers.js";
import { cardKeepValue } from "./policies.js";

type AnyPlayer = any;
type AnyCard = any;

const DEFENSE_NAMES = ["shan", "tao", "wuxie"];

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
	else if (position === "h") cards = cards.filter(card => !isEquip(card));
	return cards;
}

export function countCards(player: AnyPlayer, position = "h", filter?: (card: AnyCard) => boolean): number {
	if (!player) return 0;
	try {
		if (typeof player.countCards === "function") {
			const n = player.countCards(position, filter);
			if (typeof n === "number") return n;
		}
	} catch {
		// fall through
	}
	const cards = cardsOf(player, position);
	return (filter ? cards.filter(filter) : cards).length;
}

function alreadyDead(player: AnyPlayer): boolean {
	try {
		if (typeof player?.isAlive === "function") return !player.isAlive();
	} catch {
		// fall through
	}
	return (player?.hp ?? 0) <= 0;
}

function turnedOver(player: AnyPlayer): boolean {
	try {
		if (typeof player?.isTurnedOver === "function") return !!player.isTurnedOver();
	} catch {
		// fall through
	}
	return !!player?.turnedOver;
}

function handOf(player: AnyPlayer): AnyCard[] {
	return cardsOf(player, "h");
}

function shanOf(player: AnyPlayer): AnyCard[] {
	return handOf(player).filter(card => card?.name === "shan");
}

/**
 * 目标被“当前 AI”公开知道的【闪】。
 * 绝不读取目标隐藏手牌：明置/展示/技能已知的牌才算数。
 */
function knownShanOf(target: AnyPlayer, viewer: AnyPlayer): AnyCard[] {
	return knownCardsOf(target, viewer).filter(card => card?.name === "shan");
}

function taoCount(player: AnyPlayer): number {
	return countCards(player, "h", card => card?.name === "tao");
}

function hasArmor(player: AnyPlayer): boolean {
	const equips = cardsOf(player, "e");
	return equips.some(card => {
		const subtype = card?.subtype;
		return subtype === "equip2" || subtype === "equip3" || subtype === "equip4";
	});
}

function recentDamageCount(player: AnyPlayer): number {
	try {
		const history = player?.getHistory?.("damage");
		return Array.isArray(history) ? history.length : 0;
	} catch {
		return 0;
	}
}

/**
 * 是否是“最后一张关键防御”（闪/救/无懈）。
 * 这类牌只有在救主公/濒死盟友时才值得交出去。
 */
export function isLastDefenseCard(card: AnyCard, player: AnyPlayer): boolean {
	if (!card || !player) return false;
	if (!DEFENSE_NAMES.includes(card.name)) return false;
	return countCards(player, "h", c => c?.name === card.name) <= 1;
}

/** 手牌里是否还有可以安全送出的牌（不是最后一张关键防御）。 */
export function hasExpendableCard(player: AnyPlayer): boolean {
	return handOf(player).some(card => !isLastDefenseCard(card, player));
}

/**
 * 送牌/换牌评分：价值越低越愿意给；最后一张关键防御默认重罚。
 * 返回分数越高越可能被选中（用于 chooseCard / chooseToDiscard 的 ai）。
 */
export function giveAwayScore(
	card: AnyCard,
	player: AnyPlayer,
	options: { protectDefense?: boolean; allowLastDefense?: boolean } = {}
): number {
	if (!card) return -1;
	let score = 100 - cardKeepValue(card, player) * 10;
	const protect = options.protectDefense !== false;
	if (protect && !options.allowLastDefense && isLastDefenseCard(card, player)) score -= 1000;
	return score;
}

function sortedByGiveAway(cards: AnyCard[], player: AnyPlayer, options: { protectDefense?: boolean; allowLastDefense?: boolean } = {}): AnyCard[] {
	return cards.slice(0).sort((a, b) => giveAwayScore(b, player, options) - giveAwayScore(a, player, options));
}

/** 选择要送出的最低价值手牌；没有可用牌时返回 undefined。 */
export function pickGiveAwayCard(player: AnyPlayer, cards: AnyCard[] = handOf(player), options: { protectDefense?: boolean } = {}): AnyCard | undefined {
	const sorted = sortedByGiveAway(cards, player, options);
	const first = sorted[0];
	if (!first) return undefined;
	if (options.protectDefense !== false && isLastDefenseCard(first, player)) return undefined;
	return first;
}

// ─────────────────────────────── 母舰 ───────────────────────────────

/**
 * 母舰的“给闪”响应：只给真正需要闪的盟友。
 * - 目标已有【闪】时不再送（把防御留给自己）；
 * - 优先主公、1~2 体力、空手牌盟友；
 * - 自己只剩一张闪且体力危险时，除非救主公，否则不送。
 */
export function shouldGiveMujianShan(giver: AnyPlayer, target: AnyPlayer): boolean {
	if (!giver || !target || giver === target) return false;
	if (alreadyDead(giver) || alreadyDead(target)) return false;
	if (!isAlly(giver, target)) return false;
	const mine = shanOf(giver);
	if (mine.length === 0) return false;
	// 目标已公开明置【闪】、能自己响应时，不浪费母舰的闪；隐藏手牌不作为依据。
	if (knownShanOf(target, giver).length > 0) return false;
	const targetHp = target.hp ?? 4;
	const targetHand = countCards(target, "h");
	const inNeed = targetHp <= 2 || !!target.isZhu || targetHand === 0;
	if (!inNeed) return false;
	if (mine.length === 1) {
		const savingLord = !!target.isZhu && targetHp <= 1;
		if (giver.hp <= 2 && !savingLord) return false;
		if (giver.hp <= 1 && !savingLord) return false;
	}
	return true;
}

/** 母舰响应给闪时，优先交出价值最低的【闪】，保留关键闪。 */
export function pickMujianShan(giver: AnyPlayer): AnyCard | undefined {
	return sortedByGiveAway(shanOf(giver), giver)[0];
}

/**
 * 母舰出牌阶段给【杀】：是辅助，不是攻击。
 * 盟友安全（高体力、手牌充足）时不浪费；自己只剩一张牌且体力低时保留。
 */
export function shouldGiveMujianSha(giver: AnyPlayer, target: AnyPlayer): boolean {
	if (!giver || !target || giver === target) return false;
	if (alreadyDead(giver) || alreadyDead(target)) return false;
	if (!isAlly(giver, target)) return false;
	const sha = handOf(giver).filter(card => card?.name === "sha");
	if (sha.length === 0) return false;
	const targetHp = target.hp ?? 4;
	const targetHand = countCards(target, "h");
	const inNeed = targetHp <= 2 || !!target.isZhu || targetHand <= 1;
	if (!inNeed) return false;
	if (countCards(giver, "h") === 1 && giver.hp <= 2) {
		const savingLord = !!target.isZhu && targetHp <= 1;
		if (!savingLord) return false;
	}
	return true;
}

/** 母舰给【杀】的友方目标评分；敌人为 0，安全盟友低分。 */
export function mujianShaScore(giver: AnyPlayer, target: AnyPlayer): number {
	if (!target || target === giver) return -1000;
	if (!isAlly(giver, target)) return 0;
	if (!shouldGiveMujianSha(giver, target)) return -100;
	let score = scoreAllyTarget(giver, target, { rescue: true, giveCards: true });
	if ((target.hp ?? 4) <= 1) score += 6;
	if (target.isZhu) score += 3;
	return score;
}

/** 母舰出牌阶段给【杀】时，优先交出价值最低的【杀】。 */
export function pickMujianSha(giver: AnyPlayer): AnyCard | undefined {
	return sortedByGiveAway(handOf(giver).filter(card => card?.name === "sha"), giver)[0];
}

// ─────────────────────────────── 友邦 ───────────────────────────────

export type YoubangNeed = "sha" | "shan";

/**
 * 友邦发动判断（主公自己）：
 * - 只为保命/保主公，不为普通锦囊消耗手牌；
 * - 自己已经有对应的【杀】/【闪】时直接出，不发动；
 * - 只剩最后一张关键防御时不发动（弃牌费用会把自己拆空）。
 */
export function shouldUseYoubang(lord: AnyPlayer, need: YoubangNeed, options: { hasAlly?: boolean } = {}): boolean {
	if (!lord || alreadyDead(lord)) return false;
	if (options.hasAlly === false) return false;
	if (countCards(lord, "h") === 0) return false;
	if (countCards(lord, "h", card => card?.name === need) > 0) return false;
	if (!hasExpendableCard(lord)) return false;
	const hp = lord.hp ?? 0;
	if (need === "shan") return hp <= 2;
	return hp <= 1 || (!!lord.isZhu && hp <= 2);
}

/** 友邦弃牌费用：优先弃低价值牌，绝不优先弃最后一张闪/救/无懈。 */
export function youbangDiscardScore(card: AnyCard, lord: AnyPlayer): number {
	return giveAwayScore(card, lord);
}

/**
 * 盟友是否替友邦出【杀】/【闪】：
 * - 只帮盟友；
 * - 有两张以上对应牌时可以帮；
 * - 最后一张【闪】只在主公濒死且自己体力安全时才交；
 * - 不为血线健康的主公消耗最后防御。
 */
export type YoubangRespondOptions = { active?: boolean };

export function shouldAllyRespondYoubang(ally: AnyPlayer, lord: AnyPlayer, need: YoubangNeed, options: YoubangRespondOptions = {}): boolean {
	if (!ally || !lord || ally === lord) return false;
	if (alreadyDead(ally) || alreadyDead(lord)) return false;
	if (!isAlly(ally, lord)) return false;
	const count = countCards(ally, "h", card => card?.name === need);
	if (count <= 0) return false;
	const lordHp = lord.hp ?? 0;
	const allyHp = ally.hp ?? 0;
	// 主动出牌阶段的【杀】是进攻行为；盟友有【杀】且自己不是 1 体力就应帮忙。
	if (options.active && need === "sha") return allyHp > 1;
	if (count >= 2) return lordHp <= 2;
	// 只剩一张：只救濒死主公，而且自己不能也是 1 体力。
	if (need === "shan") return lordHp <= 1 && allyHp > 1;
	return lordHp <= 1 && allyHp > 1;
}

/** 友邦响应选牌：愿意帮时优先打出价值最低的对应牌。 */
export function youbangRespondScore(card: AnyCard, ally: AnyPlayer, lord: AnyPlayer, need: YoubangNeed, options: YoubangRespondOptions = {}): number {
	if (!shouldAllyRespondYoubang(ally, lord, need, options)) return -1;
	return 100 - cardKeepValue(card, ally) * 10;
}

// ─────────────────────────────── 勤皇 ───────────────────────────────

/**
 * 勤皇：日本盟友是否给主公【救】并翻面。
 * - 只给盟友主公；
 * - 主公真的危险（<=2 体力）才给，满血/健康不浪费；
 * - 自己体力 > 1、手牌有余（至少 2 张）才翻面；
 * - 只有一张【救】且会因此空手时不发动。
 */
export function shouldQinhuangGive(giver: AnyPlayer, lord: AnyPlayer): boolean {
	if (!giver || !lord || giver === lord) return false;
	if (alreadyDead(giver) || alreadyDead(lord)) return false;
	if (!isAlly(giver, lord)) return false;
	if (turnedOver(giver)) return false;
	if (taoCount(giver) === 0) return false;
	if ((giver.hp ?? 0) <= 1) return false;
	if ((lord.hp ?? 0) > 2) return false;
	const hand = countCards(giver, "h");
	if (hand < 2) return false;
	return true;
}

// ─────────────────────────────── 救火 ───────────────────────────────

/**
 * 救火：给 1 体力盟友【闪】。
 * 目标已有 2 张以上【闪】时视为暂时安全，不浪费；
 * 自己只剩最后一张闪且体力危险时，只为濒死主公保留例外。
 */
export function shouldUseJiuhuo(giver: AnyPlayer, target: AnyPlayer): boolean {
	if (!giver || !target || giver === target) return false;
	if (alreadyDead(giver) || alreadyDead(target)) return false;
	if (!isAlly(giver, target)) return false;
	if ((target.hp ?? 0) !== 1) return false;
	const mine = shanOf(giver);
	if (mine.length === 0) return false;
	// 只按公开已知牌判断目标是否已有足够【闪】；隐藏手牌不读。
	if (knownShanOf(target, giver).length >= 2) return false;
	if (mine.length === 1) {
		const savingLord = !!target.isZhu && (target.hp ?? 4) === 1;
		if ((giver.hp ?? 0) <= 1 && !savingLord) return false;
		if ((giver.hp ?? 0) <= 2 && !savingLord) return false;
	}
	return true;
}

/** 救火目标评分：只给 1 体力盟友；无防具/被集火/主公优先。 */
export function jiuhuoTargetScore(giver: AnyPlayer, target: AnyPlayer): number {
	if (!target || target === giver) return -1000;
	if (!isAlly(giver, target)) return 0;
	if ((target.hp ?? 0) !== 1) return -1000;
	if (!shouldUseJiuhuo(giver, target)) return -100;
	let score = scoreAllyTarget(giver, target, { rescue: true });
	if (!hasArmor(target)) score += 3;
	const pressure = recentDamageCount(target);
	if (pressure >= 2) score += 4;
	else if (pressure === 1) score += 1;
	if (target.isZhu) score += 2;
	return score;
}

/** 救火送几张：默认 1 张；空手牌的 1 体力盟友可以给 2 张，但要保留自己的防御。 */
export function jiuhuoShanCount(giver: AnyPlayer, target: AnyPlayer): number {
	if (!shouldUseJiuhuo(giver, target)) return 0;
	const mine = shanOf(giver);
	let count = 1;
	if (countCards(target, "h") === 0 && mine.length >= 2) count = 2;
	const reserve = (giver.hp ?? 4) <= 2 ? 1 : 0;
	count = Math.min(count, mine.length - reserve);
	return Math.max(0, count);
}

/** 救火选牌：按“最低价值优先”的顺序，只让计划送出的张数为正分。 */
export function jiuhuoGiveScore(card: AnyCard, giver: AnyPlayer, target: AnyPlayer): number {
	const count = jiuhuoShanCount(giver, target);
	if (count <= 0) return -1;
	const sorted = sortedByGiveAway(shanOf(giver), giver);
	const index = sorted.indexOf(card);
	if (index < 0 || index >= count) return -1;
	return 100 - index * 10;
}

// ─────────────────────────────── 调遣 ───────────────────────────────

/** 调遣：只和盟友交换，且自己手里要有可以安全送出的牌。 */
export function shouldUseDiaoqian(player: AnyPlayer, target: AnyPlayer): boolean {
	if (!player || !target || player === target) return false;
	if (alreadyDead(player) || alreadyDead(target)) return false;
	if (!isAlly(player, target)) return false;
	if (countCards(player, "h") === 0 || countCards(target, "h") === 0) return false;
	if (!hasExpendableCard(player)) return false;
	return true;
}

/** 调遣目标评分：敌人为 0；优先缺牌的盟友/主公。 */
export function diaoqianTargetScore(player: AnyPlayer, target: AnyPlayer): number {
	if (!target || target === player) return -1000;
	if (!isAlly(player, target)) return 0;
	if (!shouldUseDiaoqian(player, target)) return -100;
	return scoreAllyTarget(player, target, { giveCards: true });
}

/**
 * 调遣交换牌评分：优先换低价值牌，最后一张闪/救/无懈重罚（不换走关键防御）。
 * 交换的双方都用这个函数，避免从任何一方换走最后防御。
 */
export function diaoqianGiveScore(card: AnyCard, player: AnyPlayer): number {
	return giveAwayScore(card, player);
}

// ─────────────────────────────── 协调 ───────────────────────────────

/** 协调：给盟友发牌；盟友牌已充足且健康时不浪费。 */
export function shouldUseXietiao(giver: AnyPlayer, target: AnyPlayer): boolean {
	if (!giver || !target || giver === target) return false;
	if (alreadyDead(giver) || alreadyDead(target)) return false;
	if (!isAlly(giver, target)) return false;
	if (countCards(giver, "h") < 2) return false;
	if (!hasExpendableCard(giver)) return false;
	const needs = countCards(target, "h") <= 2 || (target.hp ?? 4) <= 2 || !!target.isZhu;
	return needs;
}

/** 协调目标评分：敌人为 0；优先主公/缺牌/低血盟友。 */
export function xietiaoTargetScore(giver: AnyPlayer, target: AnyPlayer): number {
	if (!target || target === giver) return -1000;
	if (!isAlly(giver, target)) return 0;
	if (!shouldUseXietiao(giver, target)) return -100;
	return scoreAllyTarget(giver, target, { giveCards: true, rescue: true });
}

/** 协调送几张：缺牌盟友 1~2 张；低价值牌足够时给 3 张触发摸牌。 */
export function xietiaoGiveCount(giver: AnyPlayer, target: AnyPlayer): number {
	if (!shouldUseXietiao(giver, target)) return 0;
	const hand = countCards(giver, "h");
	const targetHand = countCards(target, "h");
	let count = targetHand <= 1 ? 2 : 1;
	if (targetHand === 0 && hand >= 3) count = 2;
	// 3 张才能摸 1 张：只有手里低价值牌足够、且给完还剩牌时才做。
	const cheap = sortedByGiveAway(handOf(giver), giver).filter(card => !isLastDefenseCard(card, giver)).length;
	if (cheap >= 3 && hand >= 4 && targetHand <= 2) count = 3;
	const reserve = (giver.hp ?? 4) <= 2 ? 1 : 0;
	count = Math.min(count, Math.max(0, hand - reserve));
	return Math.max(0, count);
}

/** 协调选牌：只送低价值牌；最后一张闪/救/无懈默认不送，但可以拿来救濒死主公。 */
export function xietiaoGiveScore(card: AnyCard, giver: AnyPlayer, target: AnyPlayer): number {
	if (!shouldUseXietiao(giver, target)) return -1;
	const saveLord = !!target.isZhu && (target.hp ?? 4) <= 1 && (card?.name === "tao" || card?.name === "shan");
	// 主公濒死时，最后一张【救】优先给出去。
	if (saveLord && card?.name === "tao") return 1000;
	let score = giveAwayScore(card, giver, { allowLastDefense: saveLord });
	const count = xietiaoGiveCount(giver, target);
	if (count <= 0) return -1;
	const sorted = sortedByGiveAway(handOf(giver), giver, { allowLastDefense: saveLord });
	const index = sorted.indexOf(card);
	if (index < 0 || index >= count) return -1;
	return score;
}

// ─────────────────────────────── 宣言 ───────────────────────────────

export const XUANYAN_NAMES = ["sha", "shan", "tao", "jiu"] as const;
export type XuanyanBasic = (typeof XUANYAN_NAMES)[number];

/**
 * 宣言展示哪张牌：优先低价值、非最后防御的牌。
 * 展示牌会公开给所有人，所以不能把关键防御亮出去。
 */
export function xuanyanShowScore(card: AnyCard, player: AnyPlayer): number {
	return giveAwayScore(card, player);
}

export function pickXuanyanShowCard(player: AnyPlayer): AnyCard | undefined {
	return pickGiveAwayCard(player);
}

/** 宣言指定哪种基本牌：按自己当前缺什么来要，避免永远固定【杀】。 */
export function xuanyanDeclaredType(player: AnyPlayer): XuanyanBasic {
	if (!player) return "sha";
	const hp = player.hp ?? 4;
	const hand = handOf(player);
	const count = (name: string) => hand.filter(card => card?.name === name).length;
	if (hp <= 2 && count("tao") === 0) return "tao";
	if (count("shan") === 0) return "shan";
	if (count("sha") === 0) return "sha";
	if (hp <= 2) return "shan";
	return "tao";
}

/** 宣言选项下标；与技能里的 labels = [杀, 闪, 救, 装甲集群] 对齐。 */
export function xuanyanTypeIndex(player: AnyPlayer): number {
	const index = XUANYAN_NAMES.indexOf(xuanyanDeclaredType(player));
	return index < 0 ? 0 : index;
}

/** 宣言是否值得发动：有可展示的低价值牌，且至少一个盟友可能有牌可换。 */
export function shouldUseXuanyan(player: AnyPlayer, allies: AnyPlayer[] = []): boolean {
	if (!player || alreadyDead(player)) return false;
	if (countCards(player, "h") === 0) return false;
	if (!hasExpendableCard(player)) return false;
	return (allies || []).some(ally => ally && ally !== player && !alreadyDead(ally) && isAlly(player, ally) && countCards(ally, "h") > 0);
}

/**
 * 盟友是否愿意用宣言换牌：
 * - 只帮盟友；
 * - 不给最后一张【救】；
 * - 最后一张【闪】只在主公濒死且自己体力安全时才给（不为普通交换浪费最后防御）。
 */
export function shouldAllySwapXuanyan(ally: AnyPlayer, initiator: AnyPlayer, basic: XuanyanBasic | string): boolean {
	if (!ally || !initiator || ally === initiator) return false;
	if (alreadyDead(ally) || alreadyDead(initiator)) return false;
	if (!isAlly(ally, initiator)) return false;
	const count = countCards(ally, "h", card => card?.name === basic);
	if (count <= 0) return false;
	if (count >= 2) return true;
	const initiatorHp = initiator.hp ?? 0;
	if (basic === "tao") {
		return !!initiator.isZhu && initiatorHp <= 1 && (ally.hp ?? 0) > 1;
	}
	if (basic === "shan") {
		return (initiator.hp ?? 0) <= 1 && (ally.hp ?? 0) > 2;
	}
	return true;
}

/** 宣言交换选牌：愿意换时优先交出价值最低的对应基本牌。 */
export function xuanyanGiveScore(card: AnyCard, ally: AnyPlayer, initiator: AnyPlayer, basic: XuanyanBasic | string): number {
	if (!shouldAllySwapXuanyan(ally, initiator, basic)) return -1;
	return 100 - cardKeepValue(card, ally) * 10;
}

// ─────────────────────────────── 兼容/辅助 ───────────────────────────────

/** 目标是否处在危险血线（供技能层做 ai.order 的快速判断）。 */
export function isAllyInDanger(target: AnyPlayer): boolean {
	if (!target) return false;
	return (target.hp ?? 4) <= 2 || countCards(target, "h") === 0;
}

/** 供测试/技能层复用：盟友且需要救援。 */
export function isAllyNeedingHelp(player: AnyPlayer, target: AnyPlayer): boolean {
	if (!target || target === player) return false;
	if (!isAlly(player, target)) return false;
	return isAllyInDanger(target) || allyNeed(player, target) >= 9;
}
