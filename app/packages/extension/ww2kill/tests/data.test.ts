/**
 * 数据完整性测试：校验生成的武将/技能/手牌数据自洽。
 * 运行：cd app && node_modules/.bin/tsx packages/extension/ww2kill/tests/data.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(here, "../src/data");
const readJson = (f: string) => JSON.parse(fs.readFileSync(path.join(dataDir, f), "utf-8"));

const characters = readJson("characters.json");
const skills = readJson("skills.json");
const cards = readJson("cards.json");
const groups = readJson("groups.json");
const deck = readJson("deck.json");
const rename = readJson("rename.json");

test("武将数量与字段", () => {
	const ids = Object.keys(characters.character);
	assert.equal(ids.length, 38);
	const groupIds = new Set(groups.map((g: any) => g.id));
	for (const id of ids) {
		const c = characters.character[id];
		assert.ok(["male", "female", "none"].includes(c.sex), `${id} sex`);
		assert.ok(groupIds.has(c.group), `${id} group ${c.group} 未注册`);
		assert.ok(typeof c.hp === "number" && c.hp >= 1 && c.hp <= 10, `${id} hp`);
		assert.ok(Array.isArray(c.skills), `${id} skills`);
		assert.ok(characters.translate[id], `${id} 缺少 translate`);
		for (const sid of c.skills) {
			assert.ok(sid in skills.skill, `${id} 引用了不存在的技能 ${sid}`);
			assert.ok(skills.translate[sid], `技能 ${sid} 缺少名称翻译`);
		}
	}
});

test("技能数量与翻译", () => {
	const ids = Object.keys(skills.skill);
	assert.equal(ids.length, 74);
	for (const sid of ids) {
		assert.ok(skills.translate[sid], `${sid} 缺少 translate`);
	}
});

test("手牌数量与类型", () => {
	const ids = Object.keys(cards.card);
	assert.equal(ids.length, 18);
	const allowed = new Set(["basic", "trick", "delay"]);
	for (const id of ids) {
		assert.ok(allowed.has(cards.card[id].type), `${id} type`);
		assert.ok(cards.translate[id], `${id} 缺少 translate`);
	}
	assert.ok(Array.isArray(cards.list), "card.list 必须是数组");
});

test("势力注册完整", () => {
	const ids = groups.map((g: any) => g.id);
	assert.equal(new Set(ids).size, ids.length, "势力 id 重复");
	assert.equal(ids.length, 9);
});

test("牌堆合法且含黑桃2~9", () => {
	assert.ok(deck.length > 100, "牌堆数量");
	const suits = new Set(["spade", "heart", "club", "diamond"]);
	for (const [suit, rank, name] of deck) {
		assert.ok(suits.has(suit), `花色 ${suit}`);
		assert.ok(rank >= 1 && rank <= 13, `点数 ${rank}`);
		assert.equal(typeof name, "string");
	}
	for (let r = 2; r <= 9; r++) {
		assert.ok(
			deck.some((c: any[]) => c[0] === "spade" && c[1] === r),
			`缺少黑桃 ${r}`
		);
	}
});

test("卡牌改名映射完整（57 项，含装备牌与装备技能）", () => {
	assert.equal(Object.keys(rename).length, 57);
	for (const [internal, d] of Object.entries<any>(rename)) {
		assert.ok(d.name, `${internal} 缺名称`);
		assert.equal(typeof d.info, "string", `${internal} 缺说明`);
	}
});
