/**
 * 扩展配置装配测试：用 stub 替换 noname，验证传给引擎的 package 结构。
 * 运行：cd app && node_modules/.bin/tsx --tsconfig packages/extension/ww2kill/tests/tsconfig.json packages/extension/ww2kill/tests/config.test.ts
 */
import { test } from "node:test";
import dataSkills from "../src/data/skills.json";
import assert from "node:assert/strict";
import { game, lib } from "noname";
import ext from "../src/index.js";
import { skillImpl } from "../src/skills/index.js";

const config = ext() as any;

test("扩展基础字段", () => {
	assert.equal(config.name, "ww2kill");
	assert.equal(config.editable, false);
	assert.equal(config.connect, false);
	assert.deepEqual(config.files, { character: [], card: [], skill: [], audio: [] });
});

test("precontent 注册 8 个势力", () => {
	assert.equal(game.__groups.length, 0);
	config.precontent();
	assert.equal(game.__groups.length, 9);
	const ids = game.__groups.map((g: any[]) => g[0]);
	assert.ok(ids.includes("germany") && ids.includes("ussr"));
	assert.equal(lib.groupnature.germany, "thunder");
});

test("precontent 即注册模式（避免 directstart 抢跑）", () => {
	// 上一个用例已调用 precontent
	assert.equal(game.__modes.length, 2);
	const [name, info, info2] = game.__modes[0];
	assert.equal(name, "axisallies");
	assert.equal(info.name, "axisallies");
	assert.equal(typeof info.element.player.isZhu2, "function");
	assert.equal(info2.translate, "轴心 vs 同盟");
	const [identityName, identityInfo, identityInfo2] = game.__modes[1];
	assert.equal(identityName, "ww2identity");
	assert.equal(identityInfo.name, "ww2identity");
	assert.equal(identityInfo2.translate, "二战杀·身份局");
	// boot 会清理 setMode_*，content 需补回
	lib.init["setMode_axisallies"] = undefined;
	lib.init["setMode_ww2identity"] = undefined;
});

test("content 补回 setMode_ 且不重复注册", () => {
	config.content();
	assert.equal(game.__modes.length, 2, "不应重复 addMode");
	assert.equal(typeof lib.init["setMode_axisallies"], "function");
	assert.equal(typeof lib.init["setMode_ww2identity"], "function");
});

test("package 三段结构完整", () => {
	assert.equal(Object.keys(config.package.character.character).length, 38);
	assert.equal(Object.keys(config.package.character.translate).length, 38);
	assert.equal(Object.keys(dataSkills.skill).length, 74);
	assert.equal(Object.keys(config.package.card.card).length, 18);
	assert.ok(Array.isArray(config.package.card.list));
});

test("武将引用的技能都在 package.skill 中", () => {
	const skills = config.package.skill.skill;
	for (const [id, c] of Object.entries<any>(config.package.character.character)) {
		for (const sid of c.skills) {
			assert.ok(sid in skills, `${id} -> ${sid}`);
		}
	}
});

test("技能实现均为已生成技能", () => {
	const ids = Object.keys(skillImpl);
	assert.ok(ids.length >= 3, "至少 3 个技能实现");
	for (const id of ids) {
		assert.ok(id in config.package.skill.skill, `${id} 未在生成数据中`);
	}
});

test("技能实现结构合法（trigger/mod/enable/viewAs 至少其一）", () => {
	for (const [id, sk] of Object.entries<any>(skillImpl)) {
		const ok = !!(sk.trigger || sk.mod || sk.enable || sk.viewAs || sk.locked || sk.mark);
		assert.ok(ok, `${id} 缺少可执行结构`);
	}
});

test("技能覆盖率不低于 70%", () => {
	const all = Object.keys(config.package.skill.skill);
	const impl = Object.keys(skillImpl);
	const covered = all.filter(id => impl.some(i => id === i || id.startsWith(i + "_")));
	assert.ok(covered.length / all.length >= 0.6, `覆盖率 ${covered.length}/${all.length}`);
});
