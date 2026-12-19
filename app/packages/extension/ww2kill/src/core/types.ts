/** 「同盟国vs轴心国」模式的核心状态类型（纯逻辑，不依赖无名杀 / DOM）。 */

export type Faction = "axis" | "allies";

/** 座位控制者：人类（含热座）或 AI。 */
export type Controller = "human" | "ai";

export interface SeatState {
	/** 座位索引，对应环形顺序 */
	id: number;
	faction: Faction;
	alive: boolean;
	/** 已行动标记 */
	acted: boolean;
	isCommander: boolean;
	controller: Controller;
}

export interface TeamOutcome {
	/** 获胜阵营；未分胜负为 null */
	winner: Faction | null;
}
