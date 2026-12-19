/**
 * 批次 C：辅助/响应策略的纯判断测试（不启动游戏引擎）。
 * 运行：
 *   cd app && pnpm exec tsx --tsconfig packages/extension/ww2kill/tests/tsconfig.json packages/extension/ww2kill/tests/ai-support-policies.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
	diaoqianGiveScore,
	diaoqianTargetScore,
	jiuhuoGiveScore,
	jiuhuoShanCount,
	jiuhuoTargetScore,
	mujianShaScore,
	pickMujianShan,
	shouldAllyRespondYoubang,
	shouldAllySwapXuanyan,
	shouldGiveMujianShan,
	shouldGiveMujianSha,
	shouldQinhuangGive,
	shouldUseDiaoqian,
	shouldUseJiuhuo,
	shouldUseXietiao,
	shouldUseXuanyan,
	shouldUseYoubang,
	xietiaoGiveCount,
	xietiaoGiveScore,
	xietiaoTargetScore,
	youbangRespondScore,
	xuanyanDeclaredType,
	xuanyanGiveScore,
	xuanyanShowScore,
} from "../src/ai/support-policies.js";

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
		group: over.group ?? "germany",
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
		getHistory() {
			return over.damageHistory || [];
		},
		inRange() {
			return over.inRange !== false;
		},
		distanceTo() {
			return over.distance ?? 1;
		},
	};
}

const equips = [
	card("armor", { type: "equip", subtype: "equip2", value: 6 }),
	card("weapon", { type: "equip", subtype: "equip1", value: 6 }),
];

// ─────────────────────────────── 只对盟友 ───────────────────────────────

test("辅助/响应只对盟友：敌人一律低分或拒绝", () => {
	const giver = makePlayer({ hp: 4, cards: [card("shan"), card("shan"), card("sha")] });
	const enemy = makePlayer({ hp: 1, faction: "allies", cards: [] });
	// target_use 会乘以 attitude；辅助牌对敌人返回 0，不能返回负数（负数会变成大正分）。
	assert.equal(mujianShaScore(giver, enemy), 0);
	assert.equal(jiuhuoTargetScore(giver, enemy), 0);
	assert.equal(diaoqianTargetScore(giver, enemy), 0);
	assert.equal(xietiaoTargetScore(giver, enemy), 0);
	const enemyLord = makePlayer({ hp: 1, faction: "allies", isZhu: true, cards: [card("tao")] });
	assert.equal(shouldQinhuangGive(giver, enemyLord), false);
	assert.equal(shouldGiveMujianShan(giver, enemy), false);
	assert.equal(shouldUseJiuhuo(giver, enemy), false);
	assert.equal(shouldUseDiaoqian(giver, enemy), false);
	assert.equal(shouldUseXietiao(giver, enemy), false);
	assert.equal(shouldAllyRespondYoubang(giver, enemy, "shan"), false);
	assert.equal(shouldAllySwapXuanyan(giver, enemy, "shan"), false);
});

// ─────────────────────────────── 优先濒死/1 体力 ───────────────────────────────

test("优先濒死/1 体力盟友：目标评分高于安全盟友", () => {
	const giver = makePlayer({ hp: 4, cards: [card("shan"), card("shan"), card("sha"), card("tao")] });
	const low = makePlayer({ hp: 1, faction: "axis", cards: [], damageHistory: [{}, {}, {}] });
	const safeButLow = makePlayer({ hp: 1, faction: "axis", cards: [card("shan"), ...equips] });
	assert.ok(jiuhuoTargetScore(giver, low) > jiuhuoTargetScore(giver, safeButLow));

	const lowAlly = makePlayer({ hp: 1, faction: "axis", cards: [] });
	const safeAlly = makePlayer({ hp: 4, faction: "axis", cards: [card("sha"), card("sha"), card("sha")] });
	assert.ok(mujianShaScore(giver, lowAlly) > mujianShaScore(giver, safeAlly));
	assert.ok(mujianShaScore(giver, lowAlly) > 0);
	assert.ok(mujianShaScore(giver, safeAlly) < 0);

	const lordLow = makePlayer({ hp: 1, faction: "axis", isZhu: true, cards: [card("tao"), card("sha")] });
	assert.equal(shouldQinhuangGive(giver, lordLow), true);
});

// ─────────────────────────────── 盟友安全时不浪费 ───────────────────────────────

test("盟友安全时不浪费：不送牌给满血多牌盟友", () => {
	const giver = makePlayer({ hp: 4, cards: [card("sha"), card("shan")] });
	const safeAlly = makePlayer({ hp: 4, faction: "axis", cards: [card("sha"), card("sha"), card("sha")] });
	assert.equal(shouldGiveMujianSha(giver, safeAlly), false);
	assert.equal(shouldUseXietiao(giver, safeAlly), false);
	// 满血主公也不该消耗盟友的防御
	assert.equal(shouldAllyRespondYoubang(makePlayer({ hp: 4, cards: [card("shan"), card("shan")] }), makePlayer({ hp: 4, faction: "axis", isZhu: true }), "shan"), false);
	// 目标已有公开明置的闪，不需要母舰再送
	const targetWithShan = makePlayer({ hp: 1, faction: "axis", cards: [card("shan", { visible: true })] });
	assert.equal(shouldGiveMujianShan(giver, targetWithShan), false);
	// 1 体力但有 2 张公开明置闪的盟友暂时安全
	const stacked = makePlayer({ hp: 1, faction: "axis", cards: [card("shan", { visible: true }), card("shan", { visible: true })] });
	assert.equal(shouldUseJiuhuo(giver, stacked), false);
});

test("隐藏信息：目标隐藏的【闪】不参与判断，只有公开明置牌才算已知", () => {
	const giver = makePlayer({ hp: 4, cards: [card("shan"), card("shan"), card("sha")] });
	// 隐藏两张闪：AI 不应据此认定目标“已有闪/暂时安全”
	const hidden = makePlayer({ hp: 1, faction: "axis", cards: [card("shan"), card("shan")] });
	assert.equal(shouldGiveMujianShan(giver, hidden), true);
	assert.equal(shouldUseJiuhuo(giver, hidden), true);
	// 同样两张闪但公开明置：才视为已有防御
	const visible = makePlayer({ hp: 1, faction: "axis", cards: [card("shan", { visible: true }), card("shan", { visible: true })] });
	assert.equal(shouldGiveMujianShan(giver, visible), false);
	assert.equal(shouldUseJiuhuo(giver, visible), false);
});

// ─────────────────────────────── 勤皇 ───────────────────────────────

test("勤皇：只有主公危险且盟友有余牌才给桃翻面", () => {
	const giver = makePlayer({ hp: 4, cards: [card("tao"), card("sha")] });
	const healthyLord = makePlayer({ hp: 4, faction: "axis", isZhu: true });
	const dangerLord = makePlayer({ hp: 2, faction: "axis", isZhu: true });
	const dyingLord = makePlayer({ hp: 1, faction: "axis", isZhu: true });
	assert.equal(shouldQinhuangGive(giver, healthyLord), false);
	assert.equal(shouldQinhuangGive(giver, dangerLord), true);
	assert.equal(shouldQinhuangGive(giver, dyingLord), true);
	// 自己 1 体力：翻面风险太高
	assert.equal(shouldQinhuangGive(makePlayer({ hp: 1, cards: [card("tao"), card("sha")] }), dyingLord), false);
	// 只剩一张桃：给完空手
	assert.equal(shouldQinhuangGive(makePlayer({ hp: 4, cards: [card("tao")] }), dyingLord), false);
	// 已翻面 / 没有桃
	assert.equal(shouldQinhuangGive(makePlayer({ hp: 4, cards: [card("tao"), card("sha")], turnedOver: true }), dyingLord), false);
	assert.equal(shouldQinhuangGive(makePlayer({ hp: 4, cards: [card("sha"), card("sha")] }), dyingLord), false);
});

// ─────────────────────────────── 调遣 ───────────────────────────────

test("调遣：只和盟友交换，不换走最后防御", () => {
	const lastShan = card("shan", { value: 9 });
	const junk = card("guohe", { value: 3 });
	const player = makePlayer({ hp: 4, cards: [lastShan, junk] });
	const ally = makePlayer({ hp: 3, faction: "axis", cards: [card("sha")] });
	assert.equal(shouldUseDiaoqian(player, ally), true);
	assert.ok(diaoqianGiveScore(lastShan, player) < diaoqianGiveScore(junk, player));
	assert.ok(diaoqianGiveScore(lastShan, player) < 0);
	// 只剩最后一张闪：干脆不换
	assert.equal(shouldUseDiaoqian(makePlayer({ hp: 4, cards: [lastShan] }), ally), false);
	// 两张闪时不再算“最后防御”
	const twoShan = makePlayer({ hp: 4, cards: [card("shan"), card("shan")] });
	assert.ok(diaoqianGiveScore(twoShan.cards[0], twoShan) > 0);
});

// ─────────────────────────────── 友邦 ───────────────────────────────

test("友邦：不为普通锦囊浪费盟友最后一张闪", () => {
	const lordHp2 = makePlayer({ hp: 2, faction: "axis", isZhu: true, cards: [card("guohe", { value: 3 })] });
	const lordHp4 = makePlayer({ hp: 4, faction: "axis", isZhu: true, cards: [card("guohe", { value: 3 })] });
	const lordHp1 = makePlayer({ hp: 1, faction: "axis", isZhu: true, cards: [card("guohe", { value: 3 })] });
	// 主公自己濒死才发动
	assert.equal(shouldUseYoubang(lordHp2, "shan"), true);
	assert.equal(shouldUseYoubang(lordHp4, "shan"), false);
	assert.equal(shouldUseYoubang(lordHp1, "shan"), true);
	// 自己已经有一张闪：直接出，不发动
	const lordWithShan = makePlayer({ hp: 1, faction: "axis", isZhu: true, cards: [card("shan"), card("guohe", { value: 3 })] });
	assert.equal(shouldUseYoubang(lordWithShan, "shan"), false);
	// 只剩最后一张关键防御，弃掉会拆空自己
	const lordOnlyShan = makePlayer({ hp: 1, faction: "axis", isZhu: true, cards: [card("shan")] });
	assert.equal(shouldUseYoubang(lordOnlyShan, "sha"), false);

	const oneShan = makePlayer({ hp: 4, faction: "axis", cards: [card("shan")] });
	const twoShan = makePlayer({ hp: 4, faction: "axis", cards: [card("shan"), card("shan")] });
	// 普通局面：不要让盟友交出最后一张闪
	assert.equal(shouldAllyRespondYoubang(oneShan, lordHp2, "shan"), false);
	assert.equal(shouldAllyRespondYoubang(twoShan, lordHp2, "shan"), true);
	// 主公濒死且盟友体力安全：可以救
	assert.equal(shouldAllyRespondYoubang(oneShan, lordHp1, "shan"), true);
	// 盟友自己也是 1 体力：先保自己
	const fragileAlly = makePlayer({ hp: 1, faction: "axis", cards: [card("shan")] });
	assert.equal(shouldAllyRespondYoubang(fragileAlly, lordHp1, "shan"), false);
	// 响应评分：不帮时返回负数
	assert.equal(youbangRespondScore(card("shan"), oneShan, lordHp2, "shan"), -1);
	assert.ok(youbangRespondScore(card("shan"), twoShan, lordHp2, "shan") > 0);
});

// ─────────────────────────────── 母舰 ───────────────────────────────

test("母舰：给闪时保留关键闪，优先救低血/主公", () => {
	const lowShan = card("shan", { value: 2 });
	const highShan = card("shan", { value: 9 });
	const giver = makePlayer({ hp: 4, cards: [highShan, lowShan] });
	const lowAlly = makePlayer({ hp: 1, faction: "axis", cards: [] });
	assert.equal(shouldGiveMujianShan(giver, lowAlly), true);
	assert.equal(pickMujianShan(giver), lowShan);
	// 自己只剩一张闪且 1 体力：非主公不救
	const fragile = makePlayer({ hp: 1, cards: [highShan] });
	assert.equal(shouldGiveMujianShan(fragile, lowAlly), false);
	// 主公濒死是例外
	const lord = makePlayer({ hp: 1, faction: "axis", isZhu: true, cards: [] });
	assert.equal(shouldGiveMujianShan(fragile, lord), true);
	// 给杀也只给需要牌的盟友
	const shaGiver = makePlayer({ hp: 4, cards: [card("sha", { value: 3 }), card("sha", { value: 8 })] });
	assert.equal(shouldGiveMujianSha(shaGiver, lowAlly), true);
	assert.equal(shouldGiveMujianSha(shaGiver, makePlayer({ hp: 4, faction: "axis", cards: [card("sha"), card("sha")] })), false);
});

// ─────────────────────────────── 救火 ───────────────────────────────

test("救火：给 1 体力盟友闪，优先无防具/被集火", () => {
	const giver = makePlayer({ hp: 4, cards: [card("shan", { value: 8 }), card("shan", { value: 2 }), card("shan", { value: 3 })] });
	const exposed = makePlayer({ hp: 1, faction: "axis", cards: [], damageHistory: [{}, {}] });
	const armored = makePlayer({ hp: 1, faction: "axis", cards: [card("sha"), ...equips] });
	assert.equal(shouldUseJiuhuo(giver, exposed), true);
	assert.ok(jiuhuoTargetScore(giver, exposed) > jiuhuoTargetScore(giver, armored));
	// 空手牌盟友给 2 张，但保留自己的防御
	assert.equal(jiuhuoShanCount(giver, exposed), 2);
	assert.equal(jiuhuoShanCount(giver, armored), 1);
	// 选牌只让计划内的低价值闪为正分
	const lowShan = giver.cards[1];
	const highShan = giver.cards[0];
	assert.ok(jiuhuoGiveScore(lowShan, giver, exposed) > 0);
	assert.ok(jiuhuoGiveScore(highShan, giver, exposed) <= 0);
	// 自己 1 体力只剩一张闪：不为普通盟友冒险
	const fragile = makePlayer({ hp: 1, cards: [card("shan")] });
	assert.equal(shouldUseJiuhuo(fragile, makePlayer({ hp: 1, faction: "axis", cards: [] })), false);
});

// ─────────────────────────────── 协调 ───────────────────────────────

test("协调：只给需要的盟友低价值牌，不送关键防御", () => {
	const junk = [card("guohe", { value: 3 }), card("sha", { value: 4 }), card("juedou", { value: 3 }), card("wuzhong", { value: 4 })];
	const giver = makePlayer({ hp: 4, cards: junk });
	const emptyAlly = makePlayer({ hp: 3, faction: "axis", cards: [] });
	assert.equal(shouldUseXietiao(giver, emptyAlly), true);
	assert.equal(xietiaoGiveCount(giver, emptyAlly), 3);
	assert.ok(xietiaoTargetScore(giver, emptyAlly) > 0);
	// 最后一张防御不给
	const defensive = makePlayer({ hp: 4, cards: [card("shan", { value: 8 }), card("guohe", { value: 3 }), card("guohe", { value: 3 }), card("guohe", { value: 3 })] });
	assert.ok(xietiaoGiveScore(defensive.cards[0], defensive, emptyAlly) < 0);
	// 满血满牌盟友不浪费
	assert.equal(shouldUseXietiao(giver, makePlayer({ hp: 4, faction: "axis", cards: [card("sha"), card("sha"), card("sha"), card("sha")] })), false);
});

// ─────────────────────────────── 宣言 ───────────────────────────────

test("宣言：按需求选基本牌，盟友不为普通交换浪费最后防御", () => {
	assert.equal(xuanyanDeclaredType(makePlayer({ hp: 1, cards: [card("sha")] })), "tao");
	assert.equal(xuanyanDeclaredType(makePlayer({ hp: 4, cards: [card("sha"), card("tao")] })), "shan");
	assert.equal(xuanyanDeclaredType(makePlayer({ hp: 4, cards: [card("shan"), card("tao")] })), "sha");
	// 展示牌用低价值牌，不亮最后防御
	const shown = makePlayer({ hp: 4, cards: [card("shan", { value: 9 }), card("guohe", { value: 3 })] });
	assert.ok(xuanyanShowScore(shown.cards[0], shown) < xuanyanShowScore(shown.cards[1], shown));
	// 只有最后一张闪时不发动宣言
	assert.equal(shouldUseXuanyan(makePlayer({ hp: 4, cards: [card("shan")] }), [makePlayer({ hp: 4, faction: "axis", cards: [card("sha")] })]), false);
	assert.equal(shouldUseXuanyan(shown, [makePlayer({ hp: 4, faction: "axis", cards: [card("sha")] })]), true);
	// 盟友最后一张闪：普通交换不交
	const lastShanAlly = makePlayer({ hp: 2, faction: "axis", cards: [card("shan")] });
	const initiator = makePlayer({ hp: 4, faction: "axis", cards: [card("guohe", { value: 3 })] });
	assert.equal(shouldAllySwapXuanyan(lastShanAlly, initiator, "shan"), false);
	assert.equal(shouldAllySwapXuanyan(makePlayer({ hp: 4, faction: "axis", cards: [card("shan"), card("shan")] }), initiator, "shan"), true);
	// 主公濒死时例外
	assert.equal(shouldAllySwapXuanyan(makePlayer({ hp: 4, faction: "axis", cards: [card("shan")] }), makePlayer({ hp: 1, faction: "axis", isZhu: true }), "shan"), true);
	assert.equal(xuanyanGiveScore(card("shan"), lastShanAlly, initiator, "shan"), -1);
});
