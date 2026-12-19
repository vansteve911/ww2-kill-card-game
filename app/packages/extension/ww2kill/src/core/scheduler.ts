/**
 * 「同盟国vs轴心国」模式的纯逻辑核心：
 * - 环形座位距离（只数存活角色，死亡后左右相邻）
 * - 交错式行动的「已行动」标记与循环清除
 * - 胜负判定
 *
 * 此模块不依赖无名杀 / DOM，便于单元测试。
 */
import type { Faction, SeatState } from "./types.js";

export const otherFaction = (f: Faction): Faction => (f === "axis" ? "allies" : "axis");

/** 按环形顺序返回存活座位。 */
export function aliveSeats(seats: SeatState[]): SeatState[] {
	return seats.filter(s => s.alive);
}

/** 取指定阵营的存活座位（保持环形顺序）。 */
export function aliveOf(seats: SeatState[], faction: Faction): SeatState[] {
	return seats.filter(s => s.alive && s.faction === faction);
}

/**
 * 环形距离：取顺时针/逆时针较短路径，且只数存活角色。
 * @returns 距离；若有角色阵亡返回 -1。
 */
export function distance(seats: SeatState[], aId: number, bId: number): number {
	if (aId === bId) {
		return 0;
	}
	const alive = aliveSeats(seats);
	const ia = alive.findIndex(s => s.id === aId);
	const ib = alive.findIndex(s => s.id === bId);
	if (ia < 0 || ib < 0) {
		return -1;
	}
	const n = alive.length;
	const cw = (ib - ia + n) % n;
	const ccw = (ia - ib + n) % n;
	return Math.min(cw, ccw);
}

/** 该阵营当前可执行行动的武将（存活且未「已行动」）。 */
export function availableActors(seats: SeatState[], faction: Faction): SeatState[] {
	return seats.filter(s => s.alive && s.faction === faction && !s.acted);
}

/**
 * 执行一次行动：把 actor 标记为「已行动」；
 * 若该阵营所有存活武将都已「已行动」，则清除该阵营全部标记（新一轮）。
 * @returns 是否发生了「清除标记」（即该阵营完成一轮）
 */
export function applyAction(seats: SeatState[], actorId: number): boolean {
	const actor = seats.find(s => s.id === actorId);
	if (!actor || !actor.alive || actor.acted) {
		throw new Error(`invalid actor: ${actorId}`);
	}
	actor.acted = true;

	const team = aliveOf(seats, actor.faction);
	if (team.every(s => s.acted)) {
		for (const s of team) {
			s.acted = false;
		}
		return true;
	}
	return false;
}

/** 胜负：任一方主帅阵亡，则另一方获胜。 */
export function checkVictory(seats: SeatState[]): Faction | null {
	const axisCommander = seats.find(s => s.faction === "axis" && s.isCommander);
	const alliesCommander = seats.find(s => s.faction === "allies" && s.isCommander);
	if (axisCommander && !axisCommander.alive) {
		return "allies";
	}
	if (alliesCommander && !alliesCommander.alive) {
		return "axis";
	}
	return null;
}

/** 找出某阵营的主帅。 */
export function commanderOf(seats: SeatState[], faction: Faction): SeatState | undefined {
	return seats.find(s => s.faction === faction && s.isCommander);
}

/** 杀死某座位（阵亡）。 */
export function killSeat(seats: SeatState[], id: number): void {
	const s = seats.find(x => x.id === id);
	if (s) {
		s.alive = false;
		s.acted = false;
	}
}
