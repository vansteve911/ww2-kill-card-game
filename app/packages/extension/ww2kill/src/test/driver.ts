/**
 * 操作注入：以「模拟玩家点击」的方式回答引擎的 choose* 事件。
 *
 * 执行器把用例里的事件序列翻译成操作队列（Op），本模块在每次 game.pause()
 * 后检查当前 choose 事件，按「座位 + 事件类型」匹配下一条 Op 并执行：
 *  - 选牌 / 选目标：放入 ui.selected，然后 ui.click.ok()
 *  - 选择项（chooseControl）：写入 event.result 后 game.resume()
 *  - 放弃：ui.click.cancel()
 *
 * 未匹配到 Op 时使用保守默认值（能放弃就放弃、强制弃牌则随便弃）。
 */
import { game, get, lib, ui, _status } from "noname";
import { findPlayerCard, parseCardToken, playerBySeat, seatOf } from "./setup.js";
import { formatCard } from "./cards.js";

export type OpKind = "use" | "respond" | "pass" | "control" | "bool" | "cards" | "target" | "discard" | "accept";

export interface Op {
	kind: OpKind;
	seat: number;
	/** 牌（用例写法）或技能短 id */
	card?: string;
	/** 解析后的技能 id */
	skill?: string;
	/** 目标座位 */
	targets?: number[];
	/** 需要一并选中的牌（技能费用 / viewAs 素材） */
	cards?: string[];
	control?: string;
	value?: boolean;
	/** 限制匹配的事件名 */
	event?: string;
	raw?: string;
	consumed?: boolean;
}

export interface DriverLogEntry {
	time: number;
	event: string;
	player: string;
	seat: number;
	op?: string;
	action: string;
}

let active = false;
let ops: Op[] = [];
let logs: DriverLogEntry[] = [];
let pauseSeq = 0;
let answeredSeq = -1;
let pollTimer: any = null;
let origIsMine: any = null;
let origPause: any = null;

const CHOICE_NAMES = new Set([
	"chooseControl",
	"chooseBool",
	"chooseCard",
	"chooseCards",
	"chooseTarget",
	"chooseToUse",
	"chooseToRespond",
	"chooseToDiscard",
	"chooseToGive",
	"chooseToPlay",
	"chooseCardTarget",
	"choosePlayerCard",
	"discardPlayerCard",
	"gainPlayerCard",
	"chooseButton",
	"chooseToMove",
	"chooseToCompare",
	"chooseToPindian",
	"chooseDrawRecover",
	"chooseToGain",
	"chooseToLoseHp",
]);

function log(entry: Omit<DriverLogEntry, "time">): void {
	logs.push({ time: Date.now(), ...entry });
	if (logs.length > 500) logs.splice(0, logs.length - 500);
}

export function getDriverLog(): DriverLogEntry[] {
	return logs;
}

export function setOps(list: Op[]): void {
	ops = list.map(op => ({ ...op, consumed: false }));
}

export function getOps(): Op[] {
	return ops;
}

function isChoiceEvent(ev: any): boolean {
	if (!ev || !ev.player) return false;
	if (CHOICE_NAMES.has(ev.name)) return true;
	if (ev.filterCard && ev.player) return true;
	if (ev.filterTarget && ev.player) return true;
	if (ev.controls && ev.controls.length) return true;
	if (ev.filterButton && ev.player) return true;
	return false;
}

function responseAllows(op: Op, ev: any): boolean {
	if (!ev.filterCard) return true;
	const player = ev.player;
	let card: any;
	if (op.card) card = findPlayerCard(player, op.card, "he");
	if (!card && op.skill) {
		const va = (get.info(op.skill) || {}).viewAs;
		if (va) card = { name: typeof va === "string" ? va : va.name };
	}
	if (!card) return true;
	try {
		return !!ev.filterCard(card, player, ev);
	} catch (e) {
		return true;
	}
}

function compatible(op: Op, ev: any): boolean {
	if (op.consumed) return false;
	if (op.seat !== seatOf(ev.player)) return false;
	switch (op.kind) {
		case "use":
			// 只匹配真正的出牌阶段使用；响应型 chooseToUse（respondShan/respondSha/wuxie）不匹配
			return ev.name === "chooseToUse" && ev.type === "phase";
		case "respond":
			// 不要用「闪/杀」的响应操作去回答别的响应事件（例如无懈的 chooseToUse）
			if (ev.name === "chooseToRespond" && !responseAllows(op, ev)) return false;
			return ev.name === "chooseToRespond" || (ev.name === "chooseToUse" && ev.type !== "phase");
		case "pass":
			return ev.name === "chooseToUse" || ev.name === "chooseToRespond" || ev.name === "chooseCard" || ev.name === "chooseTarget" || ev.name === "chooseToDiscard";
		case "control":
			return ev.name === "chooseControl" && (!op.event || op.event === ev.name);
		case "bool":
			return ev.name === "chooseBool" && (!op.event || op.event === ev.name);
		case "cards":
			return ev.name === "chooseCard" || ev.name === "chooseToGive";
		case "discard":
			return ev.name === "chooseToDiscard";
		case "target":
			return ev.name === "chooseTarget" || ev.name === "chooseCardTarget";
		case "accept":
			return ev.name === "chooseBool" || ev.name === "chooseControl";
	}
	return false;
}

function takeOp(ev: any): Op | undefined {
	// 同类操作按队列顺序消费；不同类型可跳过（例如 清洗 的费用选择在 使用锦囊 之后才出现）
	for (const op of ops) {
		if (!op.consumed && compatible(op, ev)) {
			op.consumed = true;
			return op;
		}
	}
	return undefined;
}

function selectCard(card: any): void {
	if (!card) return;
	card.classList.add("selected");
	if (!ui.selected.cards.includes(card)) ui.selected.cards.add(card);
}

function selectTarget(target: any): void {
	if (!target) return;
	target.classList.add("selected");
	if (!ui.selected.targets.includes(target)) ui.selected.targets.add(target);
}

function finishResult(event: any, result: any): void {
	event.result = result;
	try {
		game.uncheck();
	} catch (e) {}
	game.resume();
}

function buildSkillResult(event: any, skill: string, cards: any[], targets: any[]): any {
	const info: any = get.info(skill) || {};
	const result: any = { bool: true, confirm: "ok", skill, cards, targets, buttons: [], links: [] };
	if (info.viewAs) {
		let viewedAs = typeof info.viewAs === "function" ? info.viewAs(cards, event.player) : info.viewAs;
		if (viewedAs) {
			if (typeof viewedAs === "string") viewedAs = { name: viewedAs };
			result.card = get.autoViewAs(viewedAs);
			if (result.card && cards.length === 1) {
				if (!result.card.suit) result.card.suit = get.suit(cards[0]);
				if (!result.card.number) result.card.number = get.number(cards[0]);
			}
		}
	}
	return result;
}

function applySkill(event: any, op: Op): string {
	const player = event.player;
	const skill = op.skill as string;
	const cards: any[] = [];
	for (const tok of op.cards || []) {
		const card = findPlayerCard(player, tok, "he");
		if (card) cards.push(card);
		else console.warn("技能费用牌不在手中", tok);
	}
	// viewAs 技能未显式写「将 X 当 Y」时：优先用同名手牌，否则按技能要求补足张数
	const info: any = get.info(skill) || {};
	if (info.viewAs) {
		const viewName = typeof info.viewAs === "object" ? info.viewAs.name : undefined;
		const hand = player.getCards("h");
		const need = typeof info.selectCard === "number" ? info.selectCard : Array.isArray(info.selectCard) ? info.selectCard[0] || 1 : 1;
		if (cards.length === 0) {
			const cand = (viewName && hand.find((c: any) => c.name === viewName)) || hand.find((c: any) => !info.filterCard || info.filterCard(c, player)) || hand[0];
			if (cand) cards.push(cand);
		}
		if (cards.length < need) {
			const first = cards[0];
			// 同花色优先（百团/红桃等要求配对）
			for (const c of hand) {
				if (cards.length >= need) break;
				if (cards.includes(c)) continue;
				if (first && get.suit(c) !== get.suit(first)) continue;
				if (info.filterCard && !info.filterCard(c, player)) continue;
				cards.push(c);
			}
			for (const c of hand) {
				if (cards.length >= need) break;
				if (cards.includes(c)) continue;
				if (info.filterCard && !info.filterCard(c, player)) continue;
				cards.push(c);
			}
		}
	}
	const targets: any[] = [];
	for (const seat of op.targets || []) {
		const target = playerBySeat(seat);
		if (target) targets.push(target);
	}
	const info2: any = get.info(skill) || {};
	if (!targets.length && info2.viewAs) {
		const viewName = typeof info2.viewAs === "object" ? info2.viewAs.name : undefined;
		const cardInfo: any = viewName ? get.info({ name: viewName }) || {} : {};
		const select = get.select(cardInfo.selectTarget);
		if (cardInfo.multitarget || cardInfo.selectTarget === -1 || select[1] < 0) {
			for (const t of game.players) {
				if (!t.isAlive()) continue;
				try {
					if (lib.filter.targetEnabled && !lib.filter.targetEnabled({ name: viewName }, player, t)) continue;
					if (!cardInfo.filterTarget || cardInfo.filterTarget({ name: viewName }, player, t)) targets.push(t);
				} catch (e) {
					targets.push(t);
				}
			}
		}
	}
	const result = buildSkillResult(event, skill, cards, targets);
	finishResult(event, result);
	return `useSkill ${skill} (cards=${cards.length} targets=${targets.length} viewAs=${!!result.card})`;
}

function applyUse(event: any, op: Op): string {
	const player = event.player;
	if (op.skill) return applySkill(event, op);

	const card = findPlayerCard(player, op.card || "", "he");
	if (!card) {
		finishCancel();
		return `useCard ${op.card} 未找到（手牌：${player.getCards("h").map(formatCard).join(",") || "空"}）`;
	}
	const targets: any[] = [];
	for (const seat of op.targets || []) {
		const target = playerBySeat(seat);
		if (!target) continue;
		// 尊重 targetEnabled（不作为目标的技能/装备）
		try {
			if (lib.filter.targetEnabled && !lib.filter.targetEnabled(card, player, target)) continue;
		} catch (e) {}
		targets.push(target);
	}
	// AOE 牌（selectTarget -1 / multitarget）未显式写目标时，自动补全所有合法目标
	try {
		const info: any = get.info(card) || {};
		const select = get.select(info.selectTarget);
		if (!targets.length && (info.multitarget || info.selectTarget === -1 || select[1] < 0)) {
			for (const t of game.players) {
				if (!t.isAlive()) continue;
				try {
					if (lib.filter.targetEnabled && !lib.filter.targetEnabled(card, player, t)) continue;
					if (!info.filterTarget || info.filterTarget(card, player, t)) targets.push(t);
				} catch (e) {
					targets.push(t);
				}
			}
		}
	} catch (e) {}
	const result: any = { bool: true, confirm: "ok", cards: [card], targets, buttons: [], links: [] };
	result.card = get.autoViewAs(card);
	try {
		const info = get.info(card) || {};
		if ((info.filterAddedTarget || info.complexTarget) && targets.length > 1) {
			result.addedTarget = targets[1];
		}
	} catch (e) {}
	finishResult(event, result);
	return `useCard ${op.card} type=${event.type || "-"} parent=${event.parent && event.parent.name}`;
}

function applyRespond(event: any, op: Op): string {
	const player = event.player;
	if (op.skill) return applySkill(event, op);
	const card = findPlayerCard(player, op.card || "", "he");
	if (!card) {
		finishCancel();
		return `respond ${op.card} 未找到`;
	}
	const targets: any[] = [];
	for (const seat of op.targets || []) {
		const target = playerBySeat(seat);
		if (target) targets.push(target);
	}
	const result: any = { bool: true, confirm: "ok", cards: [card], targets, buttons: [], links: [] };
	result.card = get.autoViewAs(card);
	finishResult(event, result);
	return `respond ${op.card}`;
}

function applyControl(event: any, op: Op): string {
	const controls: string[] = (event.controls || []).map((c: any) => String(c));
	let value: string | undefined;
	if (op.control != null) {
		if (/^\d+$/.test(op.control)) {
			value = controls[parseInt(op.control, 10)];
		} else {
			value = controls.find(c => c === op.control);
			if (!value) value = controls.find(c => c.includes(op.control!));
		}
	}
	if (!value) {
		value = controls.find(c => c !== "cancel2") || controls[0];
	}
	event.result = { control: value, bool: true };
	try {
		_status.imchoosing = false;
	} catch (e) {}
	game.resume();
	return `chooseControl ${value}`;
}

function applyBool(event: any, op: Op): string {
	event.result = { bool: !!op.value };
	try {
		_status.imchoosing = false;
	} catch (e) {}
	game.resume();
	return `chooseBool ${!!op.value}`;
}

function applyCards(event: any, op: Op): string {
	const player = event.player;
	const selected: any[] = [];
	for (const tok of op.cards || []) {
		const card = findPlayerCard(player, tok, event.position || "he");
		if (card) selected.push(card);
		else console.warn("选牌失败：", tok);
	}
	finishResult(event, { bool: true, confirm: "ok", cards: selected, targets: [], buttons: [], links: [] });
	return `chooseCard ${op.cards?.join(",")}`;
}

function applyTarget(event: any, op: Op): string {
	const selected: any[] = [];
	for (const seat of op.targets || []) {
		const target = playerBySeat(seat);
		if (target) selected.push(target);
	}
	const result: any = { bool: true, confirm: "ok", cards: [], targets: selected, buttons: [], links: [] };
	if (event.name === "chooseCardTarget" && op.cards?.length) {
		for (const tok of op.cards) {
			const card = findPlayerCard(event.player, tok, "h");
			if (card) result.cards.push(card);
		}
	}
	finishResult(event, result);
	return `chooseTarget ${op.targets?.join(",")}`;
}

function applyPass(): string {
	finishCancel();
	return "cancel";
}

function finishCancel(): void {
	ui.click.cancel();
}

function autoSelectCards(event: any, count: number): any[] {
	const position = event.position || "h";
	const cards = event.player.getCards(position).filter((card: any) => {
		try {
			return !event.filterCard || event.filterCard(card, event.player);
		} catch (e) {
			return true;
		}
	});
	return cards.slice(0, Math.max(0, count));
}

function autoSelectTargets(event: any, count: number): any[] {
	return game.players
		.filter((target: any) => {
			if (!target.isAlive()) return false;
			try {
				return !event.filterTarget || event.filterTarget(event.card, event.player, target);
			} catch (e) {
				return true;
			}
		})
		.slice(0, Math.max(0, count));
}

function defaultAnswer(event: any): string {
	const name = event.name;
	if (name === "chooseControl") {
		const controls: string[] = (event.controls || []).map((c: any) => String(c));
		const value = controls.includes("cancel2") ? "cancel2" : controls[0];
		event.result = { control: value, bool: value !== "cancel2" };
		try {
			_status.imchoosing = false;
		} catch (e) {}
		game.resume();
		return `默认 chooseControl ${value}`;
	}
	if (name === "chooseBool") {
		event.result = { bool: false };
		try {
			_status.imchoosing = false;
		} catch (e) {}
		game.resume();
		return "默认 chooseBool false";
	}
	if (name === "chooseToUse" || name === "chooseToRespond") {
		finishCancel();
		return "默认放弃出牌/响应";
	}
	if (name === "chooseButton") {
		const buttons = (event.dialog && event.dialog.buttons) || [];
		const selectable = buttons.filter((b: any) => {
			if (!b || b.classList.contains("unselectable")) return false;
			try {
				return !event.filterButton || event.filterButton(b, event.player);
			} catch (e) {
				return true;
			}
		});
		const range = get.select(event.selectButton);
		const count = Math.max(1, range[0]);
		const picked = selectable.slice(0, count);
		if (picked.length) {
			finishResult(event, {
				bool: true,
				confirm: "ok",
				buttons: picked,
				links: get.links(picked),
				cards: [],
				targets: [],
			});
			return `默认 chooseButton ${picked.length}`;
		}
		finishCancel();
		return "默认放弃 chooseButton";
	}
	if (name === "chooseTarget") {
		const range = get.select(event.selectTarget);
		if (event.forced || range[0] > 0) {
			const targets = autoSelectTargets(event, Math.max(1, range[0]));
			if (targets.length) {
				finishResult(event, { bool: true, confirm: "ok", cards: [], targets, buttons: [], links: [] });
				return `默认 chooseTarget ${targets.length}`;
			}
		}
		finishCancel();
		return "默认放弃 chooseTarget";
	}
	if (name === "chooseCard" || name === "chooseToGive") {
		const range = get.select(event.selectCard);
		// 协调/给牌类默认给出全部可选牌，便于用例复现“任意张”
		const count = name === "chooseToGive" && event.allowChooseAll ? Math.max(1, event.player.countCards("h")) : Math.max(1, range[0]);
		if (event.forced || range[0] > 0) {
			const cards = autoSelectCards(event, count);
			if (cards.length) {
				finishResult(event, { bool: true, confirm: "ok", cards, targets: [], buttons: [], links: [] });
				return `默认 chooseCard ${cards.length}`;
			}
		}
		finishCancel();
		return "默认放弃 chooseCard";
	}
	if (name === "chooseToDiscard") {
		const range = get.select(event.selectCard);
		const count = Math.max(1, range[0]);
		// 非强制弃牌默认放弃（避免自动发动可选技能）
		if (event.forced) {
			const cards = autoSelectCards(event, count);
			if (cards.length) {
				finishResult(event, { bool: true, confirm: "ok", cards, targets: [], buttons: [], links: [] });
				return `默认 chooseToDiscard ${cards.length}`;
			}
		}
		finishCancel();
		return "默认放弃 chooseToDiscard";
	}
	finishCancel();
	return "默认取消";
}

export function answerEvent(event: any): void {
	if (!active || !event) return;
	const op = takeOp(event);
	let action = "";
	try {
		if (!op) {
			action = defaultAnswer(event);
		} else if (op.kind === "use") {
			action = applyUse(event, op);
		} else if (op.kind === "respond") {
			action = applyRespond(event, op);
		} else if (op.kind === "pass") {
			action = applyPass();
		} else if (op.kind === "control") {
			action = applyControl(event, op);
		} else if (op.kind === "bool") {
			action = applyBool(event, op);
		} else if (op.kind === "cards") {
			action = applyCards(event, op);
		} else if (op.kind === "target") {
			action = applyTarget(event, op);
		} else if (op.kind === "discard") {
			action = applyCards(event, op);
		} else if (op.kind === "accept") {
			action = event.name === "chooseBool" ? applyBool(event, { ...op, value: true }) : applyControl(event, op);
		} else {
			action = defaultAnswer(event);
		}
	} catch (e: any) {
		action = `异常：${e?.message || e}`;
		console.error("ww2 driver", e);
	}
	log({
		event: event.name,
		player: get.translation(event.player),
		seat: seatOf(event.player),
		op: op ? `${op.kind}:${op.card || op.control || op.cards?.join(",") || op.targets?.join(",") || ""}` : undefined,
		action,
	});
}

function tick(seq: number): void {
	if (!active) return;
	if (seq !== pauseSeq) return;
	if (!_status.paused) return;
	const ev = (_status as any).event;
	if (!ev || !isChoiceEvent(ev)) return;
	answeredSeq = seq;
	answerEvent(ev);
}

export function installDriver(initialOps: Op[]): void {
	if (active) {
		setOps(initialOps);
		return;
	}
	active = true;
	logs = [];
	setOps(initialOps);
	pauseSeq = 0;
	answeredSeq = -1;

	const PlayerClass = (lib.element as any).Player;
	if (PlayerClass && !origIsMine) {
		origIsMine = PlayerClass.prototype.isMine;
		PlayerClass.prototype.isMine = function (this: any) {
			if (!active) return origIsMine.apply(this, arguments);
			return !!(this.storage && this.storage.ww2Controller === "human") && !(_status as any).auto && !game.notMe && !this.isMad();
		};
	}

	// 测试期给 filterTrigger 加保护：定位是哪个技能的 filter 抛错
	try {
		const filter = (lib as any).filter;
		if (filter && !filter.__ww2Wrapped) {
			const origFilterTrigger = filter.filterTrigger;
			filter.filterTrigger = function (this: any) {
				try {
					return origFilterTrigger.apply(this, arguments);
				} catch (e) {
					const skill = arguments[3];
					const event = arguments[0];
					const entry = { skill, event: event && event.name, error: String(e) };
					(game as any).__ww2FilterErrors = ((game as any).__ww2FilterErrors || []).concat(entry);
					console.error("filterTrigger 异常", entry);
					return false;
				}
			};
			filter.__ww2Wrapped = true;
		}
	} catch (e) {
		console.error("包装 filterTrigger 失败", e);
	}

	if (!origPause) {
		origPause = game.pause;
		game.pause = function (this: any) {
			const result = origPause.apply(this, arguments);
			const seq = ++pauseSeq;
			setTimeout(() => tick(seq), 0);
			return result;
		};
	}

	pollTimer = setInterval(() => {
		if (!active || !_status.paused) return;
		if (answeredSeq === pauseSeq) return;
		const ev = (_status as any).event;
		if (ev && isChoiceEvent(ev)) {
			answeredSeq = pauseSeq;
			answerEvent(ev);
		}
	}, 40);
}

export function uninstallDriver(): void {
	active = false;
	if (pollTimer) {
		clearInterval(pollTimer);
		pollTimer = null;
	}
	const PlayerClass = (lib.element as any).Player;
	if (PlayerClass && origIsMine) {
		PlayerClass.prototype.isMine = origIsMine;
		origIsMine = null;
	}
	if (origPause) {
		game.pause = origPause;
		origPause = null;
	}
}

export function driverActive(): boolean {
	return active;
}
