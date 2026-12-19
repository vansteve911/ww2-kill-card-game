/**
 * 纯逻辑核心的单元测试（node:test）。
 * 运行：cd app && node_modules/.bin/tsx packages/extension/ww2kill/tests/core.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
	aliveSeats,
	applyAction,
	availableActors,
	checkVictory,
	commanderOf,
	distance,
	killSeat,
	otherFaction,
} from "../src/core/scheduler.js";
import type { SeatState } from "../src/core/types.js";

function makeSeats(): SeatState[] {
	// 环形顺序：轴0 轴1 轴2 同0 同1 同2
	const defs: Array<[number, "axis" | "allies", boolean]> = [
		[0, "axis", true],
		[1, "axis", false],
		[2, "axis", false],
		[3, "allies", true],
		[4, "allies", false],
		[5, "allies", false],
	];
	return defs.map(([id, faction, isCommander]) => ({
		id,
		faction,
		alive: true,
		acted: false,
		isCommander,
		controller: "ai" as const,
	}));
}

test("otherFaction", () => {
	assert.equal(otherFaction("axis"), "allies");
	assert.equal(otherFaction("allies"), "axis");
});

test("环形距离：正常与边界相邻", () => {
	const s = makeSeats();
	assert.equal(distance(s, 0, 0), 0);
	assert.equal(distance(s, 0, 1), 1);
	assert.equal(distance(s, 0, 2), 2);
	assert.equal(distance(s, 0, 3), 3);
	// 边界：轴0 与 同2 相邻（wrap）
	assert.equal(distance(s, 0, 5), 1);
	assert.equal(distance(s, 2, 3), 1);
});

test("环形距离：跨过对面边界", () => {
	const s = makeSeats();
	// 全存活时 轴1 到 同2 的较短路径为 2（经 轴0 或 同0/同1）
	assert.equal(distance(s, 1, 5), 2);
});

test("死亡角色移出环形后距离重算", () => {
	const s = makeSeats();
	killSeat(s, 0);
	assert.equal(aliveSeats(s).length, 5);
	// 轴1 与 同2 现在相邻
	assert.equal(distance(s, 1, 5), 1);
	// 阵亡角色距离无效
	assert.equal(distance(s, 0, 5), -1);
});

test("已行动标记：一轮内每人一次，全员行动后清除", () => {
	const s = makeSeats();
	const axis = () => availableActors(s, "axis");

	assert.deepEqual(axis().map(x => x.id), [0, 1, 2]);
	assert.equal(applyAction(s, 0), false);
	assert.deepEqual(axis().map(x => x.id), [1, 2]);
	assert.equal(applyAction(s, 1), false);
	assert.deepEqual(axis().map(x => x.id), [2]);
	assert.equal(applyAction(s, 2), true);
	// 全员已行动 -> 清除，重新可用
	assert.deepEqual(axis().map(x => x.id), [0, 1, 2]);
});

test("不能连续行动：刚行动过的武将不可再行动", () => {
	const s = makeSeats();
	applyAction(s, 0);
	assert.throws(() => applyAction(s, 0), /invalid actor/);
});

test("减员后按存活武将数循环", () => {
	const s = makeSeats();
	killSeat(s, 1);
	assert.deepEqual(availableActors(s, "axis").map(x => x.id), [0, 2]);
	applyAction(s, 0);
	assert.equal(applyAction(s, 2), true); // 只剩两名存活，行动完即清除
	assert.deepEqual(availableActors(s, "axis").map(x => x.id), [0, 2]);
});

test("胜负：击杀对方主帅即胜", () => {
	const s = makeSeats();
	assert.equal(checkVictory(s), null);
	const alliesCommander = commanderOf(s, "allies");
	assert.ok(alliesCommander);
	killSeat(s, alliesCommander!.id);
	assert.equal(checkVictory(s), "axis");
});

test("击杀前锋不直接结束游戏", () => {
	const s = makeSeats();
	killSeat(s, 1); // 轴向前锋
	assert.equal(checkVictory(s), null);
});
