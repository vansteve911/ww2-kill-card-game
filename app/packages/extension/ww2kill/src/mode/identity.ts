/**
 * 二战杀·身份局（主公/忠臣/反贼/内奸）。
 *
 * 首版：5 人或 8 人，正常逐人回合；支持测试模式按座位指定武将/身份。
 */
import { lib, game, get, _status } from "noname";
import deckData from "../data/deck.json";
import { patchCixiong, patchZhuque, patchTengjia } from "./axisallies.js";
import { installMujianGift } from "../skills/index.js";
import { mountWaitingRoomBar, unmountWaitingRoomBar } from "../ui/waitingRoomBar.js";
import { setupGameOverConfirmControl } from "../ui/landing.js";
import { initOnlineArena } from "./onlineArena.js";
import {
	classifyCardBehavior,
	computeBlindIdentityAttitude,
	recordIdentityBehavior,
} from "../ai/identity-inference.js";

export const IDENTITY_MODE = "ww2identity";

const ALL_GROUPS = ["germany", "italy", "japan", "usa", "uk", "ussr", "china", "france"];
const IDENTITIES = ["zhu", "zhong", "fan", "nei"] as const;

function characterPool(): string[] {
	return Object.keys(lib.character).filter(id => {
		const c: any = lib.character[id];
		return c && typeof c.group === "string" && ALL_GROUPS.includes(c.group) && Array.isArray(c.skills);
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

function isTestMode(): boolean {
	return !!(lib.config as any).ww2kill_testmode;
}

function testConfig(): any {
	return (lib.config as any).ww2kill_test;
}

function testSeats(): any[] | null {
	const cfg = testConfig();
	return isTestMode() && cfg && Array.isArray(cfg.seats) ? cfg.seats : null;
}

function isOnlineGame(): boolean {
	return !!((_status as any).connectMode || (game as any).online || (game as any).onlineroom);
}

function isOnlineHost(): boolean {
	return !!((_status as any).connectMode && !(game as any).online && (game as any).onlineroom);
}

function configuredCount(): number {
	try {
		const ol = (lib as any).configOL;
		if (isOnlineGame() && ol) {
			const n = Number(ol.number);
			if (Number.isFinite(n) && n >= 5 && n <= 8) return n;
		}
		const cfg = (lib.config as any).mode_config?.[IDENTITY_MODE];
		const n = Number(cfg?.playerCount ?? (lib.config as any).ww2kill_identity_players ?? 5);
		return n >= 5 && n <= 8 ? n : 5;
	} catch (e) {
		return 5;
	}
}

function distribution(count: number): string[] {
	// 5~8 人身份配置：主公/忠臣/反贼/内奸
	switch (count) {
		case 6:
			return ["zhu", "zhong", "fan", "fan", "fan", "nei"];
		case 7:
			return ["zhu", "zhong", "zhong", "fan", "fan", "fan", "nei"];
		case 8:
			return ["zhu", "zhong", "zhong", "fan", "fan", "fan", "fan", "nei"];
		default:
			return ["zhu", "zhong", "fan", "fan", "nei"];
	}
}

function identityName(identity: string): string {
	return get.translation(identity) || identity;
}

function playerBySeat(seat: number): any {
	const all = game.players.concat(game.dead || []);
	return all.find((p: any) => p.storage && p.storage.ww2TestSeat === seat) || all[seat - 1];
}

function ensureControl(player: any): void {
	if (isOnlineGame()) return;
	if (player && player.storage.ww2Controller === "human" && game.me !== player && player.isAlive()) {
		game.swapControl(player);
	}
}

function finishIdentity(win: boolean | string): void {
	const done = (_status as any).ww2TestDone;
	if (done) {
		try {
			done.resolve();
		} catch (e) {}
		(_status as any).ww2TestDone = null;
	}
	game.showIdentity?.();
	game.over(win);
}

/** 身份胜负判定；返回 true 表示已结束。 */
function checkIdentityOver(): boolean {
	if ((_status as any).over) return true;
	const alive = game.players.filter((p: any) => p.isAlive());
	if (!alive.length) {
		finishIdentity("游戏平局");
		return true;
	}
	const lord = game.zhu;
	if (!lord || !lord.isAlive()) {
		if (alive.length === 1 && alive[0].identity === "nei") {
			game.log("主公阵亡，内奸成为最后的生还者，内奸获胜");
			finishIdentity(!!(game.me && game.me.identity === "nei"));
			return true;
		}
		game.log("主公阵亡，反贼获胜");
		finishIdentity(!!(game.me && game.me.identity === "fan"));
		return true;
	}
	const rebels = alive.filter((p: any) => p.identity === "fan");
	const spies = alive.filter((p: any) => p.identity === "nei");
	if (!rebels.length && !spies.length) {
		game.log("反贼与内奸全部阵亡，主公与忠臣获胜");
		finishIdentity(!!(game.me && (game.me.identity === "zhu" || game.me.identity === "zhong")));
		return true;
	}
	if (alive.length === 1 && alive[0].identity === "nei") {
		game.log("内奸成为最后的生还者，内奸获胜");
		finishIdentity(!!(game.me && game.me.identity === "nei"));
		return true;
	}
	return false;
}

/** 身份局通用运行时技能（与阵营模式共用部分核心规则） */
function installRuntime(): void {
	(lib.skill as any).ww2_identity_rules = {
		trigger: { global: "die" },
		forced: true,
		popup: false,
		filter(event: any, player: any) {
			// 只让击杀者自己的规则实例结算一次奖惩
			return !!(event.source && event.source === player);
		},
		async content(event: any, trigger: any, player: any) {
			const dead = trigger.player;
			const source = trigger.source;
			if (!dead) return;
			// 死亡后公开身份。
			if (dead.identity) {
				dead.setIdentity(dead.identity);
				dead.identityShown = true;
				dead.ai.shown = 1;
			}
			if (source && source !== dead) {
				if (dead.identity === "fan") {
					game.log(source, "击杀反贼", dead, "，摸三张牌");
					await source.draw(3);
				} else if (dead.identity === "zhong") {
					// 只有击杀忠臣才弃所有手牌和装备；击杀内奸无奖惩。
					game.log(source, "击杀", identityName(dead.identity), dead, "，弃置所有手牌和装备");
					await source.discard(source.getCards("he"));
				}
			}
			checkIdentityOver();
		},
	};
	// 身份局盲身份行为推断监听：根据单目标进攻/救护/造成伤害更新公开倾向分（群体牌不误判）。
	(lib.skill as any).ww2_identity_inference = {
		charlotte: true,
		forced: true,
		popup: false,
		silent: true,
		trigger: { player: ["useCardToPlayered", "damageSource"] },
		filter(event: any, player: any) {
			if (!player || player.isZhu || player.identityShown) return false;
			if (event.name === "useCardToPlayered") {
				return !!(event.target && event.target !== player && classifyCardBehavior(event.card?.name));
			}
			if (event.name === "damage") {
				const cardName = event.card?.name;
				if (cardName === "nanman" || cardName === "wanjian") return false;
				return !!(event.player && event.player !== player && (event.num || 0) > 0);
			}
			return false;
		},
		async content(event: any, trigger: any, player: any) {
			if (trigger.name === "useCardToPlayered") {
				const beh = classifyCardBehavior(trigger.card?.name);
				if (beh && trigger.target) {
					recordIdentityBehavior(player, trigger.target, beh.kind, beh.weight);
				}
			} else if (trigger.name === "damage" && trigger.player) {
				recordIdentityBehavior(player, trigger.player, "harm", 3 * Math.max(1, trigger.num || 1));
			}
		},
	};
	// 闪电战来源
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
	// 装甲集群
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
			game.playAudio("card", "male", "jiu");
			trigger.num = 0;
		},
	};
	(lib.skill as any).ww2_bairen_buff = {
		charlotte: true,
		trigger: { player: "useCardToPlayered" },
		forced: true,
		filter(event: any, player: any) {
			return !!(event.card && event.card.name === "sha" && get.color(event.card) === "black" && event.target && event.target !== player);
		},
		async content(event: any, trigger: any) {
			trigger.directHit = trigger.directHit || [];
			trigger.directHit.add(trigger.target);
		},
	};
	(lib.translate as any).ww2_bairen_buff = "白刃";
	// 逆袭
	(lib.skill as any).ww2_nixi_buff = {
		charlotte: true,
		trigger: { source: "damageBegin1" },
		forced: true,
		silent: true,
		popup: false,
		filter(event: any, player: any) {
			return !!(event.num > 0 && event.player && event.player.hasMark && event.player.hasMark("ww2_nixi_mark") && player.hasSkill("ww2_nixi"));
		},
		async content(event: any, trigger: any) {
			trigger.num++;
		},
	};
	(lib.skill as any).ww2_nixi_clear = {
		charlotte: true,
		trigger: { source: "damageSource" },
		forced: true,
		silent: true,
		popup: false,
		filter(event: any, player: any) {
			return !!(event.num > 0 && event.player && event.player.hasMark && event.player.hasMark("ww2_nixi_mark") && player.hasSkill("ww2_nixi"));
		},
		async content(event: any, trigger: any) {
			trigger.player.removeMark("ww2_nixi_mark", 1, false);
		},
	};
	// 和谈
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
	(lib.skill as any).ww2_damage_cancel_clear = {
		trigger: { player: "phaseEnd" },
		forced: true,
		silent: true,
		popup: false,
		async content(event: any, trigger: any, player: any) {
			delete player.storage.ww2HetanActive;
		},
	};
	// 煽动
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
			if (player.storage.ww2ShendongFrom) trigger.source = player.storage.ww2ShendongFrom;
		},
	};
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
	(lib.skill as any).ww2_denglu_damage = {
		charlotte: true,
		trigger: { source: "damageSource" },
		forced: true,
		silent: true,
		popup: false,
		filter(event: any) {
			return !!(event.player && event.player.countCards("e") > 0);
		},
		async content(event: any, trigger: any) {
			const cards = trigger.player.getCards("e");
			if (cards.length) await trigger.player.discard(cards[0]);
		},
	};
	patchCixiong();
	patchZhuque();
	patchTengjia();
	installMujianGift();
}

const RUNTIME_SKILLS = ["ww2_identity_rules", "ww2_identity_inference", "ww2_shandian_mark", "ww2_jiu", "ww2_jiu_guard", "ww2_hetan_damage", "ww2_damage_cancel_clear", "ww2_nixi_buff", "ww2_nixi_clear", "ww2_mujian_gift", "ww2_voice_cues"];
function addRuntimeSkills(player: any): void {
	for (const s of RUNTIME_SKILLS) {
		try {
			player.addSkill(s);
		} catch (e) {}
	}
}

/** p.init / 早期加技能时 playerid 可能尚未就绪；补注册触发器。 */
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

function chooseCharacterFor(player: any, pool: string[], used: Set<string>, lord: boolean): string {
	const available = pool.filter(id => !used.has(id));
	const cands = (lord ? available.filter(hasZhuSkill) : []).concat(available.filter(id => !hasZhuSkill(id)));
	const list = cands.length ? cands : available.length ? available : pool;
	return list[Math.floor(Math.random() * list.length)];
}

const mode: any = {
	name: IDENTITY_MODE,

	init() {},

	get: {
		rawAttitude(from: any, to: any) {
			if (!from || !to) return 0;
			if (isTestMode()) {
				const a = from.identity;
				const b = to.identity;
				if (a === "zhu" || a === "zhong") return b === "fan" || b === "nei" ? -6 : b === "zhu" || b === "zhong" ? 6 : 0;
				if (a === "fan") return b === "zhu" || b === "zhong" ? -6 : b === "fan" ? 5 : 0;
				if (a === "nei") return b === "zhu" ? 0 : -2;
				return 0;
			}
			return computeBlindIdentityAttitude(from, to, game.players || [], game.dead || []);
		},
	},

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
			const alive = game.players.filter((p: any) => p.isAlive());
			if (!alive.length) return null;
			const lord = game.zhu;
			if (!lord || !lord.isAlive()) {
				if (alive.length === 1 && alive[0].identity === "nei") {
					return player?.identity === "nei";
				}
				return player?.identity === "fan";
			}
			const rebels = alive.filter((p: any) => p.identity === "fan");
			const spies = alive.filter((p: any) => p.identity === "nei");
			if (!rebels.length && !spies.length) {
				return player?.identity === "zhu" || player?.identity === "zhong";
			}
			if (alive.length === 1 && alive[0].identity === "nei") {
				return player?.identity === "nei";
			}
			return null;
		},
		getState() {
			const state: Record<string, any> = {};
			for (const id in (lib as any).playerOL) {
				const p = (lib as any).playerOL[id];
				if (!p) continue;
				const shown = !!(p.identityShown || p.isZhu);
				state[id] = {
					isZhu: !!p.isZhu,
					shown,
					identity: shown ? p.identity : undefined,
					controller: p.storage?.ww2Controller,
				};
			}
			return state;
		},
		updateState(state: Record<string, any>) {
			const myId = (game as any).onlineID || (game as any).me?.playerid;
			for (const id in state) {
				const p = (lib as any).playerOL[id];
				if (!p) continue;
				const s = state[id] || {};
				p.isZhu = !!s.isZhu;
				if (s.controller) {
					p.storage = p.storage || {};
					p.storage.ww2Controller = s.controller;
				}
				if (s.shown && s.identity) {
					p.identity = s.identity;
					p.identityShown = true;
					try { p.setIdentity(s.identity); } catch {}
				} else if (id !== myId && !p.identityShown) {
					try { p.setIdentity("cai"); } catch {}
				}
			}
		},
		getIdentityList(player: any) {
			if (player.identityShown) return;
			if (player === game.me) return;
			return { zhong: "忠", fan: "反", nei: "内", cai: "猜" };
		},
		showIdentity() {
			for (const p of game.players.concat(game.dead || [])) {
				p.identityShown = true;
				try { p.setIdentity(p.identity); } catch {}
			}
			if (isOnlineHost()) {
				const infos = game.players.concat(game.dead || []).map((p: any) => ({
					id: p.playerid,
					isZhu: !!p.isZhu,
					shown: true,
					identity: p.identity,
					skipZhuHp: true,
				}));
				for (const client of ((lib as any).node?.clients || [])) {
					try { client.send("ww2_identity_sync", { infos }); } catch {}
				}
				try { (game as any).syncState?.(); } catch {}
			}
		},
	},

	element: {
		player: {
			isZhu2() {
				return !!(this as any).isZhu;
			},
		},
	},

	start: [
		async () => {
			const seats = testSeats();
			let count = seats && seats.length >= 5 && seats.length <= 8 ? seats.length : configuredCount();
			(_status as any).ww2Identity = { count, testSeats: seats };
			lib.card.list = (deckData as any[]).map(c => [...c]);
			if (isOnlineHost()) {
				(lib as any).configOL.number = count;
				mountWaitingRoomBar({ isHost: true, modeLabel: `身份 ${count} 人` });
				await game.waitForPlayer();
				unmountWaitingRoomBar();
				const olNum = Number((lib as any).configOL?.number);
				if (Number.isFinite(olNum) && olNum >= 5 && olNum <= 8) count = olNum;
				(_status as any).ww2Identity = { count, testSeats: null };
				initOnlineArena(count, IDENTITY_MODE);
			} else {
				game.prepareArena(count);
				for (const p of game.players) p.getId();
			}
			installRuntime();

			const onlineHost = isOnlineHost();
			for (const p of game.players) {
				p.identity = "fan";
				p.isZhu = false;
				p.identityShown = false;
				p.storage = p.storage || {};
				p.storage.ww2Controller = onlineHost
					? p === game.me || !!p.ws
						? "human"
						: "ai"
					: p === game.me || (lib.config as any).ww2kill_hotseat
						? "human"
						: "ai";
			}

			const identities: string[] = seats
				? seats.map((s: any) => (IDENTITIES.includes(s.identity) ? s.identity : "fan"))
				: shuffle(distribution(count));
			if (!identities.includes("zhu")) identities[0] = "zhu";

			const players = game.players.slice(0);
			const used = new Set<string>();
			const pool = shuffle(characterPool());
			const soloAI = !!(lib.config as any).ww2kill_test?.soloAI;

			// 先为全体角色写入身份与控制权，使玩家选将时即可看到主公位置与本人身份。
			for (let i = 0; i < players.length; i++) {
				const p = players[i];
				const identity = identities[i] || "fan";
				p.identity = identity;
				p.isZhu = identity === "zhu";
				p.identityShown = p.isZhu;
				if (p.isZhu || p === game.me) {
					p.setIdentity(identity);
				} else {
					// 身份局只有主公与本人可见身份；其他角色保持未知。
					if (p.node?.identity?.firstChild) p.node.identity.firstChild.innerHTML = "";
					if (p.node?.identity?.dataset) p.node.identity.dataset.color = "";
				}
				p.ai.shown = p.isZhu ? 1 : 0;
				p.storage.ww2IdentityBias = 0;
				if (seats) p.storage.ww2TestSeat = i + 1;
				p.storage.ww2Controller = onlineHost
					? p === game.me || !!p.ws
						? "human"
						: "ai"
					: seats
						? soloAI
							? p === game.me || i === 0
								? "human"
								: "ai"
							: "human"
						: p === game.me || (lib.config as any).ww2kill_hotseat
							? "human"
							: "ai";
			}

			// 正常开局由主公先选将，其余角色随后选将；测试模式保持座位顺序。
			const pickOrder = seats
				? players.map((_, i) => i)
				: [
						...players.map((p, i) => (p.isZhu ? i : -1)).filter(i => i >= 0),
						...players.map((p, i) => (!p.isZhu ? i : -1)).filter(i => i >= 0),
					];

			const pendingPicks = new Map<any, string>();
			for (const i of pickOrder) {
				const p = players[i];
				const identity = p.identity;
				const cfgChar = seats && seats[i] && seats[i].char;
				let char = cfgChar && (lib.character as any)[cfgChar] ? cfgChar : "";
				if (!char) {
					const available = pool.filter(id => !used.has(id));
					const candidates = (p.isZhu ? available.filter(hasZhuSkill) : []).concat(available.filter(id => !hasZhuSkill(id)));
					const list = (candidates.length ? candidates : available.length ? available : pool).slice(0, 3);
					if (p.storage.ww2Controller === "human" && list.length) {
						if (!onlineHost && p !== game.me) game.swapControl(p);
						if (typeof document !== "undefined" && !document.getElementById("ww2-landing")) {
							document.body.classList.remove("ww2-boot");
						}
						const names = list.map((id: string) => get.translation(id));
						const res = await p.chooseControl(names).set("prompt", `你的角色是「${identityName(identity)}」，请选择你的角色`).set("ai", () => 0).forResult();
						char = list[res.index ?? 0] || list[0];
					} else {
						char = chooseCharacterFor(p, pool, used, p.isZhu);
					}
				}
				used.add(char);
				pendingPicks.set(p, char);
			}
			for (const p of players) {
				const char = pendingPicks.get(p);
				if (char) p.init(char);
				addRuntimeSkills(p);
				registerSkillTriggers(p);
			}

			const lord = players.find((p: any) => p.isZhu);
			game.zhu = lord;
			game.zhong = players.find((p: any) => p.identity === "zhong");
			if (lord) {
				lord.maxHp += 1;
				lord.hp += 1;
			}
			for (const p of players) p.update();
			if (onlineHost) {
				// 按客机视角分别下发：仅暴露主公、已亮身份角色以及客机自身身份。
				for (const client of ((lib as any).node?.clients || [])) {
					const infos = players.map((p: any) => {
						const visible = !!(p.isZhu || p.identityShown || p.playerid === client.id);
						return {
							id: p.playerid,
							char: p.name,
							isZhu: !!p.isZhu,
							shown: !!(p.isZhu || p.identityShown),
							identity: visible ? p.identity : "",
							controller: p.storage?.ww2Controller,
						};
					});
					try { client.send("ww2_identity_sync", { infos }); } catch {}
				}
				try { (game as any).syncState?.(); } catch {}
			}
			const testCfg = testConfig();
			const strictHands = !!(isTestMode() && testCfg && testCfg.strictHands && Array.isArray(testCfg.seats));
			// 身份局初始手牌：普通模式每名角色 4 张；测试面板指定4张时不再发牌。
			for (let i = 0; i < players.length; i++) {
				const p = players[i];
				if (!p.isAlive()) continue;
				const seat = strictHands ? testCfg.seats[i] : null;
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
			game.log(`身份局：${count} 人，主公为 ${get.translation(lord)}`);

			// 测试执行器：挂起，等待 window.__ww2Test.run 注入初始状态与行动计划
			if (isTestMode() && testConfig()?.executor) {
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
		},
		async () => {
			const plan = (_status as any).ww2TestPlan;
			if (plan && (Array.isArray(plan.turns) || Array.isArray(plan.actors))) {
				try {
					for (const seat of plan.dying || []) {
						const dying = playerBySeat(seat);
						if (dying && dying.isAlive() && dying.hp <= 0) {
							ensureControl(dying);
							await dying.dying();
							checkIdentityOver();
						}
					}
					const turns = Array.isArray(plan.turns) && plan.turns.length ? plan.turns : (plan.actors || []).map((seat: number) => ({ seat, phases: null }));
					for (const turn of turns) {
						if ((_status as any).over) break;
						const actor = playerBySeat(turn.seat);
						if (!actor || !actor.isAlive()) continue;
						ensureControl(actor);
						if (!turn.phases || !turn.phases.length) {
							await actor.phase();
						} else {
							const phaseEvent = game.createEvent("phase", false);
							phaseEvent.player = actor;
							phaseEvent.phaseList = turn.phases.slice();
							phaseEvent.setContent("phase");
							phaseEvent.forceDie = true;
							phaseEvent.includeOut = true;
							await phaseEvent;
						}
						checkIdentityOver();
						await game.delay(0);
					}
				} catch (e) {
					console.error("身份局测试执行失败", e);
				} finally {
					const done = (_status as any).ww2TestDone;
					if (done) done.resolve();
				}
				return;
			}

			let guard = 0;
			while (!(_status as any).over && guard++ < 500) {
				if (checkIdentityOver()) break;
				// 身份局每轮从主公开始顺时针行动。
				const zhuIdx = game.zhu ? game.players.indexOf(game.zhu) : 0;
				const ordered = zhuIdx > 0
					? [...game.players.slice(zhuIdx), ...game.players.slice(0, zhuIdx)]
					: game.players.slice();
				const alive = ordered.filter((p: any) => p.isAlive());
				if (!alive.length) break;
				let acted = 0;
				for (const p of alive) {
					if ((_status as any).over) break;
					if (!p.isAlive()) continue;
					ensureControl(p);
					await p.phase();
					checkIdentityOver();
					acted++;
				}
				if (!acted) break;
				game.updateRoundNumber?.();
			}
		},
	],

	config: {
		playerCount: {
			name: "身份局人数",
			init: 5,
			item: {
				5: "5 人：1 主 1 忠 2 反 1 内",
				8: "8 人：1 主 2 忠 4 反 1 内",
			},
			intro: "选择身份局人数。",
		},
	},

	connect: {
		connect_player_number: {
			name: "游戏人数",
			init: "5",
			item: {
				5: "五人",
				6: "六人",
				7: "七人",
				8: "八人",
			},
			frequent: true,
			restart: true,
		},
	},

	translate: {
		ww2identity: "二战杀·身份局",
		zhu: "主公",
		zhong: "忠臣",
		fan: "反贼",
		nei: "内奸",
	},
};

export default mode;
