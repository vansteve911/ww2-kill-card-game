/**
 * 批次 D：特殊卡牌（破译/闪电战/AOE/会战/焦土）策略的纯判断测试（不启动游戏引擎）。
 * 运行：
 *   cd app && pnpm exec tsx --tsconfig packages/extension/ww2kill/tests/tsconfig.json packages/extension/ww2kill/tests/ai-card-policies.test.ts
 *
 * 评分符号与引擎一致：target_use 的负值表示对目标有害（适合打敌人），
 * 因此“只对敌人”的牌对盟友返回 -1000，对敌人的分值越负越优先。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
	aoeValue,
	guoheTargetScore,
	huogongSuitIndex,
	huogongTargetScore,
	jiemiCardScore,
	knownCardsOf,
	pickHuogongSuit,
	shandianTargetScore,
	shouldUseAoe,
	shouldUseGuohe,
	shouldUseHuogong,
	shouldUseJiemiTarget,
	shouldUseJuedou,
	shouldUseShandian,
	juedouTargetScore,
} from "../src/ai/card-policies.js";
import { enemyTargetUseScore } from "../src/ai/helpers.js";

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
	};
}

// ─────────────────────────────── 破译 ───────────────────────────────

test("破译：不对盟友、不对无手牌目标", () => {
	const player = makePlayer({ cards: [card("sha"), card("guohe")] });
	const ally = makePlayer({ hp: 3, faction: "axis", cards: [card("shan"), card("sha")] });
	const enemyNoHand = makePlayer({ hp: 3, faction: "allies", cards: [] });
	assert.equal(shouldUseHuogong(player, ally), false);
	assert.ok(huogongTargetScore(player, ally) <= -1000);
	assert.equal(shouldUseHuogong(player, enemyNoHand), false);
	// 无手牌：没有收益，评分 0（引擎不会选该目标）
	assert.equal(huogongTargetScore(player, enemyNoHand), 0);
	// 自己也不是合法目标（filterTarget 允许自己，但 AI 不应选）
	assert.equal(shouldUseHuogong(player, player), false);
});

test("破译：优先敌方主公/核心，手牌多分更高", () => {
	const player = makePlayer({ cards: [card("sha"), card("guohe")] });
	const core = makePlayer({ hp: 4, faction: "allies", isZhu: true, cards: [card("shan"), card("tao")] });
	const fodder = makePlayer({ hp: 4, faction: "allies", cards: [card("sha"), card("shan")] });
	const crowded = makePlayer({ hp: 3, faction: "allies", cards: [card("sha"), card("shan"), card("tao")] });
	assert.equal(shouldUseHuogong(player, core), true);
	assert.equal(shouldUseHuogong(player, fodder), true);
	assert.ok(huogongTargetScore(player, core) < huogongTargetScore(player, fodder));
	assert.ok(huogongTargetScore(player, crowded) < 0);
});

test("破译：目标只有 1 张手牌且自己没有后续收益时不乱用", () => {
	const noFollowUp = makePlayer({ cards: [card("shan"), card("tao")] });
	const oneHand = makePlayer({ hp: 4, faction: "allies", cards: [card("sha")] });
	assert.equal(shouldUseHuogong(noFollowUp, oneHand), false);
	assert.equal(huogongTargetScore(noFollowUp, oneHand), 0);
	// 空手牌的 AI 更没有后续
	const empty = makePlayer({ cards: [] });
	assert.equal(shouldUseHuogong(empty, oneHand), false);
});

test("破译：猜花色只使用公开已知牌，不读隐藏手牌", () => {
	const player = makePlayer({ cards: [card("shan", { suit: "heart" }), card("tao", { suit: "heart" })] });
	// 目标隐藏手牌全是黑桃；AI 没有已知牌时不应据此猜黑桃
	const target = makePlayer({ hp: 4, faction: "allies", cards: [card("sha", { suit: "spade" }), card("sha", { suit: "spade" })] });
	assert.deepEqual(knownCardsOf(target, player), []);
	assert.notEqual(pickHuogongSuit(player, target), "heart");
	// 有公开明置的 ♥ 时，猜 ♥（选项下标 1）
	const known = [card("shan", { suit: "heart", gaintag: ["visible_ww2_poyi"] })];
	assert.equal(pickHuogongSuit(player, target, known), "heart");
	assert.equal(huogongSuitIndex(player, target, known), 1);
	// 公开已知牌由 knownCardsOf 从明置标记读取
	const visibleTarget = makePlayer({
		hp: 4,
		faction: "allies",
		cards: [card("shan", { suit: "diamond", gaintag: ["visible_ww2_poyi"] })],
	});
	assert.deepEqual(knownCardsOf(visibleTarget, player).length, 1);
	assert.equal(pickHuogongSuit(player, visibleTarget), "diamond");
});

// ─────────────────────────────── 闪电战 ───────────────────────────────

test("闪电战：只对敌人，不对盟友使用", () => {
	const player = makePlayer({ hp: 4, cards: [card("sha"), card("guohe")] });
	const ally = makePlayer({ hp: 2, faction: "axis", cards: [card("sha")] });
	const enemy = makePlayer({ hp: 4, faction: "allies", cards: [card("shan")] });
	assert.equal(shouldUseShandian(player, ally), false);
	assert.equal(shandianTargetScore(player, ally), -1000);
	assert.equal(shouldUseShandian(player, enemy), true);
	assert.ok(shandianTargetScore(player, enemy) < 0);
});

test("闪电战：自己没牌/没有受限牌时不乱用，有足够受限牌才用", () => {
	const enemyFull = makePlayer({ hp: 4, faction: "allies", cards: [card("shan")] });
	const enemyHp1 = makePlayer({ hp: 1, faction: "allies", cards: [] });
	const enemyLord = makePlayer({ hp: 4, faction: "allies", isZhu: true, cards: [card("shan")] });

	const noCards = makePlayer({ hp: 4, cards: [] });
	assert.equal(shouldUseShandian(noCards, enemyHp1), false);
	assert.equal(shandianTargetScore(noCards, enemyHp1), 0);

	// 只有闪/救，没有焦土/谍报/杀：没有后续
	const noFollowUp = makePlayer({ hp: 3, cards: [card("shan"), card("tao")] });
	assert.equal(shouldUseShandian(noFollowUp, enemyFull), false);
	assert.equal(shandianTargetScore(noFollowUp, enemyFull), 0);

	// 1 张受限牌对满血非核心敌人：收益不足
	const oneRestricted = makePlayer({ hp: 3, cards: [card("guohe")] });
	assert.equal(shouldUseShandian(oneRestricted, enemyFull), false);

	// 2 张受限牌：足够
	const twoRestricted = makePlayer({ hp: 3, cards: [card("guohe"), card("wuxie")] });
	assert.equal(shouldUseShandian(twoRestricted, enemyFull), true);

	// 目标可击杀：1 张杀即可
	const shaOnly = makePlayer({ hp: 3, cards: [card("sha")] });
	assert.equal(shouldUseShandian(shaOnly, enemyHp1), true);
	// 敌方主公：额外回合价值高
	assert.equal(shouldUseShandian(shaOnly, enemyLord), true);
	// 自己濒死：额外回合摸牌/回复价值高
	assert.equal(shouldUseShandian(makePlayer({ hp: 2, cards: [card("sha")] }), enemyFull), true);
});

// ─────────────────────────────── AOE ───────────────────────────────

test("AOE：敌方损失大于盟友损失时才用", () => {
	const player = makePlayer({ cards: [card("nanman")] });
	const exposedEnemy = makePlayer({ hp: 2, faction: "allies", cards: [] });
	const stackedAlly = makePlayer({ hp: 4, faction: "axis", cards: [card("sha"), card("sha"), card("sha")] });
	assert.equal(shouldUseAoe(player, "nanman", [exposedEnemy, stackedAlly]), true);
	assert.ok(aoeValue(player, "nanman", [exposedEnemy, stackedAlly]) > 0);

	// 反过来：敌人手牌多、盟友空手低血 → 不该用
	const stackedEnemy = makePlayer({ hp: 4, faction: "allies", cards: [card("sha"), card("sha"), card("sha")] });
	const exposedAlly = makePlayer({ hp: 1, faction: "axis", cards: [] });
	assert.equal(shouldUseAoe(player, "nanman", [stackedEnemy, exposedAlly]), false);
	assert.ok(aoeValue(player, "nanman", [stackedEnemy, exposedAlly]) < 0);

	// 炮火覆盖同理
	assert.equal(shouldUseAoe(player, "wanjian", [exposedEnemy, stackedAlly]), true);
	// 只有盟友 → 不用
	assert.equal(shouldUseAoe(player, "nanman", [stackedAlly]), false);
});

test("AOE：持久战只在盟友回血收益更高时用", () => {
	const player = makePlayer({ cards: [card("taoyuan")] });
	const woundedAlly = makePlayer({ hp: 2, faction: "axis" });
	const healthyEnemy = makePlayer({ hp: 4, faction: "allies" });
	assert.equal(shouldUseAoe(player, "taoyuan", [woundedAlly, healthyEnemy]), true);

	const healthyAlly = makePlayer({ hp: 4, faction: "axis" });
	const woundedEnemy = makePlayer({ hp: 2, faction: "allies" });
	assert.equal(shouldUseAoe(player, "taoyuan", [healthyAlly, woundedEnemy]), false);
	// 军工动员（各拿一张）净收益近似 0，默认不用
	assert.equal(shouldUseAoe(player, "wugu", [woundedAlly, healthyEnemy]), false);
});

// ─────────────────────────────── 会战 / 焦土攻势 ───────────────────────────────

test("焦土攻势：只拆敌人，不拆盟友", () => {
	const player = makePlayer({ hp: 4, cards: [card("guohe")] });
	const enemy = makePlayer({ hp: 3, faction: "allies", cards: [card("shan")] });
	const ally = makePlayer({ hp: 3, faction: "axis", cards: [card("shan")] });
	assert.equal(shouldUseGuohe(player, enemy), true);
	assert.ok(guoheTargetScore(player, enemy) < 0);
	assert.equal(shouldUseGuohe(player, ally), false);
	assert.equal(guoheTargetScore(player, ally), -1000);
	// 敌人没有牌可拆 → 不用
	assert.equal(shouldUseGuohe(player, makePlayer({ hp: 3, faction: "allies", cards: [] })), false);
});

test("会战：自己没有杀或明显打不过时不用，只打敌人", () => {
	const player = makePlayer({ hp: 4, cards: [card("sha"), card("sha")] });
	const noShaEnemy = makePlayer({ hp: 4, faction: "allies", cards: [] });
	assert.equal(shouldUseJuedou(player, noShaEnemy), true);
	assert.ok(juedouTargetScore(player, noShaEnemy) < 0);

	// 目标有 3 张已知杀，自己只有 2 张：明显劣势，不发起
	const armedEnemy = makePlayer({ hp: 4, faction: "allies", cards: [card("sha"), card("sha"), card("sha")] });
	assert.equal(juedouTargetScore(player, armedEnemy, { knownShas: 3 }), 0);
	assert.equal(shouldUseJuedou(player, armedEnemy, { knownShas: 3 }), false);

	// 自己没有杀
	const noSha = makePlayer({ hp: 4, cards: [card("shan"), card("tao")] });
	assert.equal(shouldUseJuedou(noSha, noShaEnemy), false);
	assert.equal(juedouTargetScore(noSha, noShaEnemy), 0);

	// 盟友
	assert.equal(shouldUseJuedou(player, makePlayer({ hp: 4, faction: "axis", cards: [] })), false);
});

test("破译：已全明置目标不再重复破译", () => {
	const player = makePlayer({ cards: [card("sha"), card("guohe")] });
	const allShown = makePlayer({
		hp: 3,
		faction: "allies",
		cards: [
			card("shan", { gaintag: ["visible_ww2_poyi"] }),
			card("sha", { gaintag: ["visible_ww2_poyi"] }),
			card("tao", { gaintag: ["visible_ww2_poyi"] }),
		],
	});
	assert.equal(shouldUseHuogong(player, allShown), false);
	assert.equal(huogongTargetScore(player, allShown), 0);
});

test("丘吉尔·解密：目标未知手牌需 >= 3，且保护关键红牌与单回合频次", () => {
	const churchill = makePlayer({
		hp: 3,
		faction: "allies",
		cards: [
			card("tao", { suit: "heart", value: 8 }),
			card("shan", { suit: "diamond", value: 5 }),
			card("huogong", { suit: "heart", type: "trick", value: 3 }),
		],
	});
	const enemy2 = makePlayer({ hp: 4, faction: "axis", cards: [card("sha"), card("shan")] });
	const enemy3 = makePlayer({ hp: 4, faction: "axis", cards: [card("sha"), card("shan"), card("tao")] });
	assert.equal(shouldUseJiemiTarget(churchill, enemy2), false);
	assert.equal(shouldUseJiemiTarget(churchill, enemy3), true);

	// 保护【救/桃】和最后一张【闪】，仅低价值红牌可转化
	assert.equal(jiemiCardScore(churchill.cards[0], churchill, { enemies: [enemy3], usedCount: 0 }), 0);
	assert.equal(jiemiCardScore(churchill.cards[1], churchill, { enemies: [enemy3], usedCount: 0 }), 0);
	assert.ok(jiemiCardScore(churchill.cards[2], churchill, { enemies: [enemy3], usedCount: 0 }) > 0);
	// 手牌未溢出时本回合已发动 1 次则不再连烧
	assert.equal(jiemiCardScore(churchill.cards[2], churchill, { enemies: [enemy3], usedCount: 1 }), 0);
	// 1 血时不烧红牌
	const lowHp = makePlayer({ hp: 1, faction: "allies", cards: [card("huogong", { suit: "heart", type: "trick", value: 3 })] });
	assert.equal(jiemiCardScore(lowHp.cards[0], lowHp, { enemies: [enemy3], usedCount: 0 }), 0);
});

test("enemyTargetUseScore：对敌人返回负值（乘以负 attitude 为正收益），对盟友返回 -1000", () => {
	const player = makePlayer({ faction: "axis" });
	const enemy = makePlayer({ hp: 3, faction: "allies" });
	const ally = makePlayer({ hp: 3, faction: "axis" });
	assert.ok(enemyTargetUseScore(player, enemy, { sha: true }) < 0);
	assert.equal(enemyTargetUseScore(player, ally, { sha: true }), -1000);
	assert.equal(enemyTargetUseScore(player, player, { sha: true }), -1000);
});
