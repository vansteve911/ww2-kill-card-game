/**
 * 事件追踪：把引擎的关键动作转成与用例一致的结构化事件。
 *
 * 与 `core/eventLog.ts` 的区别：eventLog 输出的是 `game.log` 的文本，
 * 这里通过全局触发技捕获 useCard / respond / damage / die / judge / logSkill / gain，
 * 带上座位与阶段，便于用例执行器做结构化比对。
 */
import { game, get, lib, _status } from "noname";
import { formatCard } from "./cards.js";
import { seatOf } from "./setup.js";

export interface TraceEvent {
	time: number;
	type: "useCard" | "respond" | "damage" | "die" | "judge" | "skill" | "gain" | "draw";
	seat: number;
	actor: string;
	phase: string;
	/** 牌名（显示名） */
	cardName?: string;
	suit?: string;
	number?: number;
	card?: string;
	/** 目标座位 */
	targets?: number[];
	/** 目标角色名（记录时快照，避免角色死亡后查不到） */
	targetNames?: string[];
	/** 伤害值 / 获得牌数 */
	num?: number;
	/** 技能 id */
	skill?: string;
	/** 来源座位（伤害来源等） */
	sourceSeat?: number;
	text: string;
}

let events: TraceEvent[] = [];
let installed = false;

const PHASE_LABEL: Record<string, string> = {
	phaseZhunbei: "回合开始",
	phaseJudge: "判定",
	phaseDraw: "摸牌",
	phaseUse: "出牌",
	phaseDiscard: "弃牌",
	phaseJieshu: "回合结束",
};

function phaseEventOf(): any {
	let ev: any = _status.event;
	let guard = 0;
	while (ev && guard++ < 60) {
		if (ev.name === "phase") return ev;
		ev = ev.parent;
	}
	return null;
}

export function phaseLabelOf(player: any): string {
	if (!player || (_status as any).currentPhase !== player) return "回合外";
	const pe = phaseEventOf();
	if (pe && pe.currentPhase) {
		if (pe.currentPhase === "phaseUse" && pe.skill) return "额外出牌";
		return PHASE_LABEL[pe.currentPhase] || "出牌";
	}
	return "出牌";
}

function push(ev: Omit<TraceEvent, "time" | "text"> & { text?: string }): void {
	const record: TraceEvent = {
		time: Date.now(),
		...ev,
		text: ev.text || "",
	} as TraceEvent;
	events.push(record);
}

function skillName(skill: string): string {
	return (lib.translate as any)?.[skill] || skill;
}

function installSkill(): void {
	(game as any).__ww2TraceTrigger = traceTrigger;
	if ((lib.skill as any).ww2_trace) return;
	(lib.skill as any).ww2_trace = {
		trigger: {
			global: ["useCard", "respond", "damage", "die", "judge", "logSkill", "useSkill", "gain", "draw"],
		},
		forced: true,
		silent: true,
		popup: false,
		forceDie: true,
		includeOut: true,
		filter(event: any, player: any) {
			// 只由 0 号位记录一次，避免每个玩家都触发一遍
			return player === game.players[0];
		},
		content(event: any, trigger: any, player: any) {
			try {
				// content 会被引擎沙盒化，只能访问 game/_status/lib/ui/get/ai
				(game as any).__ww2TraceTrigger?.(trigger);
			} catch (e) {}
		},
	};
}

function traceTrigger(trigger: any): void {
	if (!trigger || !trigger.name) return;
	const name = trigger.name;
	if (name === "useCard") {
		const actor = trigger.player;
		const card = trigger.card;
		const targetPlayers = (trigger.targets || []).filter(Boolean);
		if (trigger.addedTarget && !targetPlayers.includes(trigger.addedTarget)) targetPlayers.push(trigger.addedTarget);
		push({
			type: "useCard",
			seat: seatOf(actor),
			actor: get.translation(actor),
			phase: phaseLabelOf(actor),
			cardName: (lib.translate as any)?.[card?.name] || card?.name,
			suit: card?.suit,
			number: card?.number,
			card: formatCard(card),
			targets: targetPlayers.map(seatOf),
			targetNames: targetPlayers.map((p: any) => get.translation(p)),
		});
	} else if (name === "respond") {
		const actor = trigger.player;
		const card = trigger.card;
		push({
			type: "respond",
			seat: seatOf(actor),
			actor: get.translation(actor),
			phase: phaseLabelOf(actor),
			cardName: (lib.translate as any)?.[card?.name] || card?.name,
			suit: card?.suit,
			number: card?.number,
			card: formatCard(card),
		});
	} else if (name === "damage") {
		const victim = trigger.player;
		push({
			type: "damage",
			seat: seatOf(victim),
			actor: get.translation(victim),
			phase: phaseLabelOf(victim),
			num: trigger.num,
			sourceSeat: trigger.source ? seatOf(trigger.source) : undefined,
		});
	} else if (name === "die") {
		const victim = trigger.player;
		push({
			type: "die",
			seat: seatOf(victim),
			actor: get.translation(victim),
			phase: phaseLabelOf(victim),
			sourceSeat: trigger.source ? seatOf(trigger.source) : undefined,
		});
	} else if (name === "judge") {
		const target = trigger.player;
		const card = target?.judging?.[0];
		push({
			type: "judge",
			seat: seatOf(target),
			actor: get.translation(target),
			phase: phaseLabelOf(target),
			cardName: (lib.translate as any)?.[card?.name] || card?.name,
			suit: card?.suit,
			number: card?.number,
			card: formatCard(card),
		});
	} else if (name === "logSkill" || name === "useSkill") {
		if (!trigger.skill) return;
		if (trigger.skill === "ww2_trace") return;
		const actor = trigger.player;
		const skill = trigger.skill;
		// logSkill 与 useSkill 可能对同一次发动重复记录，去重
		const last = events[events.length - 1];
		if (last && last.type === "skill" && last.seat === seatOf(actor) && last.skill === skill && Date.now() - last.time < 100) return;
		push({
			type: "skill",
			seat: seatOf(actor),
			actor: get.translation(actor),
			phase: phaseLabelOf(actor),
			skill,
			targets: (trigger.targets || []).filter(Boolean).map(seatOf),
			text: `技能{${skill}}`,
		});
	} else if (name === "draw") {
		const actor = trigger.player;
		push({
			type: "draw",
			seat: seatOf(actor),
			actor: get.translation(actor),
			phase: phaseLabelOf(actor),
			num: trigger.num,
		});
	} else if (name === "gain") {
		const actor = trigger.player;
		const cards = trigger.cards || [];
		if (!actor || !cards.length) return;
		push({
			type: "gain",
			seat: seatOf(actor),
			actor: get.translation(actor),
			phase: phaseLabelOf(actor),
			num: cards.length,
		});
	}
}

/** 包装 player.draw / player.gain：引擎不触发全局 gain/draw 事件，只能在方法层记录 */
function wrapPlayerMethods(): void {
	const PlayerClass: any = (lib.element as any).Player;
	if (!PlayerClass || PlayerClass.prototype.__ww2TraceWrapped) return;
	PlayerClass.prototype.__ww2TraceWrapped = true;
	const origDraw = PlayerClass.prototype.draw;
	PlayerClass.prototype.draw = function (this: any) {
		try {
			const args = [...arguments];
			let num = 1;
			if (args.length === 1 && typeof args[0] === "number") num = args[0];
			else if (args.length === 1 && args[0] && typeof args[0] === "object" && typeof args[0].num === "number") num = args[0].num;
			else for (const arg of args) if (typeof arg === "number") num = arg;
			if (num > 0) {
				push({
					type: "draw",
					seat: seatOf(this),
					actor: get.translation(this),
					phase: phaseLabelOf(this),
					num,
				});
			}
		} catch (e) {}
		return origDraw.apply(this, arguments);
	};
	const origGain = PlayerClass.prototype.gain;
	PlayerClass.prototype.gain = function (this: any, cards: any) {
		try {
			const list = get.itemtype(cards) === "cards" ? cards : cards ? [cards] : [];
			if (list.length) {
				push({
					type: "gain",
					seat: seatOf(this),
					actor: get.translation(this),
					phase: phaseLabelOf(this),
					num: list.length,
				});
			}
		} catch (e) {}
		return origGain.apply(this, arguments);
	};
}

/** 清空并开始追踪 */
export function startTrace(): void {
	events = [];
	installSkill();
	wrapPlayerMethods();
	if (!installed) {
		installed = true;
	}
}

/** 给所有玩家挂上追踪技（只由 0 号位记录） */
export function attachTrace(): void {
	startTrace();
	for (const p of game.players) {
		try {
			p.addSkill("ww2_trace");
		} catch (e) {}
	}
}

export function detachTrace(): void {
	for (const p of game.players) {
		try {
			p.removeSkill("ww2_trace");
		} catch (e) {}
	}
}

export function clearTrace(): void {
	events = [];
}

export function getTrace(): TraceEvent[] {
	return events;
}

export function traceEventText(ev: TraceEvent): string {
	switch (ev.type) {
		case "useCard": {
			let s = `${ev.actor}(${ev.seat})[${ev.phase}]-使用{${ev.card || ev.cardName}}`;
			if (ev.targets && ev.targets.length) {
				s +=
					"指定" +
					ev.targets.map((seat, i) => `${(ev.targetNames && ev.targetNames[i]) || "?"}(${seat})`).join("、");
			}
			return s;
		}
		case "respond":
			return `${ev.actor}(${ev.seat})[${ev.phase}]-打出{${ev.card || ev.cardName}}`;
		case "damage":
			return `${ev.actor}(${ev.seat})[${ev.phase}]-受到{${ev.num}}伤`;
		case "die":
			return `${ev.actor}(${ev.seat})[${ev.phase}]-阵亡`;
		case "judge":
			return `${ev.actor}(${ev.seat})[${ev.phase}]-判定{${ev.card || ev.cardName}}`;
		case "skill":
			return `${ev.actor}(${ev.seat})[${ev.phase}]-触发{${skillName(ev.skill || "")}}`;
		case "gain":
			return `${ev.actor}(${ev.seat})[${ev.phase}]-获得{${ev.num}}张牌`;
		case "draw":
			return `${ev.actor}(${ev.seat})[${ev.phase}]-摸{${ev.num}}张牌`;
	}
	return "";
}
