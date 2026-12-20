import test from "node:test";
import assert from "node:assert/strict";
import {
	classifyCardBehavior,
	computeBlindIdentityAttitude,
	deduceTargetIdentity,
	getIdentityBias,
	recordIdentityBehavior,
} from "../src/ai/identity-inference.js";

function P(opts: { id: string; identity: string; isZhu?: boolean; shown?: boolean; hp?: number; bias?: number }) {
	return {
		playerid: opts.id,
		identity: opts.identity,
		isZhu: !!opts.isZhu,
		identityShown: !!opts.shown || !!opts.isZhu,
		hp: opts.hp ?? 4,
		storage: opts.bias != null ? { ww2IdentityBias: opts.bias } : {},
	};
}

test("身份局开局盲身份：主公与反贼都无法提前看穿未明置角色", () => {
	const zhu = P({ id: "p1", identity: "zhu", isZhu: true });
	const zhong = P({ id: "p2", identity: "zhong" });
	const fan1 = P({ id: "p3", identity: "fan" });
	const fan2 = P({ id: "p4", identity: "fan" });
	const nei = P({ id: "p5", identity: "nei" });
	const alive = [zhu, zhong, fan1, fan2, nei];

	// 主公开局对未行动的忠臣和反贼看法完全一致（不能精准识破反贼）
	const zhuToZhong = computeBlindIdentityAttitude(zhu, zhong, alive);
	const zhuToFan = computeBlindIdentityAttitude(zhu, fan1, alive);
	assert.equal(zhuToZhong, zhuToFan);

	// 反贼开局知道主公是强敌(-7)，但对未明置的忠臣和同伙反贼看法完全一致(0)
	assert.equal(computeBlindIdentityAttitude(fan1, zhu, alive), -7);
	assert.equal(computeBlindIdentityAttitude(fan1, zhong, alive), 0);
	assert.equal(computeBlindIdentityAttitude(fan1, fan2, alive), 0);

	// 忠臣开局知道主公是盟友(+6)，并且 5 人局仅 1 忠，忠臣可自己排除其他人都不是忠
	assert.equal(computeBlindIdentityAttitude(zhong, zhu, alive), 6);
	assert.equal(deduceTargetIdentity(zhong, fan1, alive), null); // 仍有反+内两种可能
});

test("行为推断：攻击主公即跳反，救主公即跳忠，群体牌不误判", () => {
	const zhu = P({ id: "p1", identity: "zhu", isZhu: true });
	const zhong = P({ id: "p2", identity: "zhong" });
	const fan1 = P({ id: "p3", identity: "fan" });
	const fan2 = P({ id: "p4", identity: "fan" });
	const nei = P({ id: "p5", identity: "nei" });
	const alive = [zhu, zhong, fan1, fan2, nei];

	// AOE 牌不触发单目标敌对推断
	assert.equal(classifyCardBehavior("nanman"), null);
	assert.equal(classifyCardBehavior("wanjian"), null);

	// fan1 对主公使用【杀】→ 跳反
	const shaBeh = classifyCardBehavior("sha")!;
	recordIdentityBehavior(fan1, zhu, shaBeh.kind, shaBeh.weight);
	assert.ok(getIdentityBias(fan1) <= -5);

	// 主公、忠臣立刻识别 fan1 为敌(-6)，反贼2立刻识别 fan1 为队友(+4.5)
	assert.equal(computeBlindIdentityAttitude(zhu, fan1, alive), -6);
	assert.equal(computeBlindIdentityAttitude(zhong, fan1, alive), -6);
	assert.equal(computeBlindIdentityAttitude(fan2, fan1, alive), 4.5);
	// 主公此时有明确跳反目标，不再乱打未知角色
	assert.equal(computeBlindIdentityAttitude(zhu, nei, alive), 0);

	// zhong 对主公使用【救】→ 跳忠
	const taoBeh = classifyCardBehavior("tao")!;
	recordIdentityBehavior(zhong, zhu, taoBeh.kind, taoBeh.weight);
	assert.ok(getIdentityBias(zhong) >= 5);
	assert.equal(computeBlindIdentityAttitude(zhu, zhong, alive), 5);
	assert.equal(computeBlindIdentityAttitude(fan2, zhong, alive), -5);
});

test("残局排除法：所有反贼阵亡明置后，主公自动推导出剩余唯一未明置者为内奸", () => {
	const zhu = P({ id: "p1", identity: "zhu", isZhu: true });
	const nei = P({ id: "p5", identity: "nei" });
	const deadZhong = P({ id: "p2", identity: "zhong", shown: true });
	const deadFan1 = P({ id: "p3", identity: "fan", shown: true });
	const deadFan2 = P({ id: "p4", identity: "fan", shown: true });
	const alive = [zhu, nei];
	const dead = [deadZhong, deadFan1, deadFan2];

	assert.equal(deduceTargetIdentity(zhu, nei, alive, dead), "nei");
	assert.equal(computeBlindIdentityAttitude(zhu, nei, alive, dead), -6);
	assert.equal(computeBlindIdentityAttitude(nei, zhu, alive, dead), -8);
});
