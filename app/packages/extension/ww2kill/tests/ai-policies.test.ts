/**
 * 批次 B：卖血/防御策略的纯判断测试（不启动游戏引擎）。
 * 运行：
 *   cd app && pnpm exec tsx --tsconfig packages/extension/ww2kill/tests/tsconfig.json packages/extension/ww2kill/tests/ai-policies.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
	bestXuedanSuit,
	judgeBaseResult,
	judgeSuitIndex,
	pickJudgeSuit,
	planXuedan,
	shouldTakeDamageForAlly,
	shouldUseBairen,
	shouldUseJiewei,
	shouldUseMianzui,
	shouldUseQingye,
	shouldUseQinshangongrong,
	shouldUseQitu,
} from "../src/ai/policies.js";
import { knownCardCount, scoreEnemyTarget } from "../src/ai/helpers.js";

const card = (name: string, over: any = {}) => ({
	name,
	suit: over.suit ?? "club",
	type: over.type ?? "basic",
	value: over.value ?? 5,
	...over,
});

/** 最小玩家桩：只实现策略函数读取的公开状态。 */
function makePlayer(over: any = {}): any {
	const cards = over.cards || [];
	return {
		name: over.name ?? "p",
		hp: over.hp ?? 4,
		maxHp: over.maxHp ?? 4,
		isZhu: !!over.isZhu,
		storage: { ww2Faction: over.faction ?? "axis" },
		faction: over.faction ?? "axis",
		cards,
		countCards(position?: any, filter?: any) {
			let cs = cards;
			if (position === "e") cs = cs.filter((c: any) => c.type === "equip");
			else if (position === "h") cs = cs.filter((c: any) => c.type !== "equip");
			if (typeof filter === "function") cs = cs.filter(filter);
			return cs.length;
		},
		getCards(position?: any, filter?: any) {
			let cs = cards;
			if (position === "e") cs = cs.filter((c: any) => c.type === "equip");
			else if (position === "h") cs = cs.filter((c: any) => c.type !== "equip");
			if (typeof filter === "function") cs = cs.filter(filter);
			return cs;
		},
		isAlive() {
			return this.hp > 0;
		},
		isTurnedOver() {
			return !!over.turnedOver;
		},
		inRange() {
			return over.inRange !== false;
		},
	};
}

// ─────────────────────────────── 通用目标评分 ───────────────────────────────

test("目标评分：只按公开已知牌判断【闪】，不读目标隐藏手牌", () => {
	const player = makePlayer({ hp: 4, cards: [card("sha")] });
	const hidden = makePlayer({ hp: 4, faction: "allies", cards: [card("shan"), card("shan"), card("shan")] });
	const visible = makePlayer({
		hp: 4,
		faction: "allies",
		cards: [card("shan", { visible: true }), card("shan", { visible: true }), card("shan", { visible: true })],
	});
	assert.equal(knownCardCount(hidden, "shan", player), 0);
	assert.equal(knownCardCount(visible, "shan", player), 3);
	// 隐藏闪不扣分；公开明置闪越多，越不优先用【杀】打该目标
	assert.ok(scoreEnemyTarget(player, hidden, { sha: true }) > scoreEnemyTarget(player, visible, { sha: true }));
	// 盟友仍不进入敌方目标
	assert.equal(scoreEnemyTarget(player, makePlayer({ hp: 4, faction: "axis" }), { sha: true }), -1000);
});

// ─────────────────────────────── 血胆 ───────────────────────────────

test("血胆：1 体力不卖血", () => {
	const hand = [card("sha", { suit: "club", value: 3 })];
	const player = makePlayer({ hp: 1, cards: hand });
	const enemy = makePlayer({ hp: 1, faction: "allies" });
	// 没有同花色对子、且自己 1 体力 → 放弃卖血
	assert.equal(planXuedan(player, enemy, hand), "decline");
});

test("血胆：有同花色废牌优先弃牌，并优先选价值最低的对子", () => {
	const lowPair = [card("sha", { suit: "club", value: 2 }), card("shan", { suit: "club", value: 3 })];
	const highPair = [card("sha", { suit: "heart", value: 9 }), card("shan", { suit: "heart", value: 8 })];
	const player = makePlayer({ hp: 4, cards: [...lowPair, ...highPair] });
	const enemy = makePlayer({ hp: 4, faction: "allies" });
	assert.equal(planXuedan(player, enemy, player.cards), "discard");
	assert.equal(bestXuedanSuit(player.cards, player), "club");
	// 1 体力时同样先弃牌，而不是失去体力
	const lowHp = makePlayer({ hp: 1, cards: [...lowPair] });
	assert.equal(planXuedan(lowHp, enemy, lowHp.cards), "discard");
});

test("血胆：没有同花色牌时，只在能击杀/关键目标时失去体力", () => {
	const hand = [card("sha", { suit: "club" }), card("shan", { suit: "heart" })];
	const player = makePlayer({ hp: 3, cards: hand });
	const healthyEnemy = makePlayer({ hp: 4, faction: "allies" });
	assert.equal(planXuedan(player, healthyEnemy, hand), "decline");
	const killable = makePlayer({ hp: 1, faction: "allies" });
	assert.equal(planXuedan(player, killable, hand), "hp");
	const ally = makePlayer({ hp: 1, faction: "axis" });
	assert.equal(planXuedan(player, ally, hand), "decline");
});

// ─────────────────────────────── 效忠 ───────────────────────────────

test("效忠：残血盟友不替伤，主公健康时谨慎发动", () => {
	const cards = [card("sha"), card("shan")];
	const lowHpAlly = makePlayer({ hp: 3, cards });
	const normalVictim = makePlayer({ hp: 3, faction: "axis" });
	const lowLord = makePlayer({ hp: 2, faction: "axis", isZhu: true });
	const healthyLord = makePlayer({ hp: 4, faction: "axis", isZhu: true });
	// 自己低血不为非主公替
	assert.equal(shouldTakeDamageForAlly(lowHpAlly, normalVictim, 1), false);
	// 主公健康时（4血受1伤仍3血），3血盟友不替伤
	assert.equal(shouldTakeDamageForAlly(lowHpAlly, healthyLord, 1), false);
	// 主公低血危急（2血受1伤剩1血）时，3血盟友才替伤
	assert.equal(shouldTakeDamageForAlly(lowHpAlly, lowLord, 1), true);
	// 残血盟友（2血）绝不替伤
	const fragile = makePlayer({ hp: 2, cards });
	assert.equal(shouldTakeDamageForAlly(fragile, lowLord, 1), false);
	// 可弃牌不足 2 张 → 不替
	const poor = makePlayer({ hp: 4, cards: [card("sha")] });
	assert.equal(shouldTakeDamageForAlly(poor, lowLord, 1), false);
});

// ─────────────────────────────── 弃土 / 清野 ───────────────────────────────

test("弃土/清野：弃土在有非高价值牌时积极抵消伤害，清野仅低血/致命才拆装备", () => {
	const equips = [
		card("qinggang", { type: "equip", subtype: "equip1", value: 6 }),
		card("armor", { type: "equip", subtype: "equip2", value: 6 }),
	];
	const hand = [card("sha", { value: 4 }), card("guohe", { type: "trick", value: 5 })];
	const highValueOnly = [card("tao", { value: 8 }), card("wuxie", { value: 7 })];
	const healthyWithLowCards = makePlayer({ hp: 4, cards: [...equips, ...hand] });
	// 弃土：健康血量但有 >=2 张非高价值牌 → 积极发动
	assert.equal(shouldUseQitu(healthyWithLowCards, 1), true);
	// 弃土：健康血量且仅剩高价值牌（救/抵消） → 不浪费
	const healthyHighOnly = makePlayer({ hp: 4, cards: highValueOnly });
	assert.equal(shouldUseQitu(healthyHighOnly, 1), false);
	// 清野：健康血量不无脑拆装备
	assert.equal(shouldUseQingye(healthyWithLowCards, 1), false);
	// 低血：值得用两张牌换 1 点伤害
	const low = makePlayer({ hp: 2, cards: [...equips, ...hand] });
	assert.equal(shouldUseQitu(low, 1), true);
	assert.equal(shouldUseQingye(low, 1), true);
	// 致命伤害：必用
	const lethal = makePlayer({ hp: 3, cards: [...equips, ...hand] });
	assert.equal(shouldUseQitu(lethal, 3), true);
	assert.equal(shouldUseQingye(lethal, 3), true);
	// 牌数/装备数不足 → 不满足发动条件
	const oneCard = makePlayer({ hp: 2, cards: [card("sha")] });
	assert.equal(shouldUseQitu(oneCard, 1), false);
	const noEquip = makePlayer({ hp: 2, cards: hand });
	assert.equal(shouldUseQingye(noEquip, 1), false);
});

// ─────────────────────────────── 解围 ───────────────────────────────

test("解围：只保护自己/范围内盟友，不为敌人浪费", () => {
	const player = makePlayer({ hp: 4, cards: [card("shan")] });
	const ally = makePlayer({ hp: 2, faction: "axis" });
	const healthyAlly = makePlayer({ hp: 4, faction: "axis", cards: [card("sha")] });
	const enemy = makePlayer({ hp: 2, faction: "allies" });
	assert.equal(shouldUseJiewei(player, player), true);
	assert.equal(shouldUseJiewei(player, ally), true);
	assert.equal(shouldUseJiewei(player, enemy), false);
	assert.equal(shouldUseJiewei(player, healthyAlly), false);
});

// ─────────────────────────────── 免罪 ───────────────────────────────

test("免罪：按期望花色选择，不固定第一项（♠）", () => {
	const judged = card("sha", { suit: "spade", number: 7 });
	const base = judgeBaseResult(judged);
	const redJudge = (result: any) => (result.color === "red" ? 1 : -1);
	const redSuit = pickJudgeSuit(redJudge, base);
	assert.ok(redSuit === "heart" || redSuit === "diamond");
	// 0 是原来的固定项「♠ 黑桃」
	assert.notEqual(judgeSuitIndex(redSuit), 0);
	// 期望方块时选方块，而不是按红桃/固定顺序
	assert.equal(pickJudgeSuit((result: any) => (result.suit === "diamond" ? 4 : 0), base), "diamond");

	const candidates = [card("sha", { suit: "spade", value: 3 })];
	const player = makePlayer({ hp: 4, cards: candidates });
	assert.equal(shouldUseMianzui(player, judged, redJudge, candidates), true);
	// 改判没有收益 → 不发动
	assert.equal(shouldUseMianzui(player, judged, () => 0, candidates), false);
});

// ─────────────────────────────── 白刃 ───────────────────────────────

test("白刃：只在本回合能击杀/关键输出时使用", () => {
	const weapon = card("qinggang", { type: "equip", subtype: "equip1" });
	const armed = makePlayer({ hp: 4, cards: [card("sha"), card("sha"), weapon] });
	const killable = makePlayer({ hp: 1, faction: "allies" });
	const healthy = makePlayer({ hp: 4, faction: "allies" });
	assert.equal(shouldUseBairen(armed, [killable]), true);
	assert.equal(shouldUseBairen(armed, [healthy]), false);
	// 没有【杀】就不值得弃武器/翻面
	const noSha = makePlayer({ hp: 4, cards: [weapon] });
	assert.equal(shouldUseBairen(noSha, [killable]), false);
	// 没有武器可以翻面，2 体力可以接受
	const noWeapon = makePlayer({ hp: 2, cards: [card("sha")] });
	assert.equal(shouldUseBairen(noWeapon, [killable]), true);
	// 1 体力不翻面
	const fragile = makePlayer({ hp: 1, cards: [card("sha")] });
	assert.equal(shouldUseBairen(fragile, [killable]), false);
});

// ─────────────────────────────── 亲善共荣 ───────────────────────────────

test("亲善共荣：1 体力谨慎，不给敌方核心送牌", () => {
	const cards = [card("sha", { value: 3 })];
	const enemy = makePlayer({ faction: "allies" });
	const enemyLord = makePlayer({ faction: "allies", isZhu: true });
	assert.equal(shouldUseQinshangongrong(makePlayer({ hp: 1, cards }), enemy), false);
	assert.equal(shouldUseQinshangongrong(makePlayer({ hp: 2, cards }), enemy), true);
	assert.equal(shouldUseQinshangongrong(makePlayer({ hp: 3, cards }), enemyLord), false);
});

// ---- 煽动：每个完整回合只能自煽动一次 ----
import { skillImpl } from "../src/skills/index.js";

test("煽动：每个完整回合只能自煽动一次", () => {
	const p = makePlayer({ hp: 4 });
	const shandong = skillImpl.ww2_shandong;
	assert.equal(shandong.filterTarget(card("sha"), p, p), true);
	p.storage.ww2ShandongSelfUsed = true;
	assert.equal(shandong.filterTarget(card("sha"), p, p), false);
	// 仍可指定其他角色。
	const other = makePlayer({ name: "other" });
	assert.equal(shandong.filterTarget(card("sha"), p, other), true);
});
