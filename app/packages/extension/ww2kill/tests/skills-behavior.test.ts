/**
 * 技能行为测试：直接调用 skillImpl 的 filter / mod / filterCard 等纯逻辑，验证规则编码是否正确。
 * 运行：cd app && node_modules/.bin/tsx --tsconfig packages/extension/ww2kill/tests/tsconfig.json packages/extension/ww2kill/tests/skills-behavior.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { game, lib, _status } from "noname";
import { duzhanOptionIndex, skillImpl } from "../src/skills/index.js";

// ---- 测试桩：最小玩家/事件 ----
function P(over: any = {}): any {
	const cards = over.cards || [];
	const p: any = {
		name: over.name || "p",
		hp: over.hp ?? 4,
		maxHp: over.maxHp ?? 4,
		group: over.group || "germany",
		storage: over.storage || {},
		cards,
		countCards(_pos?: any, filter?: any) {
			let cs = this.cards;
			if (typeof filter === "function") cs = cs.filter(filter);
			else if (filter && typeof filter === "object" && filter.subtype) cs = cs.filter((c: any) => c.subtype === filter.subtype);
			return cs.length;
		},
		getCards(_pos?: any, filter?: any) {
			let cs = this.cards;
			if (typeof filter === "function") cs = cs.filter(filter);
			return cs;
		},
		hasSkill() {
			return true;
		},
		isAlive() {
			return this.hp > 0;
		},
		isTurnedOver() {
			return !!over.turnedOver;
		},
		distanceTo() {
			return over.distance ?? 1;
		},
		inRange() {
			return over.inRange !== false;
		},
		hasJudge() {
			return false;
		},
		hasHistory() {
			return !!over.hasHistoryFlag;
		},
	};
	return p;
}

const card = (name: string, over: any = {}) => ({ name, suit: over.suit || "club", type: over.type || "basic", ...over });

game.players = [];
game.filterPlayer = (fn: any) => game.players.filter(fn);
game.hasPlayer = (fn: any) => game.players.some(fn);
game.countPlayer = (fn: any) => game.players.filter(fn).length;
lib.translate = lib.translate || {};
lib.character = lib.character || {};

const sk = (id: string) => skillImpl[id];

// ---- 坚壁：不能成为【焦土攻势】目标 ----
test("科涅夫·坚壁", () => {
	const s = sk("ww2_jianbi");
	assert.equal(s.mod.targetEnabled(card("guohe"), P(), P()), false);
	assert.equal(s.mod.targetEnabled(card("sha"), P(), P()), undefined);
});

// ---- 身先：距离 -1 ----
test("孙立人·身先", () => {
	const s = sk("ww2_shenxian");
	assert.equal(s.mod.globalFrom(P(), P(), 2), 1);
});

// ---- 嫡系：每名存活中国角色 +2 手牌上限 ----
test("蒋介石·嫡系", () => {
	game.players = [P({ group: "china" }), P({ group: "china" }), P({ group: "germany" })];
	const s = sk("ww2_dixi");
	assert.equal(s.mod.maxHandcard(P(), 3), 3 + 2 * 2);
	game.players = [];
});

// ---- 回天：被救回时摸牌 ----
test("裕仁天皇·回天", () => {
	const s = sk("ww2_huitian");
	assert.equal(s.filter({}, P({ hp: 1 })), true);
	assert.equal(s.filter({}, P({ hp: 0 })), false);
});

// ---- 债券：上限-2 > 手牌数 ----
test("罗斯福·债券", () => {
	const s = sk("ww2_zhaiquan");
	assert.equal(s.filter({ numFixed: false }, P({ maxHp: 5, cards: [card("sha")] })), true);
	assert.equal(s.filter({ numFixed: false }, P({ maxHp: 5, cards: [card("sha"), card("shan"), card("tao"), card("wuzhong")] })), false);
	assert.equal(s.filter({ numFixed: true }, P({ maxHp: 5, cards: [] })), false);
});

// ---- 弃土：可弃手牌或装备 ----
test("蒋介石·弃土", () => {
	const s = sk("ww2_qitu");
	assert.equal(s.filter({ num: 1 }, P({ hp: 4, cards: [card("sha"), card("qinggang", { type: "equip" })] })), true);
	assert.equal(s.filter({ num: 1 }, P({ hp: 4, cards: [card("sha")] })), false);
});

// ---- 解围：只对同阵营 ----
test("孙立人·解围：杀目标版", () => {
	const s = sk("ww2_jiewei");
	const player = P({ cards: [card("shan")], inRange: true });
	const farPlayer = P({ cards: [card("shan")], inRange: false });
	const ally = P({ inRange: true });
	const self = player;
	assert.equal(s.filter({ card: card("sha"), target: ally }, player), true);
	assert.equal(s.filter({ card: card("sha"), target: self }, player), true);
	assert.equal(s.filter({ card: card("sha"), target: ally }, farPlayer), false);
	assert.equal(s.filter({ card: card("wanjian"), target: ally }, player), false);
	assert.equal(s.filter({ card: card("sha"), target: ally, directHit: new Set([ally]) }, player), false);
});

// ---- 围剿：目标手牌数 > 你的体力 ----
test("华西列夫斯基·围剿", () => {
	const s = sk("ww2_weijiao");
	assert.equal(s.filterTarget(card("sha"), P({ hp: 2, cards: [card("sha")] }), P({ cards: [card("sha"), card("shan"), card("tao")] })), true);
	assert.equal(s.filterTarget(card("sha"), P({ hp: 4, cards: [card("sha")] }), P({ cards: [card("sha")] })), false);
});

// ---- 百团：两张同花色 ----
test("彭德怀·百团：同花色校验", () => {
	const s = sk("ww2_baituan");
	const c1 = card("sha", { suit: "club" });
	const c2 = card("shan", { suit: "club" });
	const c3 = card("sha", { suit: "heart" });
	assert.equal(s.filterCard(c1, P({ cards: [c1, c2] })), true);
	assert.equal(s.filterCard(c1, P({ cards: [c1, c3] })), false);
	assert.equal(s.filterCard(card("sha", { suit: "spade" }), P({ cards: [c1] })), false);
});

// ---- 空袭：锦囊无距离限制 ----
test("戈林·空袭", () => {
	const s = sk("ww2_kongxi");
	assert.equal(s.mod.targetInRange(card("guohe", { type: "trick" }), P(), P()), true);
	assert.equal(s.mod.targetInRange(card("sha", { type: "basic" }), P(), P()), undefined);
});

// ---- 骑墙：未造成伤害则可跳过弃牌 ----
test("佛朗哥·骑墙", () => {
	const s = sk("ww2_qiqiang");
	assert.equal(s.filter({}, P({ hasHistoryFlag: false })), true);
	assert.equal(s.filter({}, P({ hasHistoryFlag: true })), false);
});

// ---- 和谈：体力1 且成为杀目标 ----
test("巴多格里奥·和谈：体力1或无手牌不能成为杀目标", () => {
	const h = sk("ww2_hetan");
	const source = P({ hp: 4, cards: [card("sha")] });
	const hp1 = P({ hp: 1, cards: [card("sha")] });
	const noHand = P({ hp: 4, cards: [] });
	const normal = P({ hp: 4, cards: [card("sha")] });
	assert.equal(h.mod.targetEnabled(card("sha"), source, hp1), false);
	assert.equal(h.mod.targetEnabled(card("sha"), source, noHand), false);
	assert.equal(h.mod.targetEnabled(card("sha"), source, normal), undefined);
	assert.equal(h.mod.targetEnabled(card("wanjian"), source, hp1), undefined);
});

// ---- 空援：回合外红桃手牌当【救】 ----
test("凯塞林·空援", () => {
	const s = sk("ww2_kongyuan");
	assert.equal(s.enable, "chooseToUse");
	assert.equal(s.viewAs.name, "tao");
	const heart = P({ cards: [card("shan", { suit: "heart" })] });
	const club = P({ cards: [card("shan", { suit: "club" })] });
	assert.equal(s.filterCard(heart.cards[0], heart), true);
	assert.equal(s.filterCard(club.cards[0], club), false);
	_status.currentPhase = null;
	assert.equal(s.viewAsFilter(heart), true);
	_status.currentPhase = heart;
	assert.equal(s.viewAsFilter(heart), false);
	_status.currentPhase = null;
});

// ---- 偷袭 / 野心：摸牌阶段 ----
test("山本五十六·偷袭 / 东条英机·野心", () => {
	const me = P({ cards: [card("sha")] });
	const foe = P({ cards: [card("shan")] });
	game.players = [me, foe];
	const y = sk("ww2_touxi");
	assert.equal(y.filter({ numFixed: false }, me), true);
	const t = sk("ww2_yexin");
	assert.equal(t.filter({ numFixed: false, num: 2 }, P()), true);
	assert.equal(t.filter({ numFixed: true, num: 2 }, P()), false);
	game.players = [];
});

// ---- 狼群：战略封锁距离 2 ----
test("邓尼茨·狼群：距离 2 以内", () => {
	const s = sk("ww2_langqun");
	const nearPlayer = P({ distance: 2 });
	const farPlayer = P({ distance: 3 });
	assert.equal(s.mod.targetInRange(card("bingliang", { type: "trick" }), nearPlayer, P()), true);
	assert.equal(s.mod.targetInRange(card("bingliang", { type: "trick" }), farPlayer, P()), false);
});

// ---- 远征：杀无视距离 ----
test("戴安澜·远征", () => {
	const s = sk("ww2_yuanzheng");
	assert.equal(s.enable, "phaseUse");
	const p = P({ cards: [card("sha"), card("shan")] });
	assert.equal(s.filter({}, p), true);
	assert.equal(s.filterTarget(card("sha"), P({ inRange: false }), P({ inRange: false })), true);
	assert.equal(s.filter({}, P({ cards: [card("sha")] })), false);
});

// ---- 清洗：群体锦囊触发 ----
test("斯大林·清洗：群体锦囊", () => {
	const s = sk("ww2_qingxi");
	assert.equal(s.filter({ card: card("nanman", { type: "trick" }), targets: [P()] }, P({ cards: [card("sha")] })), true);
	assert.equal(s.filter({ card: card("sha"), targets: [P()] }, P({ cards: [card("sha")] })), false);
});

// ---- 狂妄：至少两张手牌 ----
test("戈林·狂妄", () => {
	const s = sk("ww2_kuangwang");
	const pair = P({ cards: [card("sha", { number: 3 }), card("shan", { number: 4 })] });
	const nonpair = P({ cards: [card("sha", { number: 3 }), card("shan", { number: 6 })] });
	assert.equal(s.filter({}, pair), true);
	assert.equal(s.filter({}, nonpair), false);
	assert.equal(s.filter({}, P({ cards: [card("sha", { number: 3 })] })), false);
});

// ---- 兵谏 / 勤皇 / 督战 ----
test("主公技：兵谏 / 勤皇 / 督战", () => {
	const bj = sk("ww2_bingjian");
	const china = P({ group: "china", cards: [card("sha")] });
	assert.equal(bj.filter({ player: china }, P()), true);
	const qh = sk("ww2_qinhuang");
	const emperor = P({ group: "japan", hp: 4 });
	const giver = P({ group: "japan", cards: [card("tao")] });
	game.players = [giver];
	assert.equal(qh.trigger.player, "damageEnd");
	assert.equal(qh.filter({ num: 1, player: emperor }, emperor), true);
	assert.equal(qh.filter({ num: 1, player: P({ group: "japan", hp: 0 }) }, P({ group: "japan", hp: 0 })), false);
	const dz = sk("ww2_duzhan");
	const dzTarget = P({ group: "ussr", hp: 4, cards: [card("sha"), card("shan")] });
	assert.equal(dz.filterTarget(card("sha"), P(), dzTarget), true);
	assert.equal(dz.filterTarget(card("sha"), P(), P({ group: "germany", cards: [card("sha"), card("shan")] })), false);
	assert.equal(dz.filterTarget(card("sha"), P(), P({ group: "ussr", hp: 2, cards: [card("sha"), card("shan")] })), false);
	assert.equal(dz.filterTarget(card("sha"), P(), P({ group: "ussr", hp: 4, cards: [card("sha")] })), false);
	(game as any).roundNumber = 2;
	assert.equal(
		dz.filterTarget(card("sha"), P(), P({ group: "ussr", hp: 4, cards: [card("sha"), card("shan")], storage: { ww2DuzhanSkipUntil: 2 } })),
		false,
	);
	(game as any).roundNumber = 0;
	assert.equal(duzhanOptionIndex(["对指定角色出【杀】", "给斯大林一张锦囊牌", "自减1点体力"]), 0);
	assert.equal(duzhanOptionIndex(["给斯大林一张锦囊牌", "自减1点体力"]), 0);
	assert.equal(duzhanOptionIndex(["自减1点体力"]), 0);
});

// ---- 助纣：只给友方出杀者递牌 ----
test("墨索里尼·助纣只资助友方", () => {
	const zz = sk("ww2_zhuzhou");
	const player = P({ name: "mussolini", storage: { ww2Faction: "axis" }, cards: [card("shan")] });
	const ally = P({ name: "ally", storage: { ww2Faction: "axis" } });
	const enemy = P({ name: "enemy", storage: { ww2Faction: "allies" } });
	const defender = P({ name: "defender", storage: { ww2Faction: "allies" } });
	const makeEvent = (shaPlayer: any) => {
		const shaEvent = { card: card("sha"), player: shaPlayer, targets: [defender] };
		return { card: card("shan"), player: defender, getParent: () => shaEvent };
	};
	assert.equal(zz.filter(makeEvent(ally), player), true);
	assert.equal(zz.filter(makeEvent(enemy), player), false);
});

// ---- 斯大林·还牙只报复敌方 ----
test("斯大林·还牙只对敌方发动", () => {
	const s = sk("ww2_haiya");
	const stalin = P({ storage: { ww2Faction: "allies" } });
	const enemy = P({ storage: { ww2Faction: "axis" } });
	const ally = P({ storage: { ww2Faction: "allies" } });
	assert.equal(s.filter({ num: 1, source: enemy }, stalin), true);
	assert.equal(s.filter({ num: 1, source: ally }, stalin), false);
});

// ---- 隆美尔·压制改为锁定技 ----
test("隆美尔·压制锁定技", () => {
	const s = sk("ww2_yazhi");
	assert.equal(s.locked, true);
	assert.equal(s.forced, true);
});

// ---- 南云忠一·自裁目标条件 ----
test("南云忠一·自裁手牌条件", () => {
	const s = sk("ww2_zicai");
	assert.equal(s.filter({}, P({ cards: [card("sha"), card("shan")] })), true);
	assert.equal(s.filter({}, P({ cards: [card("sha")] })), false);
});

// ---- 艾森豪威尔·登陆：非方片时禁用杀/会战 ----
test("艾森豪威尔·登陆非方片锁定", () => {
	const s = sk("ww2_denglu");
	const lock = s.subSkill.lock.mod.cardEnabled;
	assert.equal(lock(card("sha"), P()), false);
	assert.equal(lock(card("juedou"), P()), false);
	assert.equal(lock(card("tao"), P()), true);
});

// ---- 独断：其他轴心国角色的技能伤害 ----
test("莫德尔·独断", () => {
	const s = sk("ww2_duduan");
	const extra = P({ storage: { ww2ExtraTurn: true } });
	const normal = P({ storage: {} });
	assert.equal(s.mod.cardEnabled(card("sha"), extra), false);
	assert.equal(s.mod.cardEnabled(card("sha"), normal), undefined);
	assert.equal(s.mod.cardEnabled(card("shan"), extra), undefined);
});

// ---- 防空：距离>1 且无防具 ----
test("丘吉尔·防空", () => {
	const s = sk("ww2_fangkong");
	const player = P({ cards: [], distance: 2 });
	const source = P();
	const evt = { card: card("sha"), source, player };
	assert.equal(s.filter(evt, player), true);
});

// ---- 和谈：空城式 ----
// ---- 白刃 / 冒进 ----
test("山下奉文·白刃 / 蒙哥马利·冒进", () => {
	const b = sk("ww2_bairen");
	assert.equal(b.usable, 1);
	assert.equal(b.filter({}, P({ cards: [card("qinggang", { type: "equip", subtype: "weapon" })], turnedOver: false })), true);
	const m = sk("ww2_maojin");
	assert.equal(m.filter({}, P({ cards: [card("qinggang", { type: "equip" })] })), true);
	assert.equal(m.filter({}, P({ cards: [] })), false);
});
