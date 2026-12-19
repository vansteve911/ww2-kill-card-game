/**
 * 模式结构测试：验证「轴心 vs 同盟」模式对象的装配形态。
 * 运行：cd app && node_modules/.bin/tsx --tsconfig packages/extension/ww2kill/tests/tsconfig.json packages/extension/ww2kill/tests/mode.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import mode from "../src/mode/axisallies.js";

test("模式基础结构", () => {
	assert.equal(mode.name, "axisallies");
	assert.equal(Array.isArray(mode.start), true);
	assert.equal(mode.start.length, 4, "准备/选将/比点/开打 四个步骤");
	assert.equal(mode.translate.axisallies, "轴心 vs 同盟");
	assert.equal(mode.translate.feng, "前锋");
});

test("元素覆盖：isZhu2 以 isZhu 为准", () => {
	const fn = mode.element.player.isZhu2;
	assert.equal(typeof fn, "function");
	assert.equal(fn.call({ isZhu: true }), true);
	assert.equal(fn.call({ isZhu: false }), false);
	assert.equal(fn.call({}), false);
});

test("rawAttitude：同阵营为正、敌对为负", () => {
	const f = mode.get.rawAttitude;
	assert.ok(f({ storage: { ww2Faction: "axis" } }, { storage: { ww2Faction: "axis" }, isZhu: false }) > 0);
	assert.ok(f({ storage: { ww2Faction: "axis" } }, { storage: { ww2Faction: "axis" }, isZhu: true }) > 0);
	assert.ok(f({ storage: { ww2Faction: "axis" } }, { storage: { ww2Faction: "allies" } }) < 0);
});
