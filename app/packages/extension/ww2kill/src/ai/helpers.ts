/**
 * 规则 AI 通用评分工具。
 *
 * 约束：
 * - 只读取公开信息/当前局面；
 * - 评分函数无副作用，可重复调用；
 * - 先按 get.attitude 判断敌我，再使用阵营兜底。
 */
import { get } from "noname";

export function factionOf(player: any): string | undefined {
	return player?.storage?.ww2Faction ?? player?.faction;
}

export function attitude(viewer: any, target: any): number {
	if (!viewer || !target) return 0;
	const a = (get as any).attitude?.(viewer, target);
	if (typeof a === "number" && a !== 0) return a;
	const f1 = factionOf(viewer);
	const f2 = factionOf(target);
	if (!f1 || !f2) return 0;
	if (f1 === f2) return target.isZhu ? 7 : 6;
	return -6;
}

export function isSelf(viewer: any, target: any): boolean {
	return !!viewer && viewer === target;
}

export function isAlly(viewer: any, target: any): boolean {
	if (!viewer || !target) return false;
	if (viewer === target) return true;
	return attitude(viewer, target) > 0;
}

export function isEnemy(viewer: any, target: any): boolean {
	if (!viewer || !target || viewer === target) return false;
	return attitude(viewer, target) < 0;
}

/**
 * 一张牌是否是公开信息（明置/已展示/技能已知）。
 * 只在无法调用引擎 `getKnownCards` 的测试桩里回退使用。
 */
function isPublicCard(card: any): boolean {
	if (!card) return false;
	if (card.visible === true || card.known === true || card.public === true || card.isKnown === true) return true;
	const tags = card.gaintag;
	if (Array.isArray(tags)) {
		for (const tag of tags) {
			if (typeof tag !== "string") continue;
			if (tag === "visible" || tag.startsWith("visible_") || tag.startsWith("eternal_visible_")) return true;
		}
	}
	try {
		return !!(get as any).is?.shownCard?.(card);
	} catch {
		return false;
	}
}

/**
 * 目标被 viewer 所知的公开手牌。
 * 优先用引擎 `getKnownCards(viewer)`（明置/展示/技能已知），绝不读取未知手牌；
 * 离线测试桩没有该方法时，只回退到带公开标记的牌。
 */
export function knownCardsOf(target: any, viewer?: any): any[] {
	try {
		if (typeof target?.getKnownCards === "function") {
			const cards = target.getKnownCards(viewer);
			if (Array.isArray(cards)) return cards;
		}
	} catch {
		// fall through
	}
	const cards = Array.isArray(target?.cards) ? target.cards : [];
	return cards.filter(isPublicCard);
}

/** 目标被 viewer 所知的指定牌名数量；用于替代“读取目标隐藏手牌”的旧判断。 */
export function knownCardCount(target: any, name: string, viewer?: any): number {
	return knownCardsOf(target, viewer).filter(card => card?.name === name).length;
}

function cardCount(player: any, position = "h"): number {
	try {
		return player?.countCards?.(position) ?? 0;
	} catch {
		return 0;
	}
}

function equipCount(player: any): number {
	try {
		return player?.countCards?.("e") ?? 0;
	} catch {
		return 0;
	}
}

export function enemyThreat(viewer: any, target: any): number {
	if (!target) return 0;
	let score = 0;
	score += Math.max(0, target.hp ?? 0) * 1.2;
	score += Math.min(5, cardCount(target, "h")) * 0.8;
	score += Math.min(4, equipCount(target)) * 0.6;
	if (target.isZhu) score += 4;
	return score;
}

export function allyNeed(viewer: any, target: any): number {
	if (!target) return 0;
	let score = 0;
	score += Math.max(0, 5 - (target.hp ?? 0)) * 3;
	if (cardCount(target, "h") === 0) score += 4;
	if (target.isZhu) score += 4;
	return score;
}

export type EnemyTargetOptions = {
	/** 目标是否是【杀】的目标：优先低闪/无防具。 */
	sha?: boolean;
	/** 目标是否是控制/拆牌目标：优先关键装备/手牌。 */
	control?: boolean;
	/** 额外加分，用于技能特化。 */
	bonus?: (player: any, target: any) => number;
};

/** 伤害/控制技能的敌方目标评分；盟友返回大负数。 */
export function scoreEnemyTarget(player: any, target: any, options: EnemyTargetOptions = {}): number {
	if (!target || isSelf(player, target)) return -1000;
	if (isAlly(player, target)) return -1000;
	let score = 10;
	score += Math.max(0, 4 - (target.hp ?? 4)) * 4;
	score += enemyThreat(player, target) * 0.5;
	if (cardCount(target, "h") === 0) score += 4;
	if (equipCount(target) === 0) score += 1;
	if (target.isZhu) score += 4;
	if (options.sha) {
		// 只用公开已知的【闪】扣分，不读取目标隐藏手牌。
		const knownShan = knownCardCount(target, "shan", player);
		score -= Math.min(3, knownShan) * 2;
	}
	if (options.control && equipCount(target) > 0) score += 2;
	if (options.bonus) score += options.bonus(player, target) || 0;
	return score;
}

/**
 * 进攻/控制类技能在引擎 `ai.result.target_use` 中的评分：
 * 无名杀会乘以 `attitude(player, target)`，因此对敌人必须返回负数（越负越优先），
 * 对盟友/自己返回大负数，避免误伤队友或出现“对敌人算成负收益而不发动”。
 */
export function enemyTargetUseScore(player: any, target: any, options: EnemyTargetOptions = {}): number {
	if (!target || isSelf(player, target) || isAlly(player, target)) return -1000;
	return -Math.max(1, scoreEnemyTarget(player, target, options));
}

export type AllyTargetOptions = {
	/** 给牌/共享类：优先手牌少。 */
	giveCards?: boolean;
	/** 救援类：优先低体力/无防御。 */
	rescue?: boolean;
	bonus?: (player: any, target: any) => number;
};

/** 辅助/给牌技能的友方目标评分；敌人返回大负数。 */
export function scoreAllyTarget(player: any, target: any, options: AllyTargetOptions = {}): number {
	if (!target || isSelf(player, target)) return -1000;
	// 辅助目标：敌方收益为 0。target_use 会被乘以 attitude(player,target)，
	// 若返回负数，对敌人反而会变成大正分（AI 会主动资敌）。
	if (isEnemy(player, target)) return 0;
	let score = 5;
	score += allyNeed(player, target);
	if (options.giveCards) {
		score += Math.max(0, 4 - cardCount(target, "h")) * 2;
	}
	if (options.rescue) {
		if ((target.hp ?? 4) <= 1) score += 10;
		if (cardCount(target, "h") === 0) score += 4;
	}
	if (target.isZhu) score += 3;
	if (options.bonus) score += options.bonus(player, target) || 0;
	return score;
}

/**
 * 卖血判断的通用底线。
 * 具体技能可再叠加“能击杀/能保主公”等条件。
 */
export function canConsiderSellHp(player: any): boolean {
	return !!player && (player.hp ?? 0) > 1;
}

export function shouldSellHp(player: any, context: { kill?: boolean; saveLord?: boolean; value?: number } = {}): boolean {
	if (!canConsiderSellHp(player)) return false;
	if (context.kill || context.saveLord) return true;
	return (context.value ?? 0) >= 2;
}
