/**
 * 「同盟国vs轴心国」自定义模式。
 *
 * 与三国杀 3v3 类似，但行动为「交错式」：
 * 两阵营轮流行动，轮到某阵营时由主帅选一名存活且未「已行动」的武将执行整回合；
 * 该阵营所有存活武将都行动过后清除标记（不能连续行动）。
 *
 * 简化（M1，后续迭代）：
 * - 选将暂为「按阵营随机分配」，主帅优先拿到带主公技的武将；尚未实现「主帅先亮将/前锋同时亮将/主帅布阵」的完整流程。
 * - 座位固定为「轴心 N 连座 + 同盟 N 连座」。
 * - 人类固定操控 0 号位（其阵营随机）。
 */
import { lib, game, get, ui, _status } from "noname";
import { installMujianGift } from "../skills/index.js";
import { mountWaitingRoomBar, unmountWaitingRoomBar } from "../ui/waitingRoomBar.js";
import { setupGameOverConfirmControl } from "../ui/landing.js";
import { initOnlineArena } from "./onlineArena.js";
import deckData from "../data/deck.json";

export const MODE_NAME = "axisallies";
export const PER_SIDE = 3;

const AXIS_GROUPS = ["germany", "italy", "japan"];
const ALLIES_GROUPS = ["usa", "uk", "ussr", "china", "france"];

function isFactionGroup(group: string, faction: "axis" | "allies"): boolean {
	const list = faction === "axis" ? AXIS_GROUPS : ALLIES_GROUPS;
	return list.includes(group);
}

/** 该阵营的可用武将（排除 Neutral 等第三势力）。 */
function characterPool(faction: "axis" | "allies"): string[] {
	return Object.keys(lib.character).filter(id => {
		const c: any = lib.character[id];
		return c && typeof c.group === "string" && isFactionGroup(c.group, faction) && Array.isArray(c.skills);
	});
}

function hasZhuSkill(id: string): boolean {
	const c: any = lib.character[id];
	if (!c || !c.skills) return false;
	return c.skills.some((s: string) => lib.skill[s] && lib.skill[s].zhuSkill);
}

function shuffle<T>(arr: T[]): T[] {
	const a = arr.slice();
	for (let i = a.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[a[i], a[j]] = [a[j], a[i]];
	}
	return a;
}

/** 队伍建好后的会话状态。 */
interface WW2State {
	perSide: number;
	axis: any[];
	allies: any[];
	axisZhu: any;
	alliesZhu: any;
	firstFaction: "axis" | "allies";
}

function state(): WW2State {
	return (_status as any).ww2;
}

function factionOf(player: any): "axis" | "allies" | undefined {
	return player && player.storage && player.storage.ww2Faction;
}

function aliveOfSide(faction: "axis" | "allies"): any[] {
	return game.players.filter((p: any) => factionOf(p) === faction && p.isAlive());
}

function commanderOf(faction: "axis" | "allies"): any {
	const s = state();
	return faction === "axis" ? s.axisZhu : s.alliesZhu;
}

/** 胜负判定：击杀对方主帅即胜。 */
function finishTeam(win: boolean): void {
	const done = (_status as any).ww2TestDone;
	if (done) {
		try {
			done.resolve();
		} catch (e) {}
		(_status as any).ww2TestDone = null;
	}
	game.over(win);
}

function checkOver(): boolean {
	if ((_status as any).over) return true;
	const s = state();
	const axisDead = !s.axisZhu || !s.axisZhu.isAlive();
	const alliesDead = !s.alliesZhu || !s.alliesZhu.isAlive();
	if (!axisDead && !alliesDead) return false;
	const winner = axisDead ? "allies" : "axis";
	const deadSide = axisDead ? "轴心国" : "同盟国";
	game.log(`${deadSide}主帅阵亡，${winner === "axis" ? "轴心国" : "同盟国"}获胜！`);
	finishTeam(!!(game.me && factionOf(game.me) === winner));
	return true;
}

/** 标记一名武将「已行动」；若该阵营全员已行动则清除。 */
function clearActed(player: any): void {
	player.storage.ww2Acted = false;
	player.classList.remove("acted", "ww2-acted");
	const badge = player.querySelector && player.querySelector(".ww2-acted-badge");
	if (badge) badge.remove();
	try { (game as any).syncState?.(); } catch (e) {}
}

function markActed(player: any): void {
	player.storage.ww2Acted = true;
	player.classList.add("acted", "ww2-acted");
	if (player.querySelector && !player.querySelector(".ww2-acted-badge")) {
		const badge = document.createElement("div");
		badge.className = "ww2-acted-badge";
		badge.textContent = "已行动";
		player.appendChild(badge);
	}
	const team = aliveOfSide(factionOf(player)!);
	if (team.length > 0 && team.every((p: any) => p.storage.ww2Acted)) {
		for (const p of team) clearActed(p);
	}
	try { (game as any).syncState?.(); } catch (e) {}
}

/** 是否处于联机模式（房主或客机）。 */
function isOnlineGame(): boolean {
	return !!((_status as any).connectMode || (game as any).online || (game as any).onlineroom);
}

/** 是否为联机房主（运行权威引擎的真人浏览器）。 */
function isOnlineHost(): boolean {
	return !!((_status as any).connectMode && !(game as any).online && (game as any).onlineroom);
}

function ensureControl(player: any): void {
	// 联机：每个客机操作自己座位，房主不能 swapControl；仅本地热座/测试使用。
	if (isOnlineGame()) return;
	if (player && player.storage.ww2Controller === "human" && game.me !== player && player.isAlive()) {
		game.swapControl(player);
	}
}

/** 全局规则技能（p.init 会 clearSkills，必须在选将后重新挂上） */
const GLOBAL_RULE_SKILLS = ["ww2_rules", "ww2_shandian_mark", "ww2_jiu", "ww2_jiu_guard", "ww2_hetan_damage", "ww2_damage_cancel_clear", "ww2_nixi_buff", "ww2_nixi_clear", "ww2_mujian_gift", "ww2_voice_cues"];
function addGlobalRuleSkills(player: any): void {
	for (const skill of GLOBAL_RULE_SKILLS) {
		try {
			player.addSkill(skill);
		} catch (e) {}
	}
}

/** p.init / 早期加技能时 playerid 可能尚未就绪；此时 addSkillTrigger 会跳过。 */
function registerSkillTriggers(player: any): void {
	const expanded = Array.from(player.skills || []);
	try {
		(game as any).expandSkills?.(expanded);
	} catch (e) {}
	for (const skill of expanded) {
		const info = (lib.skill as any)[skill];
		if (!info || !info.trigger) continue;
		try {
			player.addSkillTrigger(skill, false, true);
		} catch (e) {}
	}
}

/** 雌雄双股剑：把「异性」条件改为「目标技能数多于你」（只统计真实武将技能，排除内部/临时/规则子技能）。 */
export function patchCixiong(): void {
	const skill = (lib.skill as any).cixiong_skill;
	if (!skill || skill.__ww2CixiongPatched) return;
	skill.filter = function (event: any, player: any) {
		if (!event.card || event.card.name !== "sha" || !event.target) return false;
		const count = (p: any) =>
			(p.skills || []).filter((id: string) => {
				if (GLOBAL_RULE_SKILLS.includes(id) || id === "ww2_identity_rules" || id === "ww2_trace") return false;
				const info = (lib.skill as any)?.[id];
				if (!info || info.charlotte || info.sourceSkill) return false;
				return true;
			}).length;
		return count(event.target) > count(player);
	};
	skill.__ww2CixiongPatched = true;
	(lib.translate as any).cixiong_info =
		"当你使用【杀】指定技能数多于你的角色为目标后，你可以令其选择一项：1.弃置一张手牌；2.令你摸一张牌。";
	(lib.translate as any).cixiong_skill_info = (lib.translate as any).cixiong_info;
}

/** 远程轰炸机（朱雀羽扇）：杀造成伤害后，若目标有防具，获得者将其拿入手牌。 */
export function patchZhuque(): void {
	const card = (lib.card as any).zhuque;
	if (!card) return;
	const existing = (lib.skill as any).ww2_zhuque_skill;
	if (existing && !existing.__ww2Stub && Array.isArray(card.skills) && card.skills.includes("ww2_zhuque_skill")) return;
	(lib.skill as any).ww2_zhuque_skill = {
		equipSkill: true,
		forced: true,
		trigger: { source: "damageSource" },
		filter(event: any, player: any) {
			if (!event.card || event.card.name !== "sha" || !event.player) return false;
			const target = event.player;
			if (!target.isAlive()) return false;
			return target.getCards("e").some((c: any) => get.subtype(c) === "equip2");
		},
		async content(event: any, trigger: any, player: any) {
			const target = trigger.player;
			const armor = target.getCards("e").find((c: any) => get.subtype(c) === "equip2");
			if (!armor) return;
			// 拆除目标防具，放入目标自己的手牌（不是攻击者）
			await target.gain(armor, target);
		},
	};
	card.skills = ["ww2_zhuque_skill"];
	(lib.translate as any).ww2_zhuque_skill = "远程轰炸机";
	(lib.translate as any).ww2_zhuque_skill_info = "当你使用【杀】对目标角色造成伤害后，若其装备区里有防具，将该防具拆下并放入其手牌。";
}

/** 马其诺防线（藤甲）：普通杀无效；装甲集群杀需额外一张闪。 */
export function patchTengjia(): void {
	const card = (lib.card as any).tengjia;
	if (!card) return;
	const existing = (lib.skill as any).ww2_tengjia_skill;
	if (existing && !existing.__ww2Stub && Array.isArray(card.skills) && card.skills.includes("ww2_tengjia_skill")) return;
	(lib.skill as any).ww2_tengjia_skill = {
		equipSkill: true,
		trigger: { target: "shaBefore" },
		forced: true,
		filter(event: any, player: any) {
			if (!event.card || event.card.name !== "sha") return false;
			if (player.hasSkillTag("unequip2")) return false;
			if (
				event.player.hasSkillTag("unequip", false, {
					name: event.card.name,
					target: player,
					card: event.card,
				})
			) {
				return false;
			}
			return true;
		},
		async content(event: any, trigger: any, player: any) {
			const useCard = trigger.getParent("useCard") || trigger;
			if (useCard && useCard.jiu) {
				trigger.shanRequired = (trigger.shanRequired || 1) + 1;
			} else {
				trigger.cancel();
			}
		},
	};
	card.skills = ["ww2_tengjia_skill"];
	(lib.translate as any).ww2_tengjia_skill = "马其诺防线";
	(lib.translate as any).ww2_tengjia_skill_info = (lib.translate as any).tengjia_info || "";
}

function isTestMode(): boolean {
	return !!(lib.config as any).ww2kill_testmode;
}

function testConfig(): any {
	return (lib.config as any).ww2kill_test;
}

function testSeatConfig(): any[] | null {
	const cfg = testConfig();
	return isTestMode() && cfg && Array.isArray(cfg.seats) ? cfg.seats : null;
}

function configuredPerSide(): number {
	try {
		const ol = (lib as any).configOL;
		if (isOnlineGame() && ol) {
			const n = Number(ol.number);
			if (Number.isFinite(n) && n >= 6) return n >= 8 ? 4 : 3;
		}
		const modeCfg = (lib.config as any).mode_config?.[MODE_NAME];
		const raw = modeCfg?.teamSize ?? (lib.config as any).ww2kill_team_size ?? 3;
		return Number(raw) === 4 ? 4 : 3;
	} catch (e) {
		return 3;
	}
}

function testPerSide(): number | null {
	const seats = testSeatConfig();
	if (!seats || seats.length < 6 || seats.length % 2 !== 0) return null;
	const n = seats.length / 2;
	return n === 3 || n === 4 ? n : null;
}

/** 测试模式下取玩家：优先稳定座位号，其次 dataset.position */
function testPlayerBySeat(seat: number): any {
	const all = game.players.concat(game.dead || []);
	return all.find((p: any) => p.storage && p.storage.ww2TestSeat === seat) || all[seat - 1];
}

function factionOfChar(charId: string | undefined): "axis" | "allies" | undefined {
	if (!charId) return undefined;
	const group = ((lib.character as any)[charId] || {}).group;
	if (AXIS_GROUPS.includes(group)) return "axis";
	if (ALLIES_GROUPS.includes(group)) return "allies";
	return undefined;
}

/** 每阵营的兜底武将（测试配置缺座位时用） */
function fallbackChar(faction: "axis" | "allies", used: Set<string>): string | undefined {
	const pool = characterPool(faction);
	return pool.find(id => !used.has(id)) || pool[0];
}

/**
 * 测试模式建队：
 * - 武将按 `ww2kill_test.seats[i].char` 指定（缺省则从阵营池补）；
 * - 阵营优先用配置里的 faction，否则按武将国籍（germany/italy/japan → axis，其余 → allies）；
 * - 主帅按配置 `zhu`，否则每个阵营第一个座位；
 * - 所有座位都是 human（全手动）。
 */
async function setupTestTeams(s: WW2State, players: any[], testSeats: any[]): Promise<void> {
	const used = new Set<string>();

	// 1. 解析每个座位的武将、阵营请求
	interface SeatPlan {
		char: string;
		faction?: "axis" | "allies";
		zhu: boolean;
		explicitFaction: boolean;
	}
	const plans: SeatPlan[] = players.map((p: any, i: number) => {
		const cfg = testSeats[i] || {};
		let char = cfg.char as string | undefined;
		if (!char || !(lib.character as any)[char] || used.has(char)) {
			const fallback = fallbackChar(i < s.perSide ? "axis" : "allies", used);
			if (cfg.char && char && used.has(char)) console.warn(`【测试】重复武将 ${char} 已被替换为 ${fallback}`);
			char = fallback as string;
		}
		if (char) used.add(char);
		const explicitFaction = cfg.faction === "axis" || cfg.faction === "allies";
		return {
			char: char as string,
			faction: explicitFaction ? cfg.faction : factionOfChar(char),
			zhu: !!cfg.zhu,
			explicitFaction,
		};
	});

	// 2. 补全 / 平衡阵营（每边 s.perSide 人）
	let axisCount = plans.filter(p => p.faction === "axis").length;
	let alliesCount = plans.filter(p => p.faction === "allies").length;
	for (const plan of plans) {
		if (plan.faction) continue;
		if (axisCount < s.perSide && (axisCount <= alliesCount || alliesCount >= s.perSide)) {
			plan.faction = "axis";
			axisCount++;
		} else {
			plan.faction = "allies";
			alliesCount++;
		}
	}
	// 超出 s.perSide 人的阵营，把「未显式指定阵营」的座位挪到另一边
	for (const side of ["axis", "allies"] as const) {
		const other = side === "axis" ? "allies" : "axis";
		let count = plans.filter(p => p.faction === side).length;
		if (count <= s.perSide) continue;
		for (const plan of plans.filter(p => p.faction === side && !p.explicitFaction)) {
			if (count <= s.perSide) break;
			plan.faction = other;
			count--;
		}
	}
	// 仍不平衡则记录警告（用例本身不合法）
	axisCount = plans.filter(p => p.faction === "axis").length;
	alliesCount = plans.filter(p => p.faction === "allies").length;
	if (axisCount !== s.perSide || alliesCount !== s.perSide) {
		console.warn(`【测试】阵营人数不平衡：axis=${axisCount} allies=${alliesCount}`);
	}

	// 3. 主帅：配置指定；否则每个阵营第一个座位
	for (const side of ["axis", "allies"] as const) {
		if (plans.some(p => p.faction === side && p.zhu)) continue;
		const first = plans.findIndex(p => p.faction === side);
		if (first >= 0) plans[first].zhu = true;
	}

	// 4. 写入玩家：先 isZhu（影响 init 时主公技的加载），再 init
	plans.forEach((plan, i) => {
		const p = players[i];
		p.storage.ww2TestSeat = i + 1;
		p.isZhu = plan.zhu;
		p.identity = plan.zhu ? "zhu" : "feng";
		p.setIdentity(p.identity);
		if (plan.char) p.init(plan.char);
		addGlobalRuleSkills(p);
		registerSkillTriggers(p);
		p.storage.ww2Faction = plan.faction;
		p.classList.add("ww2-" + plan.faction);
		p.storage.ww2Acted = false;
		// 测试模式默认全手动；开启 soloAI 后只保留座位 1 为玩家，其余交给 AI。
		const soloAI = !!(lib.config as any).ww2kill_test?.soloAI;
		p.storage.ww2Controller = soloAI ? (p === game.me || i === 0 ? "human" : "ai") : "human";
	});

	s.axis = players.filter((p: any) => p.storage.ww2Faction === "axis");
	s.allies = players.filter((p: any) => p.storage.ww2Faction === "allies");
	s.axisZhu = s.axis.find((p: any) => p.isZhu) || s.axis[0];
	s.alliesZhu = s.allies.find((p: any) => p.isZhu) || s.allies[0];

	// 主帅 HP+1
	for (const zhu of [s.axisZhu, s.alliesZhu]) {
		if (!zhu) continue;
		zhu.maxHp += 1;
		zhu.hp += 1;
		zhu.update();
	}

	// 先手：配置优先；否则 1 号位所在阵营先手
	const cfg = testConfig() || {};
	const first = players[0];
	s.firstFaction =
		cfg.firstFaction === "axis" || cfg.firstFaction === "allies"
			? cfg.firstFaction
			: first && first.storage.ww2Faction === "allies"
				? "allies"
				: "axis";

	game.log("【测试模式】已按配置指定武将/阵营/主帅");
	for (const p of players) {
		game.log(`${p.storage.ww2TestSeat} 号位：${get.translation(p)}（${p.storage.ww2Faction === "axis" ? "轴心" : "同盟"}${p.isZhu ? "·主帅" : ""}）`);
	}
	await game.delay(0);
}

/**
 * 联机建队：座位前半轴心/后半同盟；每名人类玩家（房主与客机）各自选将，空位 AI 自动补。
 */
async function setupOnlineTeams(s: WW2State, players: any[]): Promise<void> {
	const perSide = s.perSide;
	const axis = players.slice(0, perSide);
	const allies = players.slice(perSide, perSide * 2);
	s.axis = axis;
	s.allies = allies;
	s.axisZhu = axis[0];
	s.alliesZhu = allies[0];

	// 先确定每个座位的 playerid、阵营、主帅与控制权，并在选将开始前就弹出身份与先手提示。
	for (const p of players) {
		if (!p.playerid) p.playerid = get.id();
		(lib as any).playerOL[p.playerid] = p;
		p.storage = p.storage || {};
		p.storage.ww2Controller = p === game.me || !!p.ws ? "human" : "ai";
		p.storage.ww2Faction = axis.includes(p) ? "axis" : "allies";
		p.isZhu = p === s.axisZhu || p === s.alliesZhu;
	}
	s.firstFaction = (lib as any).configOL?.firstFaction === "allies" ? "allies" : (Math.random() < 0.5 ? "axis" : "allies");
	(s as any).firstDecided = true;

	const used = new Set<string>();
	const infos: Array<{ id: string; char: string; faction: "axis" | "allies"; zhu: boolean; controller: string }> = [];
	const chooseFor = async (p: any, faction: "axis" | "allies", zhu: boolean): Promise<string | undefined> => {
		const pool = shuffle(characterPool(faction).filter(id => !used.has(id)));
		let cands: string[];
		if (zhu) {
			const allZhu = pool.filter(hasZhuSkill);
			const others = pool.filter(id => !hasZhuSkill(id));
			cands = [...allZhu, ...shuffle(others).slice(0, 2)];
		} else {
			cands = shuffle(pool.filter(id => !hasZhuSkill(id))).slice(0, 2);
		}
		let pick: string | undefined;
		const human = p.storage.ww2Controller === "human" && cands.length > 0;
		if (human) {
			try {
				const sideLabel = faction === "axis" ? "轴心国" : "同盟国";
				const roleLabel = zhu ? "主帅" : "先锋";
				const names = cands.map(id => get.translation(id));
				const res = await p
					.chooseControl(names)
					.set("prompt", `你的角色属于「${sideLabel}」的「${roleLabel}」，请选择你的角色`)
					.set("ai", () => 0)
					.forResult();
				pick = cands[res.index ?? 0] || cands[0];
			} catch (e) {
				console.error("联机选将失败，退回随机", e);
			}
		}
		pick = pick || cands[0] || pool[0];
		if (pick) used.add(pick);
		return pick;
	};

	for (const [team, faction, zhu] of [
		[axis, "axis", s.axisZhu],
		[allies, "allies", s.alliesZhu],
	] as const) {
		for (const p of team as any[]) {
			const char = await chooseFor(p, faction, p === zhu);
			infos.push({
				id: p.playerid,
				char: char || "",
				faction,
				zhu: p === zhu,
				controller: p.storage.ww2Controller,
			});
		}
	}

	// 具名消息幂等同步：只应用阵营/主帅/武将，绝不重建 arena。
	try {
		const payload = { infos };
		(lib as any).message?.client?.ww2_setup_sync?.(payload);
		for (const client of ((lib as any).node?.clients || [])) {
			try { client.send("ww2_setup_sync", payload); } catch (e) {}
		}
	} catch (e) {
		console.warn("[二战杀] 联机座位同步失败", e);
	}

	for (const p of players) {
		addGlobalRuleSkills(p);
		registerSkillTriggers(p);
		p.update();
	}
	if (!(s as any).firstDecided) {
		s.firstFaction = (lib as any).configOL?.firstFaction === "allies" ? "allies" : "axis";
	}
	game.log("【联机】阵营已分配：轴心", axis.map(p => get.translation(p)).join("、"), "；同盟", allies.map(p => get.translation(p)).join("、"));
	try { (game as any).syncState?.(); } catch (e) {}
	await game.delay(0);
}

/** 主帅选择本阵营一名武将行动。 */
async function chooseActor(commander: any, faction: "axis" | "allies"): Promise<any> {
	const candidates = aliveOfSide(faction).filter((p: any) => !p.storage.ww2Acted);
	if (candidates.length === 0) return null;
	if (candidates.length === 1) return candidates[0];

	const result = await commander
		.chooseTarget(
			"选择本阵营一名武将行动",
			1,
			(card: any, player: any, target: any) => factionOf(target) === faction && target.isAlive() && !target.storage.ww2Acted
		)
		.set("ai", (target: any) => {
			// 简单启发式：主帅最后行动；残血/高威胁武将优先出手
			if (target === commander) return 0.4;
			let score = 1;
			if (target.hp <= 2) score += 0.6;
			if (target.countCards("h") >= 4) score += 0.3;
			return score;
		})
		.forResult();
	const targets = (result && (result as any).targets) || [];
	return targets[0] || candidates[0];
}

/**
 * 交错式行动主循环（直接在 game 事件的 next 队列上执行，避免多嵌套一层事件导致父子队列错乱）。
 */
async function runLoop(event: any): Promise<void> {
	// 测试执行器：按用例推导出的行动顺序逐个跑 phase，结束后通知执行器
	const testPlan = (_status as any).ww2TestPlan;
	if (testPlan && (Array.isArray(testPlan.turns) || Array.isArray(testPlan.actors))) {
		try {
			for (const seat of testPlan.dying || []) {
				const dyingPlayer = testPlayerBySeat(seat);
				if (dyingPlayer && dyingPlayer.isAlive() && dyingPlayer.hp <= 0) {
					ensureControl(dyingPlayer);
					game.log(`【测试】${seat} 号位 ${get.translation(dyingPlayer)} 进入濒死`);
					await dyingPlayer.dying();
				}
			}
			const turns =
				Array.isArray(testPlan.turns) && testPlan.turns.length
					? testPlan.turns
					: (testPlan.actors || []).map((seat: number) => ({ seat, phases: null }));
			for (const turn of turns) {
				if ((_status as any).over) break;
				const actor = testPlayerBySeat(turn.seat);
				if (!actor || !actor.isAlive()) continue;
				ensureControl(actor);
				if (!turn.phases || !turn.phases.length) {
					// 未给出阶段时退回完整回合
					game.log(`【测试】轮到 ${turn.seat} 号位 ${get.translation(actor)} 行动（完整回合）`);
					await actor.phase();
					continue;
				}
				game.log(`【测试】轮到 ${turn.seat} 号位 ${get.translation(actor)} 行动：${turn.phases.join(",")}`);
				const phaseEvent = game.createEvent("phase", false);
				phaseEvent.player = actor;
				phaseEvent.phaseList = turn.phases.slice();
				phaseEvent.setContent("phase");
				phaseEvent.forceDie = true;
				phaseEvent.includeOut = true;
				await phaseEvent;
				// 冲掉挂起在父事件上的伤害/触发结算，避免影响下一个回合
				await game.delay(0);
			}
		} catch (e) {
			console.error("测试执行失败", e);
		} finally {
			const done = (_status as any).ww2TestDone;
			if (done) done.resolve();
		}
		return;
	}

	let faction = state().firstFaction;
	let guard = 0;
	while (!(_status as any).over && guard++ < 1000) {
		if (checkOver()) break;
		const commander = commanderOf(faction);
		if (!commander || !commander.isAlive()) {
			checkOver();
			break;
		}
		if (aliveOfSide(faction).every((p: any) => p.storage.ww2Acted)) {
			for (const p of aliveOfSide(faction)) clearActed(p);
		}
		ensureControl(commander);
		const target = await chooseActor(commander, faction);
		ensureControl(target);
		if (!target) {
			checkOver();
			break;
		}
		game.log(`${get.translation(commander)} 指派 ${get.translation(target)} 行动`);
		await target.phase();
		if (!(_status as any).over && target.isAlive()) {
			markActed(target);
		}
		if (checkOver()) break;
		faction = faction === "axis" ? "allies" : "axis";
	}
}

const mode: any = {
	name: MODE_NAME,

	init() {
		// 模式初始化（占位）
	},

	// 自定义模式下必须提供 rawAttitude（默认 get 没有该实现，AI 的 get.attitude 依赖它）
	get: {
		rawAttitude(from: any, to: any) {
			if (!from || !to) return 0;
			if (factionOf(from) === factionOf(to)) {
				return to.isZhu ? 7 : 6;
			}
			return -6;
		},
	},

	// 联机状态同步：客机只收到公开信息，不包含任何暗手牌。
	game: {
		controlOver() {
			setupGameOverConfirmControl();
			if (Array.isArray((lib as any).onover)) {
				for (const fn of (lib as any).onover) {
					try { fn?.(null); } catch {}
				}
			}
		},
		checkOnlineResult(player: any): boolean | null {
			const s = state();
			if (!s) return null;
			const axisDead = !s.axisZhu || !s.axisZhu.isAlive();
			const alliesDead = !s.alliesZhu || !s.alliesZhu.isAlive();
			if (axisDead && alliesDead) return null;
			if (!axisDead && !alliesDead) return null;
			const winner = axisDead ? "allies" : "axis";
			return factionOf(player) === winner;
		},
		getState() {
			const state: Record<string, any> = {};
			for (const id in (lib as any).playerOL) {
				const p = (lib as any).playerOL[id];
				if (!p) continue;
				state[id] = {
					faction: p.storage?.ww2Faction,
					zhu: !!p.isZhu,
					acted: !!p.storage?.ww2Acted,
					controller: p.storage?.ww2Controller,
					extra: !!p.storage?.ww2ExtraTurn,
				};
			}
			return state;
		},
		updateState(state: Record<string, any>) {
			for (const id in state) {
				const p = (lib as any).playerOL[id];
				if (!p) continue;
				const s = state[id] || {};
				if (s.faction) {
					p.storage.ww2Faction = s.faction;
					p.classList.add("ww2-" + s.faction);
				}
				p.isZhu = !!s.zhu;
				p.storage.ww2Acted = !!s.acted;
				if (s.controller) p.storage.ww2Controller = s.controller;
				p.storage.ww2ExtraTurn = !!s.extra;
				p.identity = p.isZhu ? "zhu" : "feng";
				try { p.setIdentity(p.identity); } catch (e) {}
				p.classList.toggle("acted", !!s.acted);
				p.classList.toggle("ww2-acted", !!s.acted);
				const badge = p.querySelector?.(".ww2-acted-badge");
				if (s.acted && !badge && p.appendChild) {
					const d = document.createElement("div");
					d.className = "ww2-acted-badge";
					d.textContent = "已行动";
					p.appendChild(d);
				} else if (!s.acted && badge) {
					badge.remove();
				}
			}
		},
	},

	// 让主公技在自定义模式下也能生效（isZhu2 默认只认 identity/versus 四国等）
	element: {
		player: {
			isZhu2() {
				return !!(this as any).isZhu;
			},
		},
	},

	start: [
		// 1. 准备竞技场
		async () => {
			(window as any).__ww2ModeStart = true;
			try {
				(window as any).__ww2StartLog = {
					onlineGame: isOnlineGame(),
					gameOnline: !!game.online,
					connectMode: !!(_status as any).connectMode,
					authority: !!(globalThis as any).__ww2Authority,
					players: game.players?.length,
				};
			} catch (e) {}
			let perSide = testPerSide() ?? configuredPerSide();
			(_status as any).ww2 = { perSide };
			// 使用二战杀牌堆（由 scripts/gen_deck.py 生成）：内部名沿用三国杀，显示名由 translate 覆盖。
			lib.card.list = (deckData as any[]).map(c => [...c]);
			if (isOnlineHost()) {
				// 房主权威：严格复用无名杀原生 waitForPlayer → randomMapOL 链路。
				(lib as any).configOL.number = perSide * 2;
				mountWaitingRoomBar({ isHost: true, modeLabel: `轴心 ${perSide * 2} 人` });
				await game.waitForPlayer();
				unmountWaitingRoomBar();
				perSide = Number((lib as any).configOL?.number) >= 8 ? 4 : 3;
				(_status as any).ww2 = { perSide };
				initOnlineArena(perSide * 2, MODE_NAME);
			} else {
				game.prepareArena(perSide * 2);
				// 关键：为每个座位分配 playerid 并注册到 game.playerMap。
				// 否则卡牌动画/结算中通过 game.playerMap[id] 找玩家会得到 undefined（读取 $throw 报错）。
				for (const p of game.players) p.getId();
			}

			// 全局规则：击杀敌方武将摸两张；任意主帅阵亡立即结束
			(lib.skill as any).ww2_rules = {
				trigger: { global: "die" },
				forced: true,
				popup: false,
				filter(event: any, player: any) {
					return !!(event.player && event.player !== player);
				},
				async content(event: any, trigger: any, player: any) {
					if (
						trigger.source === player &&
						trigger.player.storage &&
						trigger.player.storage.ww2Faction !== player.storage.ww2Faction
					) {
						game.log(player, "击杀", trigger.player, "，摸两张牌");
						await player.draw(2);
					}
					checkOver();
				},
			};
			// 记录闪电战的发起者
			(lib.skill as any).ww2_shandian_mark = {
				trigger: { global: "useCard" },
				forced: true,
				popup: false,
				silent: true,
				filter(event: any) {
					return !!(event.card && event.card.name === "shandian");
				},
				async content(event: any, trigger: any) {
					try {
						trigger.card.set("ww2From", trigger.player);
					} catch (e) {}
				},
			};
			// 装甲集群（酒）对【会战】也 +1 伤害
			(lib.skill as any).ww2_jiu = {
				trigger: { player: "useCard" },
				forced: true,
				popup: false,
				silent: true,
				filter(event: any) {
					return !!(event.card && event.card.name === "jiu");
				},
				async content(event: any, trigger: any, player: any) {
					player.addTempSkill("ww2_jiu_buff", "phaseEnd");
				},
			};
			(lib.skill as any).ww2_jiu_buff = {
				charlotte: true,
				trigger: { source: "damageBegin1" },
				forced: true,
				popup: false,
				silent: true,
				filter(event: any) {
					return !!(event.card && event.card.name === "juedou");
				},
				async content(event: any, trigger: any) {
					trigger.num++;
				},
			};
			// 煽动结束时清理：额外回合结束后移除 buff
			(lib.skill as any).ww2_shendong_clear = {
				trigger: { player: "phaseEnd" },
				forced: true,
				popup: false,
				silent: true,
				async content(event: any, trigger: any, player: any) {
					player.removeSkill("ww2_shendong_buff");
					player.removeSkill("ww2_shendong_clear");
					player.removeSkill("ww2_shendong_enter");
					player.removeSkill("ww2_shendong_mark");
					delete player.storage.ww2ShendongFrom;
					delete player.storage.ww2ExtraTurn;
				},
			};
			// 煽动：额外出牌阶段的附加限制
			(lib.skill as any).ww2_shendong_buff = {
				charlotte: true,
				mod: {
					attackRange() {
						return 99;
					},
					cardUsable(card: any, player: any, num: number) {
						if (card && card.name === "sha") return num + 1;
					},
				},
				trigger: { source: "damageBegin1" },
				forced: true,
				popup: false,
				silent: true,
				async content(event: any, trigger: any, player: any) {
					if (player.storage.ww2ShendongFrom) {
						trigger.source = player.storage.ww2ShendongFrom;
					}
				},
			};

			// 和谈：免疫牌的影响
			(lib.skill as any).ww2_hetan_immune = {
				charlotte: true,
				mod: { targetEnabled: () => false },
			};
			// 野心：造成伤害后摸1张（子技能未展开时用运行时注册）
			(lib.skill as any).ww2_yexin_draw = {
				charlotte: true,
				trigger: { source: "damageSource" },
				forced: true,
				silent: true,
				popup: false,
				async content(event: any, trigger: any, player: any) {
					const damaged: string[] = player.storage.ww2YexinDamaged || (player.storage.ww2YexinDamaged = []);
					const target = trigger.player;
					if (!target) return;
					const id = String(target.playerid ?? target.name ?? target.dataset?.position ?? "");
					if (id && !damaged.includes(id)) damaged.push(id);
					await player.draw(Math.max(1, damaged.length));
				},
				onremove(player: any) {
					delete player.storage.ww2YexinDamaged;
				},
			};
			// 登陆：造成伤害后弃目标一张装备
			(lib.skill as any).ww2_denglu_damage = {
				charlotte: true,
				trigger: { source: "damageSource" },
				forced: true,
				silent: true,
				popup: false,
				filter(event: any) {
					return !!(event.player && event.player.countCards("e") > 0);
				},
				async content(event: any, trigger: any, player: any) {
					const cards = trigger.player.getCards("e");
					if (cards.length) await trigger.player.discard(cards[0]);
				},
			};
			// 一次性免伤标记的清理：未触发伤害时，回合结束清掉
			(lib.skill as any).ww2_damage_cancel_clear = {
				trigger: { player: "phaseEnd" },
				forced: true,
				silent: true,
				popup: false,
				async content(event: any, trigger: any, player: any) {
					delete player.storage.ww2HetanActive;
				},
			};
			// 白刃：本回合黑色杀不可被闪避（运行时技能，避免增加包内技能数）
			(lib.skill as any).ww2_bairen_buff = {
				charlotte: true,
				trigger: { player: "useCardToPlayered" },
				forced: true,
				filter(event: any, player: any) {
					return !!(event.card && event.card.name === "sha" && get.color(event.card) === "black" && event.target && event.target !== player);
				},
				async content(event: any, trigger: any, player: any) {
					trigger.directHit = trigger.directHit || [];
					trigger.directHit.add(trigger.target);
				},
			};
			(lib.translate as any).ww2_bairen_buff = "白刃";
			// 逆袭：只有麦克阿瑟对有标记角色造成伤害时 +1
			(lib.skill as any).ww2_nixi_buff = {
				charlotte: true,
				trigger: { source: "damageBegin1" },
				forced: true,
				silent: true,
				popup: false,
				filter(event: any, player: any) {
					return (
						event.num > 0 &&
						!!(event.player && event.player.hasMark && event.player.hasMark("ww2_nixi_mark")) &&
						player.hasSkill("ww2_nixi")
					);
				},
				async content(event: any, trigger: any, player: any) {
					trigger.num++;
				},
			};
			// 逆袭标记：麦克阿瑟造成伤害后移除（不是受到伤害时移除）
			(lib.skill as any).ww2_nixi_clear = {
				charlotte: true,
				trigger: { source: "damageSource" },
				forced: true,
				silent: true,
				popup: false,
				filter(event: any, player: any) {
					return (
						event.num > 0 &&
						!!(event.player && event.player.hasMark && event.player.hasMark("ww2_nixi_mark")) &&
						player.hasSkill("ww2_nixi")
					);
				},
				async content(event: any, trigger: any, player: any) {
					trigger.player.removeMark("ww2_nixi_mark", 1, false);
				},
			};
			// 和谈：判定红后抵消本次伤害（常驻判定位，由 storage 标记开启）
			(lib.skill as any).ww2_hetan_damage = {
				charlotte: true,
				trigger: { player: "damageBegin1" },
				forced: true,
				silent: true,
				popup: false,
				filter(event: any, player: any) {
					return !!player.storage.ww2HetanActive;
				},
				async content(event: any, trigger: any, player: any) {
					trigger.cancel();
					delete player.storage.ww2HetanActive;
				},
			};

			// 装甲集群第二段：回合外可弃一张【装甲集群】抵消红色牌造成的伤害
			(lib.skill as any).ww2_jiu_guard = {
				trigger: { player: "damageBegin3" },
				filter(event: any, player: any) {
					return !!(
						event.num > 0 &&
						event.card &&
						get.color(event.card) === "red" &&
						_status.currentPhase !== player &&
						player.countCards("h", (c: any) => c.name === "jiu") > 0
					);
				},
				async cost(event: any, trigger: any, player: any) {
					event.result = await player
						.chooseToDiscard("弃一张【装甲集群】抵消此红色牌造成的伤害", 1, (c: any) => c.name === "jiu")
						.set("ai", () => 1)
						.forResult();
				},
				async content(event: any, trigger: any) {
					// 回合外弃【装甲集群】抵消伤害时，同样播卡牌语音
					game.playAudio("card", "male", "jiu");
					trigger.num = 0;
				},
			};
			for (const p of game.players) {
				p.addSkill("ww2_rules");
				p.addSkill("ww2_shandian_mark");
				p.addSkill("ww2_jiu");
				p.addSkill("ww2_jiu_guard");
			}
			patchCixiong();
			patchZhuque();
			patchTengjia();
			installMujianGift();
			game.delay();
		},

		// 2. 分配阵营/身份 + 选将 + 布阵
		async () => {
			const s = state();
			const players = game.players.slice(0);

			// ---- 测试模式：按配置指定武将/阵营/主帅，跳过随机选将与布阵 ----
			const testSeats = isTestMode() ? testSeatConfig() : null;
			if (testSeats) {
				await setupTestTeams(s, players, testSeats);
				return;
			}
			if (isOnlineHost()) {
				await setupOnlineTeams(s, players);
				return;
			}

			// 随机决定 0 号位所属阵营，避免人类永远玩轴心
			const humanIsAxis = Math.random() < 0.5;
			const perSide = state().perSide;
			const axisPlayers = humanIsAxis ? players.slice(0, perSide) : players.slice(perSide);
			const alliesPlayers = humanIsAxis ? players.slice(perSide) : players.slice(0, perSide);
			s.axis = axisPlayers;
			s.allies = alliesPlayers;

			// 每个阵营的主帅座位随机（0..2）：人类因此可能成为前锋
			const axisZhuIdx = Math.floor(Math.random() * perSide);
			const alliesZhuIdx = Math.floor(Math.random() * perSide);

			const hotseat = !!(lib.config as any).ww2kill_hotseat;
			const setupTeam = (team: any[], faction: "axis" | "allies", zhuIdx: number) => {
				team.forEach((p: any, idx: number) => {
					p.storage.ww2Faction = faction;
					p.classList.add("ww2-" + faction);
					p.isZhu = idx === zhuIdx;
					p.identity = idx === zhuIdx ? "zhu" : "feng";
					p.storage.ww2Acted = false;
					// 热座：所有座位都是人类；否则只有 0 号位（game.me）是人类
					// 测试模式=全手动：所有座位都是 human（无 AI）
					const testMode = !!(lib.config as any).ww2kill_testmode;
					p.storage.ww2Controller = testMode || hotseat || p === game.me ? "human" : "ai";
					p.setIdentity(p.identity);
				});
			};
			setupTeam(s.axis, "axis", axisZhuIdx);
			setupTeam(s.allies, "allies", alliesZhuIdx);
			s.axisZhu = s.axis[axisZhuIdx];
			s.alliesZhu = s.allies[alliesZhuIdx];

			// 提前决定先手（身份提示已整合进选将界面的标题中）。
			if (!isTestMode()) {
				const drawn = get.cards(2, true) as any[];
				const n1 = drawn[0] ? get.number(drawn[0]) : 0;
				const n2 = drawn[1] ? get.number(drawn[1]) : 0;
				s.firstFaction = n1 >= n2 ? "axis" : "allies";
				(s as any).firstDecided = true;
				(s as any).firstDrawLog = `先手：同盟 ${n2} vs 轴心 ${n1}，${s.firstFaction === "axis" ? "轴心国" : "同盟国"}先行动`;
			}

			// 给每个座位显示编号（布阵时按编号匹配）
			const addSeatNumber = (p: any) => {
				if (!p.querySelector || p.querySelector(".ww2-seat-num")) return;
				const d = document.createElement("div");
				d.className = "ww2-seat-num";
				d.textContent = String((parseInt(p.dataset.position) || 0) + 1);
				p.appendChild(d);
			};
			game.players.forEach(addSeatNumber);

			// 选将：先收集双方所有座位的选将结果，全部选完后再统一 init，防止选将阶段看到对方已选武将。
			const pendingPicks = new Map<any, string>();
			const usedChars = new Set<string>();
			const assignTeam = async (team: any[], faction: "axis" | "allies", zhuIdx: number) => {
				let pool = shuffle(characterPool(faction));
				const zhuPool = pool.filter(hasZhuSkill);
				for (let i = 0; i < team.length; i++) {
					const p = team[i];
					const isZhu = i === zhuIdx;
					if (p.storage.ww2Controller === "human") {
						const remain = pool.filter(x => !usedChars.has(x));
						let cands: string[];
						if (isZhu) {
							// 主帅候选：本阵营「全部主公」+「2 名其他武将」
							const allZhu = remain.filter(hasZhuSkill);
							const others = remain.filter(x => !hasZhuSkill(x));
							cands = [...allZhu, ...shuffle(others).slice(0, 2)];
						} else {
							cands = shuffle(remain.filter(x => !hasZhuSkill(x))).slice(0, 2);
						}
						let pick2: string | undefined;
						if (cands.length) {
							try {
								if (p !== game.me) game.swapControl(p);
								const sideLabel = faction === "axis" ? "轴心国" : "同盟国";
								const roleLabel = isZhu ? "主帅" : "先锋";
								const names = cands.map((id: string) => get.translation(id));
								const prompt = `你的角色属于「${sideLabel}」的「${roleLabel}」，请选择你的角色`;
								const res = await p
									.chooseControl(names)
									.set("prompt", prompt)
									.set("ai", () => 0)
									.forResult();
								pick2 = cands[res.index ?? 0] || cands[0];
							} catch (e) {
								console.error("选将失败，退回随机", e);
							}
						}
						pick2 = pick2 || remain[0] || pool[0];
						if (pick2) {
							pendingPicks.set(p, pick2);
							usedChars.add(pick2);
							pool = pool.filter(x => x !== pick2);
						}
						continue;
					}
					let pick: string | undefined;
					if (isZhu && zhuPool.length) {
						pick = zhuPool.splice(Math.floor(Math.random() * zhuPool.length), 1)[0];
						pool = pool.filter(x => x !== pick);
					} else {
						while (pool.length) {
							const cand = pool.pop()!;
							if (zhuPool.includes(cand)) continue;
							if (!usedChars.has(cand)) {
								pick = cand;
								break;
							}
						}
						if (!pick) pick = pool.pop();
					}
					if (!pick) {
						const fallback = characterPool(faction).filter(x => !usedChars.has(x));
						pick = fallback[0];
					}
					if (pick) {
						pendingPicks.set(p, pick);
						usedChars.add(pick);
					}
				}
			};
			// 测试模式：按配置直接指定武将（跳过选将/布阵）
			const testCfg = (lib.config as any).ww2kill_test;
			const testMode = !!(lib.config as any).ww2kill_testmode && testCfg && Array.isArray(testCfg.seats);
			if (testMode) {
				game.players.forEach((p: any, i: number) => {
					const seat = testCfg.seats[i];
					if (seat && seat.char) p.init(seat.char);
				});
				game.log("【测试模式】已按配置指定武将");
			} else {
				await assignTeam(s.axis, "axis", axisZhuIdx);
				await assignTeam(s.allies, "allies", alliesZhuIdx);
				for (const p of game.players) {
					const pick = pendingPicks.get(p);
					if (pick) p.init(pick);
				}
			}

			// 兜底：确保每个座位都拿到武将
			for (const p of game.players) {
				if (p.name) continue;
				const faction = factionOf(p) || "allies";
				const fallback = characterPool(faction).find(x => !game.players.some((o: any) => o !== p && o.name === x));
				if (fallback) {
					p.init(fallback);
					console.error("兜底选将：", p.dataset.position, fallback);
				}
			}

			// p.init 会清空技能：重新挂上全局规则技能，并补注册触发器。
			for (const p of game.players) {
				addGlobalRuleSkills(p);
				registerSkillTriggers(p);
			}

			// 主帅 HP+1 且上限+1
			for (const zhu of [s.axisZhu, s.alliesZhu]) {
				zhu.maxHp += 1;
				zhu.hp += 1;
				zhu.update();
			}

			// 布阵：按座位编号匹配武将（由本阵营的人类玩家操作）
			const arrangeFaction = async (team: any[]) => {
				if (team.length < 2) return;
				const human = team.find((p: any) => p.storage.ww2Controller === "human");
				if (!human) return;
				if (human !== game.me) game.swapControl(human);
				const seatNums = team.map((p: any) => (parseInt(p.dataset.position) || 0) + 1);
				let remaining = team.slice();
				const order: any[] = [];
				for (const num of seatNums) {
					if (remaining.length <= 1) {
						order.push(remaining[0]);
						break;
					}
					const names = remaining.map((p: any) => get.translation(p));
					const res = await human
						.chooseControl(names)
						.set("prompt", `布阵：请选择坐在 ${num} 号位的武将`)
						.set("ai", () => 0)
						.forResult();
					const pick = remaining[res.index ?? 0] || remaining[0];
					order.push(pick);
					remaining = remaining.filter((p: any) => p !== pick);
				}
				try {
					const slots = game.players.map((p: any, i: number) => (team.includes(p) ? i : -1)).filter(i => i >= 0);
					// 记录每个座位当前的视觉位置，稍后用 changeSeat 让头像真正换位
					const seatPositions = slots.map(i => game.players[i].dataset.position ?? String(i));
					const newPlayers = game.players.slice();
					slots.forEach((slot, k) => {
						newPlayers[slot] = order[k];
					});
					game.players.length = 0;
					game.players.push(...newPlayers);
					const n = game.players.length;
					game.players.forEach((pl: any, i: number) => {
						pl.nextSeat = game.players[(i + 1) % n];
						pl.previousSeat = game.players[(i - 1 + n) % n];
					});
					// 同步界面：让每个武将移动到对应座位
					order.forEach((p: any, k: number) => {
						try {
							p.changeSeat(seatPositions[k]);
						} catch (e) {
							console.error("changeSeat 失败", e);
						}
					});
					game.log(`布阵完成：${order.map((p: any) => get.translation(p)).join(" → ")}`);
					// 每个座位号对应武将
					order.forEach((p: any, k: number) => {
						game.log(`${seatNums[k]} 号位：${get.translation(p)}`);
					});
				} catch (e) {
					console.error("布阵失败", e);
				}
			};
			if (!testMode) {
				await arrangeFaction(s.axis);
				await arrangeFaction(s.allies);
			}

			// 布阵结束，移除座位编号
			game.players.forEach((p: any) => {
				const badge = p.querySelector && p.querySelector(".ww2-seat-num");
				if (badge) badge.remove();
			});

			// 以玩家（game.me）为 0 号位重新编号：保证自己的武将始终在屏幕最下方
			const recenterToHuman = () => {
				const me = game.me;
				if (!me || !game.players.includes(me)) return;
				const idx = game.players.indexOf(me);
				if (idx !== 0) {
					const rotated = [...game.players.slice(idx), ...game.players.slice(0, idx)];
					game.players.length = 0;
					game.players.push(...rotated);
				}
				const n = game.players.length;
				game.players.forEach((p: any, i: number) => {
					p.nextSeat = game.players[(i + 1) % n];
					p.previousSeat = game.players[(i - 1 + n) % n];
					try {
						p.changeSeat(String(i));
					} catch (e) {
						console.error("recenter changeSeat 失败", e);
					}
				});
				game.log(`座位已调整：${get.translation(me)} 在 0 号位（屏幕最下方）`);
			};
			// 测试模式保持稳定座位号（座位 i+1 ↔ game.players[i]），不做 recenter
			if (!isTestMode()) recenterToHuman();

			// 亮将顺序：主公先亮将，随后前锋亮将
			for (const [faction, team] of [
				["axis", s.axis],
				["allies", s.allies],
			] as const) {
				const label = faction === "axis" ? "轴心国" : "同盟国";
				const zhu = faction === "axis" ? s.axisZhu : s.alliesZhu;
				game.log(`${label}主帅亮将：${get.translation(zhu)}`);
				await game.delay(1);
				for (const vanguard of team.filter((p: any) => p !== zhu)) {
					game.log(`${label}前锋亮将：${get.translation(vanguard)}`);
					await game.delay(1);
				}
			}
		},

		// 3. 双方主帅抽牌比点数，决定先手（若选将前已决出则直接沿用）
		async () => {
			const s = state();
			if ((s as any).firstDecided) {
				if ((s as any).firstDrawLog) game.log((s as any).firstDrawLog);
				return;
			}
			const drawn = get.cards(2, true) as any[];
			const [c1, c2] = drawn;
			const n1 = c1 ? get.number(c1) : 0;
			const n2 = c2 ? get.number(c2) : 0;
			if (!isTestMode()) {
				s.firstFaction = n1 >= n2 ? "axis" : "allies";
			}
			game.log(`先手：同盟 ${n2} vs 轴心 ${n1}，${s.firstFaction === "axis" ? "轴心国" : "同盟国"}先行动${isTestMode() ? "（测试模式固定）" : ""}`);
		},

		// 4. 发初始手牌并进入自定义行动循环
		async event => {
			const s = state();
			const first = s.firstFaction === "axis" ? s.axisZhu : s.alliesZhu;
			const testCfg = (lib.config as any).ww2kill_test;
			const strictHands = !!((lib.config as any).ww2kill_testmode && testCfg && testCfg.strictHands && Array.isArray(testCfg.seats));
			if (strictHands) {
				// 面板指定手牌：留空正常发4张；填了4张则只获得这4张，不再额外发牌。
				for (let i = 0; i < game.players.length; i++) {
					const p = game.players[i];
					const seat = testCfg.seats[i];
					if (seat && Array.isArray(seat.hand) && seat.hand.length === 4) {
						for (const name of seat.hand) {
							let card = Array.from(((ui as any).cardPile as any).childNodes).find((el: any) => el.name === name);
							if (card) card.remove();
							else card = game.createCard(name);
							if (card) await p.gain(card, "gain2");
						}
					} else {
						await p.draw(4);
					}
				}
				game.log("【测试模式】按面板指定初始手牌");
			} else {
				await game.gameDraw(first, 4);
				// 自动化用例仍允许用少于4张的 hand 做“补齐”注入。
				if ((lib.config as any).ww2kill_testmode && testCfg && Array.isArray(testCfg.seats)) {
					for (let i = 0; i < game.players.length; i++) {
						const seat = testCfg.seats[i];
						if (!seat || !Array.isArray(seat.hand)) continue;
						for (const name of seat.hand) {
							const p = game.players[i];
							if (p.countCards("h", (c: any) => c.name === name) > 0) continue;
							const card = Array.from(((ui as any).cardPile as any).childNodes).find((el: any) => el.name === name);
							if (card) {
								card.remove();
								await p.gain(card, "gain2");
							}
						}
					}
					game.log("【测试模式】已补齐初始手牌");
				}
			}

			// 测试执行器：挂起，等待 window.__ww2Test.run 注入初始状态与行动计划
			if (isTestMode() && testCfg && testCfg.executor) {
				let resolveGate: (v?: any) => void = () => {};
				const promise = new Promise(resolve => (resolveGate = resolve));
				(_status as any).ww2TestGate = { promise, resolve: resolveGate };
				(_status as any).ww2TestReady = true;
				try {
					await Promise.race([promise, new Promise(resolve => setTimeout(resolve, 60000))]);
				} finally {
					(_status as any).ww2TestReady = false;
				}
			}

			await runLoop(event);
		},
	],


	config: {
		teamSize: {
			name: "阵营人数",
			init: 3,
			item: {
				3: "3v3（6 人）",
				4: "4v4（8 人）",
			},
			intro: "选择 3v3 或 4v4；4v4 为每阵营 4 人、共 8 人。",
		},
	},

	connect: {
		connect_team_size: {
			name: "阵营人数",
			init: "3",
			item: {
				3: "3v3（6 人）",
				4: "4v4（8 人）",
			},
			frequent: true,
			restart: true,
		},
	},

	translate: {
		axisallies: "同盟国vs轴心国",
		zhu: "主帅",
		feng: "前锋",
	},

	help: {},
};

export default mode;
