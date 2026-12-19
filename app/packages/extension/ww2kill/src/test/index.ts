/**
 * 用例执行入口：挂到 `window.__ww2Test`。
 *
 * 流程：解析 initial/events → 注入初始状态 → 安装操作驱动 → 放行模式循环 →
 * 等待计划回合结束 → 比对事件与最终状态 → 返回 PASS/FAIL 明细。
 */
import { game, get, lib, ui, _status } from "noname";
import { parseHandTokens, parseStateLines, applyInitialState, playerBySeat, seatOf, displayName, snapshotState } from "./setup.js";
import { assertFinalState } from "./assert.js";
import { cardMatches, formatCard, isCardName, parseCardToken } from "./cards.js";
import { installDriver, uninstallDriver, setOps, getOps, getDriverLog, type Op } from "./driver.js";
import { attachTrace, clearTrace, detachTrace, getTrace, traceEventText, type TraceEvent } from "./trace.js";

export interface EventLine {
	raw: string;
	actor: string;
	seat: number;
	phase: string;
	action: string;
}

export interface CaseResult {
	id: string;
	pass: boolean;
	actors: number[];
	ops: number;
	unusedOps: string[];
	missing: string[];
	eventsOk: boolean;
	stateOk: boolean;
	stateDiffs: string[];
	actualEvents: string[];
	driverLog: any[];
	xfail?: string;
	debug?: any;
	error?: string;
	durationMs: number;
}

let activeRun: { done: Promise<any>; resolve: (v?: any) => void } | null = null;
let running = false;

/** 解析一行事件：`希特勒(1)[出牌]-使用{shandong}弃{...}指定隆美尔(4)` */
export function parseEventLine(raw: string): EventLine | null {
	const text = String(raw || "").trim();
	const m = text.match(/^(.+?)\((\d+)\)(?:\[([^\]]+)\])?\s*(?:-\s*(.*))?$/);
	if (!m) return null;
	return {
		raw: text,
		actor: m[1].trim(),
		seat: parseInt(m[2], 10),
		phase: (m[3] || "").trim(),
		action: (m[4] || "").trim(),
	};
}

function resolveSkill(text: string): string | undefined {
	const t = String(text || "").trim();
	if (!t) return undefined;
	// 优先二战杀技能，避免与基础包同名技能冲突
	if ((lib.skill as any)["ww2_" + t]) return "ww2_" + t;
	if ((lib.skill as any)[t]) return t;
	for (const id of Object.keys(lib.skill || {})) {
		if ((lib.translate as any)?.[id] === t && String(id).startsWith("ww2_")) return id;
	}
	return undefined;
}

function isActiveSkill(skill: string): boolean {
	const info: any = (lib.skill as any)?.[skill];
	return !!(info && (info.enable || info.locked));
}

function bracedContent(text: string, keyword: string): string[] {
	const out: string[] = [];
	const re = new RegExp(`${keyword}\\{([^}]+)\\}`, "g");
	let m: RegExpExecArray | null;
	while ((m = re.exec(text))) out.push(m[1]);
	return out;
}

function splitCardList(text: string): string[] {
	return String(text || "")
		.split(/[,，、]/)
		.map(s => s.split("→")[0].trim())
		.filter(Boolean)
		.filter(t => isCardName(parseCardToken(t).name || ""));
}

function extractTargets(action: string): number[] {
	const seats: number[] = [];
	const explicit = action.indexOf("指定");
	const against = action.search(/对[^()]*\(\d+\)/);
	const withMatch = action.search(/与[^()]*\(\d+\)/);
	const giveMatch = action.search(/(?:交给|(?<!选择)给)[^()]*\(\d+\)/);
	const rescueMatch = action.search(/救[^()]*\(\d+\)/);
	const idx =
		explicit >= 0
			? explicit
			: against >= 0
				? against
				: withMatch >= 0
					? withMatch
					: giveMatch >= 0
						? giveMatch
						: rescueMatch;
	if (idx < 0) return seats;
	const tail = action.slice(idx);
	for (const m of tail.matchAll(/\((\d+)\)/g)) {
		const seat = parseInt(m[1], 10);
		if (Number.isFinite(seat) && !seats.includes(seat)) seats.push(seat);
	}
	return seats;
}

const PHASE_ORDER = ["phaseZhunbei", "phaseJudge", "phaseDraw", "phaseUse", "phaseDiscard", "phaseJieshu"];
const PHASE_MAP: Record<string, string> = {
	回合开始: "phaseZhunbei",
	判定: "phaseJudge",
	摸牌: "phaseDraw",
	出牌: "phaseUse",
	弃牌: "phaseDiscard",
	回合结束: "phaseJieshu",
};

export interface TurnPlan {
	seat: number;
	phases: string[];
}

function addPhase(turn: TurnPlan, phase: string): void {
	if (!turn.phases.includes(phase)) turn.phases.push(phase);
}

/**
 * 从事件序列推导「回合」：每个回合只跑用例里出现过的阶段。
 * 这样用例不需要额外写摸牌/弃牌阶段时，也不会因为摸牌导致手牌数对不上。
 */
export function computeTurns(lines: EventLine[]): TurnPlan[] {
	const turns: TurnPlan[] = [];
	let current: TurnPlan | null = null;
	for (const line of lines) {
		const { seat, phase, action, raw } = line;
		const transient = !phase || ["回合外", "濒死", "额外出牌"].includes(phase);
		if (!transient && seat && (!current || current.seat !== seat)) {
			current = { seat, phases: [] };
			turns.push(current);
		}
		if (current) {
			const mapped = PHASE_MAP[phase];
			if (mapped) addPhase(current, mapped);
			// 文本里隐含的阶段（无 [阶段] 标注或跨角色）
			const discardMatch = raw.match(/\(?(\d+)\)?[^()]*进入弃牌阶段/);
			if (discardMatch) {
				const s2 = parseInt(discardMatch[1], 10);
				const turn = turns.find(t => t.seat === s2) || current;
				if (turn) addPhase(turn, "phaseDiscard");
			}
			if (/跳过\[?出牌\]?/.test(action) && seat === current.seat) addPhase(current, "phaseUse");
		}
	}
	for (const turn of turns) {
		turn.phases = PHASE_ORDER.filter(p => turn.phases.includes(p));
	}
	return turns;
}

/** 兼容旧接口：只返回座位顺序 */
export function computeActors(lines: EventLine[]): number[] {
	return computeTurns(lines).map(t => t.seat);
}

/** 把事件序列翻译为操作队列 */
export function buildOps(lines: EventLine[]): Op[] {
	const ops: Op[] = [];
	for (const line of lines) {
		const { seat, phase, action } = line;
		if (!action) continue;
		let outOfTurn = /回合外|濒死/.test(phase);

		// 「将 X 当 Y」的后续转化牌（如玉碎的第二张杀）
		const viewOnly = action.match(/^将\{([^}]+)\}.*?当\{?([^}当（(指]{1,4})\}?/);
		if (viewOnly) {
			const cardToken = viewOnly[1].trim();
			const asName = parseCardToken(viewOnly[2].trim()).name;
			const actor = game.players.find((p: any) => seatOf(p) === seat) || game.dead.find((p: any) => seatOf(p) === seat);
			const skills = actor ? actor.getSkills().filter((s: string) => String(s).startsWith("ww2_")) : [];
			const skill = skills.find((s: string) => {
				const va = (lib.skill as any)[s]?.viewAs;
				return va && (typeof va === "string" ? va : va.name) === asName;
			});
			if (skill) {
				ops.push({ kind: "use", seat, skill, cards: [cardToken], targets: extractTargets(action), raw: line.raw });
			}
			continue;
		}

		// 使用 / 打出 / 视为
		const useMatch = action.match(/^使用\{([^}]+)\}/);
		const respondMatch = action.match(/打出\{([^}]+)\}/);
		const passivePass = /不打出|无\{[^}]+\}可出|不可打出|无法打出|选择不出|不出闪|不出杀|不弃牌/.test(action);

		const triggerMatch = action.match(/触发\{([^}]+)\}/);
		if (passivePass) {
			ops.push({ kind: "pass", seat, raw: line.raw });
		} else if (triggerMatch) {
			// 可选触发技：默认发动（锁定技/强制技不询问）
			const skill = resolveSkill(triggerMatch[1]);
			const info: any = skill ? (lib.skill as any)[skill] : null;
			if (skill && info && !info.locked && !info.forced) {
				ops.push({ kind: "accept", seat, raw: line.raw });
			}
			// 主公技：先由主公确认是否发动
			if (skill && info?.zhuSkill) {
				const owner = game.players.find((p: any) => p.hasSkill && p.hasSkill(skill));
				if (owner && seatOf(owner) !== seat) {
					ops.push({ kind: "accept", seat: seatOf(owner), raw: line.raw });
				}
			}
			// 触发链中选择手牌：选择{...}
			const triggerCards = bracedContent(action, "选择").flatMap(splitCardList);
			if (triggerCards.length) ops.push({ kind: "cards", seat, cards: triggerCards, raw: line.raw });
			// 触发链中选择给出的手牌：选择给{...}
			const triggerGive = action.match(/选择给\{([^}]+)\}/);
			if (triggerGive) ops.push({ kind: "cards", seat, cards: splitCardList(triggerGive[1]), raw: line.raw });
			// 触发费用：弃{...}
			const triggerCosts = bracedContent(action, "弃").flatMap(splitCardList);
			if (triggerCosts.length) ops.push({ kind: "discard", seat, cards: triggerCosts, raw: line.raw });
			// 触发链中会询问其他座位（由 X 承受 / 令 X / 对 X）
			for (const m of action.matchAll(/(?:由|令|对)([^()、,，]{1,8})\((\d+)\)/g)) {
				const otherSeat = parseInt(m[2], 10);
				if (otherSeat && otherSeat !== seat) ops.push({ kind: "accept", seat: otherSeat, raw: line.raw });
			}
			// 触发后由发动者选择目标（指定 X(n)）
			if (/指定/.test(action)) {
				const targets = extractTargets(action);
				if (targets.length) ops.push({ kind: "target", seat, targets, raw: line.raw });
			}
			// 「交给 X(n) 一张手牌」：是发动者选择目标，不是 X 接受
			const giveTarget = action.match(/交给([^()、,，]{1,8})\((\d+)\)/);
			if (giveTarget) {
				const otherSeat = parseInt(giveTarget[2], 10);
				if (otherSeat) ops.push({ kind: "target", seat, targets: [otherSeat], raw: line.raw });
			}
		} else if (useMatch || respondMatch) {
			const token = (useMatch || respondMatch)![1].trim();
			const skill = resolveSkill(token);
			const asCard = isCardName(parseCardToken(token).name || "");
			// 无懈可击/看破类：即使写在「判定」阶段，也是响应而非主动使用
			const isWuxie =
				!!(skill && (lib.skill as any)[skill]?.viewAs?.name === "wuxie") ||
				!!(asCard && parseCardToken(token).name === "wuxie") ||
				/抵消/.test(action);
			if (isWuxie) outOfTurn = true;
			const targets = extractTargets(action);
			const costs = bracedContent(action, "弃").flatMap(splitCardList);
			const viewCards = bracedContent(action, "将").flatMap(splitCardList);
			const info: any = skill ? (lib.skill as any)[skill] : null;
			const cardInfo: any = asCard ? get.info(parseCardToken(token).name) : null;
			const effectiveInfo: any = info || cardInfo;
			const needsCost = !!(info && (info.filterCard || info.viewAs || info.viewAsFilter));

			if (skill && isActiveSkill(skill) && !outOfTurn) {
				const op: Op = { kind: "use", seat, skill, card: token, targets, raw: line.raw };
				if (needsCost) op.cards = costs.length ? costs : viewCards;
				ops.push(op);
				// 无 filterTarget 的技能由 content 自己 chooseTarget（如 恐怖）
				if (!info?.filterTarget && targets.length) {
					ops.push({ kind: "target", seat, targets, raw: line.raw });
				}
				// 双目标牌（如友军攻击）：主目标 1 个，第二个目标由 chooseTarget 补选
				if (!skill && targets.length > 1) {
					op.targets = [targets[0]];
					ops.push({ kind: "target", seat, targets: [targets[1]], raw: line.raw });
				}
				// 非 viewAs 技能的弃牌费用（如 煽动：选两张手牌弃置）
				if (!needsCost && costs.length && !action.includes("→")) {
					ops.push({ kind: "discard", seat, cards: costs, raw: line.raw });
				}
				// 技能内部选择手牌（如 恐怖）
				const chooseCards = action.match(/选择(?:手牌|给)\{([^}]+)\}/);
				if (chooseCards) {
					ops.push({ kind: "cards", seat, cards: splitCardList(chooseCards[1]), raw: line.raw });
				}
				// 技能内部的选择（如 狂妄：选会战 → 弃两张 → 指定目标）
				const choose = action.match(/选([^→\s]{1,20})/);
				if (choose && choose[1] && !chooseCards) {
					ops.push({ kind: "control", seat, control: choose[1].trim(), raw: line.raw });
					if (costs.length) ops.push({ kind: "cards", seat, cards: costs, raw: line.raw });
					if (targets.length) ops.push({ kind: "target", seat, targets, raw: line.raw });
				}
			} else if (skill) {
				const needsAccept = !outOfTurn && !info?.enable && (typeof info?.cost === "function" || (costs.length > 0 && /判定/.test(phase)));
				if (needsAccept) {
					ops.push({ kind: "accept", seat, raw: line.raw });
					if (costs.length) ops.push({ kind: "discard", seat, cards: costs, raw: line.raw });
					if (targets.length) ops.push({ kind: "target", seat, targets, raw: line.raw });
				} else if (outOfTurn && (info?.enable || info?.viewAs || info?.viewAsFilter)) {
					// 回合外响应型技能（死守/坚毅等）：将牌当闪/无懈可击打出
					const op: Op = { kind: "respond", seat, skill, card: token, targets, raw: line.raw };
					if (needsCost) op.cards = viewCards.length ? viewCards : costs;
					ops.push(op);
				} else {
					// 触发型技能（如 清洗）：费用弃牌 + 目标选择分步询问
					if (costs.length) ops.push({ kind: "discard", seat, cards: costs, raw: line.raw });
					if (targets.length) ops.push({ kind: "target", seat, targets, raw: line.raw });
				}
			} else if (asCard) {
				const cardName = parseCardToken(token).name;
				// 【杀】的多目标直接传给 useCard；其它双目标牌仍走 chooseTarget 补选
				const useTargets = targets.length > 1 && cardName !== "sha" ? [targets[0]] : targets;
				ops.push({ kind: outOfTurn ? "respond" : "use", seat, card: token, targets: useTargets, raw: line.raw });
				if (targets.length > 1 && cardName !== "sha") ops.push({ kind: "target", seat, targets: [targets[1]], raw: line.raw });
			}
		} else if (/^将\{[^}]+\}.*当/.test(action)) {
			// 「将 X 当 Y」的后续转化牌（如玉碎的第二张杀）
			const view = action.match(/^将\{([^}]+)\}.*?当\{?([^}当（(指]{1,4})\}?/);
			if (view) {
				const cardToken = view[1].trim();
				const asName = parseCardToken(view[2].trim()).name;
				const actor = game.players.find((p: any) => seatOf(p) === seat) || game.dead.find((p: any) => seatOf(p) === seat);
				const skills = actor ? actor.getSkills().filter((s: string) => String(s).startsWith("ww2_")) : [];
				const skill = skills.find((s: string) => {
					const va = (lib.skill as any)[s]?.viewAs;
					return va && (typeof va === "string" ? va : va.name) === asName;
				});
				if (skill) {
					ops.push({ kind: "use", seat, skill, cards: [cardToken], targets: extractTargets(action), raw: line.raw });
				}
			}
		} else {
			const discardCosts = bracedContent(action, "弃").flatMap(splitCardList);
			const confirm = /^确认/.test(action) || /确认弃/.test(action);
			const judgeResult = action.match(/指定(?:判定)?结果\{([♠♥♣♦])\}/);
			const guess = action.match(/猜\{([♠♥♣♦])\}/);
			const choose = action.match(/^选择([^→\s]{1,20})/);
			const give = action.match(/选择给\{([^}]+)\}给/);
			if (confirm) {
				ops.push({ kind: "bool", seat, value: true, raw: line.raw });
			} else if (judgeResult || guess) {
				const token = (judgeResult || guess)[1];
				const suits = ["spade", "heart", "club", "diamond"];
				const idx = suits.findIndex(s => s === ({ "♠": "spade", "♥": "heart", "♣": "club", "♦": "diamond" } as any)[token]);
				ops.push({ kind: "control", seat, control: String(idx), event: "chooseControl", raw: line.raw });
			} else if (give) {
				ops.push({ kind: "cards", seat, cards: splitCardList(give[1]), raw: line.raw });
				const targets = extractTargets(action);
				if (targets.length) ops.push({ kind: "target", seat, targets, raw: line.raw });
			} else if (choose) {
				ops.push({ kind: "control", seat, control: choose[1].trim(), raw: line.raw });
			} else if (discardCosts.length) {
				ops.push({ kind: "discard", seat, cards: discardCosts, raw: line.raw });
				const targets = extractTargets(action);
				if (targets.length) ops.push({ kind: "target", seat, targets, raw: line.raw });
			} else {
				// 纯「指定 X(n) 翻面/交换」之类的后续目标选择
				const targets = extractTargets(action);
				if (targets.length) ops.push({ kind: "target", seat, targets, raw: line.raw });
				// 「给出/交出 {牌}」：需要该座位确认（如友邦）
				else if (/给出|交出/.test(action)) ops.push({ kind: "accept", seat, raw: line.raw });
			}
		}
	}
	return ops;
}

function isCharacterName(name: string): boolean {
	for (const id of Object.keys(lib.character || {})) {
		if (String(id).startsWith("ww2_") && (lib.translate as any)?.[id] === name) return true;
	}
	return false;
}

function eventMatches(expected: any, actual: TraceEvent): boolean {
	if (!actual) return false;
	// 全局/主公技的日志归属可能记在技能拥有者而不是当前出牌者
	const globalSkill =
		!!expected.skill && !!((lib.skill as any)[expected.skill]?.trigger?.global || (lib.skill as any)[expected.skill]?.zhuSkill);
	if (expected.seat !== actual.seat && !(globalSkill && expected.skill === actual.skill)) return false;
	if (expected.type === "respond") {
		// 引擎里「打出」可能表现为 respond 事件，也可能表现为一次 useCard（响应牌）
		if (actual.type !== "respond" && actual.type !== "useCard") return false;
	} else if (expected.type === "gain") {
		// 击杀奖励用 player.draw(2)，在引擎里是 draw 而不是 gain
		if (actual.type !== "gain" && actual.type !== "draw") return false;
	} else if (expected.type && expected.type !== actual.type) {
		return false;
	}
	if (expected.skill) {
		const norm = (x: string) => String(x || "").replace(/^ww2_/, "");
		if (norm(expected.skill) !== norm(actual.skill || "")) return false;
	}
	if (expected.cardName) {
		const en = parseCardToken(expected.cardName).name || expected.cardName;
		const an = parseCardToken(actual.cardName || "").name || actual.cardName;
		if (en !== an) return false;
		if (expected.spec?.hasSuit && actual.suit !== expected.spec.suit) return false;
		if (expected.spec?.hasNumber && actual.number !== expected.spec.number) return false;
	}
	if (expected.num != null && actual.num !== expected.num) return false;
	if (expected.targets && expected.targets.length) {
		if (!actual.targets) return false;
		if (!expected.targets.every((t: number) => actual.targets!.includes(t))) {
			// 双目标牌（友军攻击）：第二个目标在 useCard 之后才由 chooseTarget 补选
			const firstOnly = expected.type === "useCard" && expected.targets.length > 1 && actual.targets.length >= 1 && actual.targets[0] === expected.targets[0];
			if (!firstOnly) return false;
		}
	}
	return true;
}

/** 解析期望事件为可匹配结构（无法匹配的被动事件返回 null） */
function parseExpected(line: EventLine): any | null {
	const { seat, action, phase } = line;
	if (!action || !seat) return null;
	// 「不可打出」「无杀可出」等是描述性事件，不产生引擎日志
	if (/不打出|无\{[^}]+\}可出|不可打出|无法打出|选择不出|不出闪|不出杀|不能使用|判定区获得|获得\{[^}]+\}标记|→\s*无效|不可指定|不受影响/.test(action)) return null;
	const outOfTurn = /回合外|濒死/.test(phase);
	if (action.includes("阵亡")) return { type: "die", seat };
	// 伤害：可能是「受到{n}伤」，也可能写成「隆美尔(4)受到{n}伤」
	const dmgTarget = action.match(/([^()（）]{1,12})\((\d+)\)受到\{(\d+)\}伤/);
	if (dmgTarget) return { type: "damage", seat: parseInt(dmgTarget[2], 10), num: parseInt(dmgTarget[3], 10) };
	// 「使用{杀}对X(n)造成{n}伤」描述的是使用牌，不单独要求伤害事件
	const dmgBy = action.match(/对([^()（）]{1,12})\((\d+)\)造成\{(\d+)\}伤/);
	if (dmgBy && !/^(?:使用|视为)/.test(action)) return { type: "damage", seat: parseInt(dmgBy[2], 10), num: parseInt(dmgBy[3], 10) };
	if (action.includes("受到{")) {
		const n = action.match(/受到\{(\d+)\}伤/);
		return { type: "damage", seat, num: n ? parseInt(n[1], 10) : undefined };
	}
	if (action.includes("判定{")) {
		const m = action.match(/判定\{([^}]+)\}/);
		const spec = m ? parseCardToken(m[1]) : null;
		return { type: "judge", seat, cardName: spec?.name, spec };
	}
	if (action.includes("获得{")) {
		const m = action.match(/获得\{(\d+)\}张牌/);
		return { type: "gain", seat, num: m ? parseInt(m[1], 10) : undefined };
	}
	if (/^打出\{/.test(action)) {
		const m = action.match(/打出\{([^}]+)\}/);
		const spec = m ? parseCardToken(m[1]) : null;
		return { type: "respond", seat, cardName: spec?.name, spec };
	}
	if (action.includes("触发{")) {
		const m = action.match(/触发\{([^}]+)\}/);
		const skill = m ? resolveSkill(m[1]) : undefined;
		if (skill) return { type: "skill", seat, skill };
		return null;
	}
	const use = action.match(/^(?:使用|视为对[^)}]*使用)\{([^}]+)\}/) || action.match(/使用\{([^}]+)\}/);
	if (use) {
		const token = use[1].trim();
		const skill = resolveSkill(token);
		if (skill) return { type: "skill", seat, skill };
		const spec = parseCardToken(token);
		if (spec.name)
			return {
				type: "useCard",
				seat,
				cardName: spec.name,
				spec,
				targets: extractTargets(action),
			};
	}
	// 无法匹配的被动/描述性事件
	return null;
}

function now(): number {
	return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function waitMs(ms: number): Promise<void> {
	return new Promise(resolve => setTimeout(resolve, ms));
}

export interface RunOptions {
	timeoutMs?: number;
}

/** 执行一条用例（在页面内调用） */
export async function runCase(caseData: any, options: RunOptions = {}): Promise<CaseResult> {
	const start = now();
	const id = caseData?.id || "unknown";
	const result: CaseResult = {
		id,
		pass: false,
		actors: [],
		ops: 0,
		unusedOps: [],
		missing: [],
		eventsOk: false,
		stateOk: false,
		stateDiffs: [],
		actualEvents: [],
		driverLog: [],
		durationMs: 0,
	};
	if (running) {
		result.error = "已有用例正在执行";
		return result;
	}
	running = true;
	try {
		const eventLines = (caseData?.events || []).map(parseEventLine).filter(Boolean) as EventLine[];
		// 可选 ops：用于「实际事件被技能改写」的用例，驱动操作与实际 trace 分开。
		const opLines = (caseData?.ops || caseData?.events || []).map(parseEventLine).filter(Boolean) as EventLine[];
		const turns = computeTurns(eventLines);
		const initialParsed = parseStateLines(caseData?.initial || []);
		const dyingSeats = [...initialParsed.players.values()].filter(p => p.dying || (p.hp != null && p.hp <= 0)).map(p => p.seat);
		const actors = turns.map(t => t.seat);
		const ops = buildOps(opLines);
		result.actors = actors;
		result.ops = ops.length;

		// 1. 注入初始状态
		await applyInitialState(caseData);
		const initDebug = {
			parsed: [...parseStateLines(caseData?.initial || []).players.values()].map(p => ({ seat: p.seat, hand: p.hand, equip: p.equip, judge: p.judge })),
			hands: game.players.concat(game.dead || []).map((p: any) => ({ seat: seatOf(p), name: p.name, hand: p.getCards("h").map(formatCard) })),
		};
		clearTrace();
		attachTrace();

		// 2. 计划与驱动
		const gate: any = (_status as any).ww2TestGate;
		if (!gate) throw new Error("测试门未就绪（ww2kill_test.executor 未开启？）");
		const doneDeferred: any = Promise.withResolvers ? (Promise as any).withResolvers() : (() => {
			let resolve: any;
			const promise = new Promise(r => (resolve = r));
			return { promise, resolve };
		})();
		(_status as any).ww2TestPlan = { actors, turns, dying: dyingSeats };
		(_status as any).ww2TestDone = doneDeferred;
		activeRun = { done: doneDeferred.promise, resolve: doneDeferred.resolve };

		installDriver(ops);
		setOps(ops);

		// 3. 放行模式循环
		gate.resolve();

		const timeoutMs = options.timeoutMs ?? 45000;
		const timeout = waitMs(timeoutMs).then(() => "timeout");
		const outcome = await Promise.race([doneDeferred.promise.then(() => "done"), timeout]);
		await waitMs(300);

		// 4. 比对
		const trace = getTrace();
		result.actualEvents = trace.map(traceEventText);
		// 用例事件顺序是「人读顺序」，与引擎实际结算顺序（如 AOE 逆序）不一定一致；
		// 因此做「一对一匹配」：每条期望事件在未使用的实际事件里找一条。
		const used = new Set<number>();
		for (const line of eventLines) {
			const expected = parseExpected(line);
			if (!expected) continue;
			let found = -1;
			for (let i = 0; i < trace.length; i++) {
				if (used.has(i)) continue;
				if (eventMatches(expected, trace[i])) {
					found = i;
					break;
				}
			}
			if (found < 0) {
				result.missing.push(line.raw);
			} else {
				used.add(found);
			}
		}
		result.eventsOk = result.missing.length === 0;

		const snapshot = snapshotState();
		const stateAssert = assertFinalState(caseData, snapshot);
		result.stateOk = stateAssert.ok;
		result.stateDiffs = stateAssert.diffs;

		result.unusedOps = getOps()
			.filter(op => !op.consumed)
			.map(op => `${op.kind}:${op.card || op.skill || op.control || (op.cards || []).join(",") || (op.targets || []).join(",")} ← ${op.raw}`);
		result.driverLog = getDriverLog();
		result.debug = {
			init: initDebug,
			rawOps: ops.map((o: any) => ({ kind: o.kind, card: o.card, skill: o.skill, targets: o.targets })),
			parsedLines: eventLines.map(l => ({ actor: l.actor, seat: l.seat, phase: l.phase, action: l.action })),
			turns,
			traceLen: trace.length,
			traceSkill: !!(lib.skill as any).ww2_trace,
			traceOwners: game.players.filter((p: any) => p.hasSkill && p.hasSkill("ww2_trace")).map((p: any) => p.name),
			players: game.players.map((p: any) => ({
				name: p.name,
				seat: seatOf(p),
				hp: p.hp,
				maxHp: p.maxHp,
				zhu: !!p.isZhu,
				judge: p.getCards("j").map((c: any) => (lib.translate as any)?.[c.name] || c.name),
			})),
			plan: actors,
		};

		if (outcome === "timeout") {
			result.error = `执行超时（${timeoutMs}ms）：游戏未在计划回合后结束`;
		}
		result.xfail = caseData?.xfail;
		result.pass = result.eventsOk && result.stateOk && !result.error;
		result.durationMs = Math.round(now() - start);
		return result;
	} catch (e: any) {
		result.error = String(e?.stack || e?.message || e);
		result.durationMs = Math.round(now() - start);
		try {
			result.actualEvents = getTrace().map(traceEventText);
		} catch (err) {}
		return result;
	} finally {
		try {
			uninstallDriver();
		} catch (e) {}
		try {
			detachTrace();
		} catch (e) {}
		(_status as any).ww2TestPlan = null;
		(_status as any).ww2TestDone = null;
		activeRun = null;
		running = false;
	}
}

export function testReady(): boolean {
	return !!(_status as any).ww2TestReady;
}

export function installTestApi(): void {
	if (typeof window === "undefined") return;
	(window as any).__ww2Test = {
		ready: testReady,
		run: runCase,
		parseEventLine,
		computeActors,
		computeTurns,
		buildOps,
		snapshot: snapshotState,
		trace: getTrace,
		driverLog: getDriverLog,
	};
}
