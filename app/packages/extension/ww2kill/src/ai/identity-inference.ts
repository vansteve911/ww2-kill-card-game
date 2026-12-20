/**
 * 身份局盲身份 AI 与基于公开行为的身份推断。
 *
 * 原则：
 * - AI 只能直接读取「自己」「主公」「已阵亡/已明置身份角色」的真实身份；
 * - 对其余存活且未明置角色，绝不读取 `to.identity`，而是结合：
 *   1. 行为倾向分 `storage.ww2IdentityBias`（∈ [-12, +12]，正=亲主/跳忠，负=反主/跳反，0=未知）；
 *   2. 场上公开名额排除法（按人数配比扣除主公、已阵亡明置与自己身份后的剩余名额）。
 */

export type IdentityRole = "zhu" | "zhong" | "fan" | "nei";

export interface IdentityCounts {
	zhu: number;
	zhong: number;
	fan: number;
	nei: number;
}

const OFFENSIVE_SINGLE_CARDS = new Set(["sha", "juedou", "shandian"]);
const DISRUPT_SINGLE_CARDS = new Set(["guohe", "shunshou", "huogong", "lebu", "bingliang"]);
const AOE_CARDS = new Set(["nanman", "wanjian", "taoyuan", "wugu"]);

function clamp(v: number, lo: number, hi: number): number {
	return Math.max(lo, Math.min(hi, v));
}

/** 身份局标准人数配比（与 mode/identity.ts 保持一致）。 */
export function identityQuota(totalPlayers: number): IdentityCounts {
	if (totalPlayers <= 5) return { zhu: 1, zhong: 1, fan: 2, nei: 1 };
	if (totalPlayers === 6) return { zhu: 1, zhong: 1, fan: 3, nei: 1 };
	if (totalPlayers === 7) return { zhu: 1, zhong: 2, fan: 3, nei: 1 };
	return { zhu: 1, zhong: 2, fan: 4, nei: 1 };
}

/** 读取角色当前公开倾向分（未初始化视为 0）。 */
export function getIdentityBias(player: any): number {
	const v = Number(player?.storage?.ww2IdentityBias);
	return Number.isFinite(v) ? clamp(v, -12, 12) : 0;
}

/** 计算目标的公开立场强度（+1=确定主公，+0.85=已明置忠，-0.85=已明置反，否则按倾向分缩放）。 */
export function publicStance(player: any): number {
	if (!player) return 0;
	if (player.isZhu || player.identity === "zhu") return 1;
	if (player.identityShown) {
		if (player.identity === "zhong") return 0.85;
		if (player.identity === "fan") return -0.85;
		return 0;
	}
	const bias = getIdentityBias(player);
	if (Math.abs(bias) < 2) return 0;
	return clamp(bias / 6, -0.75, 0.75);
}

/**
 * 根据一次公开的敌对/援助行为更新行动者的倾向分。
 * - `kind === "harm"`：攻击/控制/造成伤害；打主公大幅减分（跳反），打跳反加分（偏忠）；
 * - `kind === "help"`：救治/援助；救主公大幅加分（跳忠），救跳反减分（跳反）。
 */
export function recordIdentityBehavior(
	actor: any,
	target: any,
	kind: "harm" | "help",
	weight: number
): number {
	if (!actor || !target || actor === target) return getIdentityBias(actor);
	if (actor.isZhu || actor.identityShown) return getIdentityBias(actor);
	const stance = publicStance(target);
	if (stance === 0) return getIdentityBias(actor);
	const sign = kind === "help" ? 1 : -1;
	const cur = getIdentityBias(actor);
	const next = clamp(cur + sign * weight * stance, -12, 12);
	actor.storage = actor.storage || {};
	actor.storage.ww2IdentityBias = Math.round(next * 10) / 10;
	return actor.storage.ww2IdentityBias;
}

/** 判定一张牌对单一目标的公开行为类型与权重（群体牌返回 null，不误判身份）。 */
export function classifyCardBehavior(cardName: string | undefined): { kind: "harm" | "help"; weight: number } | null {
	if (!cardName || AOE_CARDS.has(cardName)) return null;
	if (cardName === "tao") return { kind: "help", weight: 6 };
	if (OFFENSIVE_SINGLE_CARDS.has(cardName)) return { kind: "harm", weight: 5 };
	if (DISRUPT_SINGLE_CARDS.has(cardName)) return { kind: "harm", weight: 3.5 };
	return null;
}

/**
 * 排除法推算：从 `viewer` 的公开视角（已知主公、所有已明置/阵亡角色、以及 viewer 自己）扣除已确定名额。
 * 若剩余未明置池中只剩下唯一一种可能身份，则返回该身份；否则返回 null（未知）。
 */
export function deduceTargetIdentity(
	viewer: any,
	target: any,
	alivePlayers: any[],
	deadPlayers: any[] = []
): IdentityRole | null {
	if (!target) return null;
	if (target.isZhu) return "zhu";
	if (target.identityShown && target.identity) return target.identity as IdentityRole;
	if (viewer && viewer === target && viewer.identity) return viewer.identity as IdentityRole;

	const all = [...alivePlayers, ...deadPlayers];
	const total = all.length;
	if (total < 2) return null;
	const remain = identityQuota(total);

	const counted = new Set<any>();
	const subtract = (p: any, role: string | undefined) => {
		if (!p || counted.has(p)) return;
		counted.add(p);
		if (role === "zhu") remain.zhu = Math.max(0, remain.zhu - 1);
		else if (role === "zhong") remain.zhong = Math.max(0, remain.zhong - 1);
		else if (role === "fan") remain.fan = Math.max(0, remain.fan - 1);
		else if (role === "nei") remain.nei = Math.max(0, remain.nei - 1);
	};

	for (const p of all) {
		if (p.isZhu) subtract(p, "zhu");
		else if (p.identityShown && p.identity) subtract(p, p.identity);
	}
	if (viewer && viewer.identity) subtract(viewer, viewer.identity);

	const possible: IdentityRole[] = [];
	if (remain.zhong > 0) possible.push("zhong");
	if (remain.fan > 0) possible.push("fan");
	if (remain.nei > 0) possible.push("nei");
	if (possible.length === 1) return possible[0];
	return null;
}

/** 根据 viewer 的公开视角，检查场上除 target 外是否已存在明确的敌对目标（已跳反或已知反贼）。 */
function hasKnownRebelForLoyal(viewer: any, alivePlayers: any[], deadPlayers: any[]): boolean {
	for (const p of alivePlayers) {
		if (!p || p === viewer || p.isZhu) continue;
		const deduced = deduceTargetIdentity(viewer, p, alivePlayers, deadPlayers);
		if (deduced === "fan") return true;
		if (getIdentityBias(p) <= -3) return true;
	}
	return false;
}

/** 计算内奸在当前公开局面下对目标的态度：反强帮主、忠强压忠、残局斩主。 */
function computeSpyAttitude(
	viewer: any,
	target: any,
	knownTargetRole: IdentityRole | null,
	alivePlayers: any[],
	deadPlayers: any[]
): number {
	const lord = alivePlayers.find(p => p?.isZhu);
	const lordHp = lord?.hp ?? 4;
	const otherAlive = alivePlayers.filter(p => p && p !== viewer && !p.isZhu);

	// 估算场上仍在活跃的反贼与忠臣力量（仅依据公开/推断信息）
	let suspectedRebels = 0;
	let suspectedLoyals = 0;
	for (const p of otherAlive) {
		const role = deduceTargetIdentity(viewer, p, alivePlayers, deadPlayers);
		if (role === "fan" || (!role && getIdentityBias(p) <= -3)) suspectedRebels++;
		else if (role === "zhong" || (!role && getIdentityBias(p) >= 3)) suspectedLoyals++;
	}

	// 单挑主公（或场上确定无反贼且无忠臣）：直接杀主公争胜
	if (knownTargetRole === "zhu") {
		if (otherAlive.length === 0) return -8;
		if (suspectedRebels === 0 && suspectedLoyals === 0 && otherAlive.length <= 1) return -5;
		// 主公危险或反贼势大时，适度保主防反贼速胜
		if (lordHp <= 2 || suspectedRebels >= suspectedLoyals + 1) return 3;
		return 0.5;
	}

	if (knownTargetRole === "fan") {
		return lordHp <= 2 || suspectedRebels >= suspectedLoyals + 1 ? -5 : -3;
	}
	if (knownTargetRole === "zhong") {
		return suspectedLoyals >= suspectedRebels && lordHp >= 3 ? -4 : -1.5;
	}
	if (knownTargetRole === "nei") {
		return -3;
	}

	// 未明置目标：按公开倾向分控场
	const bias = getIdentityBias(target);
	if (bias <= -3) return lordHp <= 2 || suspectedRebels >= suspectedLoyals + 1 ? -4.5 : -2.5;
	if (bias >= 3) return suspectedLoyals >= suspectedRebels && lordHp >= 3 ? -3.5 : -1;
	return -0.8;
}

/**
 * 盲身份核心态度函数（替代全知视角 `rawAttitude`）。
 */
export function computeBlindIdentityAttitude(
	from: any,
	to: any,
	alivePlayers: any[],
	deadPlayers: any[] = []
): number {
	if (!from || !to) return 0;
	if (from === to) return 10;

	const a = from.identity as IdentityRole | undefined;
	if (!a) return 0;

	const knownB = deduceTargetIdentity(from, to, alivePlayers, deadPlayers);

	// 1. 内奸走独立控场评估
	if (a === "nei") {
		return computeSpyAttitude(from, to, knownB, alivePlayers, deadPlayers);
	}

	// 2. 目标身份已公开或通过排除法唯一确定
	if (knownB) {
		if (a === "zhu" || a === "zhong") {
			if (knownB === "zhu" || knownB === "zhong") return 6;
			if (knownB === "fan") return -6;
			// 内奸：若反贼已清光则全力击杀内奸，否则优先级低于反贼
			const anyRebel = hasKnownRebelForLoyal(from, alivePlayers, deadPlayers);
			return anyRebel ? -2.5 : -6;
		}
		if (a === "fan") {
			if (knownB === "zhu") return -7;
			if (knownB === "zhong") return -6;
			if (knownB === "fan") return 5;
			if (knownB === "nei") return -2;
		}
	}

	// 3. 目标身份未知：完全按公开行为倾向分 `ww2IdentityBias` 决策
	const bias = getIdentityBias(to);
	if (a === "zhu" || a === "zhong") {
		if (bias <= -3) return -6;
		if (bias >= 3) return 5;
		// 若场上已有明确跳反目标，则不分散火力打未知角色；否则轻度试探
		if (hasKnownRebelForLoyal(from, alivePlayers, deadPlayers)) return 0;
		return -1.2;
	}
	if (a === "fan") {
		if (bias >= 3) return -5;
		if (bias <= -3) return 4.5;
		// 反贼开局优先集火主公，不盲打未跳明角色以免误伤队友
		return 0;
	}

	return 0;
}
