/**
 * 技能实现（覆盖 data/skills.json 中的占位对象）。
 *
 * M1 先落地「无交互、低风险」的锁定技；其余技能按同一模板逐步补齐。
 * 键为技能 id，值为无名杀技能定义。
 */
import { lib, game, get, ui, _status } from "noname";
import { logGive, logJudge, logSwap } from "../core/log.js";
import { enemyTargetUseScore, isAlly, isEnemy, scoreAllyTarget, scoreEnemyTarget } from "../ai/helpers.js";
import { jiemiCardScore, shouldUseJiemiTarget } from "../ai/card-policies.js";
import {
	bestXuedanSuit,
	discardScore,
	judgeBaseResult,
	judgeSuitIndex,
	pickJudgeSuit,
	planXuedan,
	shouldTakeDamageForAlly,
	shouldUseBairen,
	shouldUseJiewei,
	shouldUseMianzui,
	shouldUseQingye,
	shouldUseQinshangongrong,
	shouldUseQitu,
} from "../ai/policies.js";
import {
	diaoqianGiveScore,
	diaoqianTargetScore,
	giveAwayScore,
	jiuhuoGiveScore,
	jiuhuoTargetScore,
	mujianShaScore,
	pickMujianSha,
	pickMujianShan,
	shouldAllyRespondYoubang,
	shouldAllySwapXuanyan,
	shouldGiveMujianShan,
	shouldGiveMujianSha,
	shouldQinhuangGive,
	shouldUseDiaoqian,
	shouldUseJiuhuo,
	shouldUseXietiao,
	shouldUseXuanyan,
	shouldUseYoubang,
	xietiaoGiveScore,
	xietiaoTargetScore,
	youbangDiscardScore,
	youbangRespondScore,
	xuanyanGiveScore,
	xuanyanShowScore,
	xuanyanTypeIndex,
} from "../ai/support-policies.js";

/** 判定结果的颜色/花色：不同版本可能放在 judgeResult 或顶层 */
function judgeColorOf(result: any): string | undefined {
	return result?.judgeResult?.color || result?.color;
}
function judgeSuitOf(result: any): string | undefined {
	return result?.judgeResult?.suit || result?.suit;
}
/** 给角色挂一次性免伤标记（由全局技能 ww2_hetan_damage 消费） */
function shieldNextDamage(player: any): void {
	if (player) player.storage.ww2HetanActive = true;
}

function triggerInJudgePhase(event: any): boolean {
	try {
		return !!(event && event.getParent && event.getParent("phaseJudge"));
	} catch (e) {
		return false;
	}
}

/** 母舰的“给闪”响应技能：运行时注册，避免增加包内技能数。 */
export function installMujianGift(): void {
	if ((lib.skill as any).ww2_mujian_gift) return;
	(lib.skill as any).ww2_mujian_gift = {
		forced: true,
		trigger: { global: ["chooseToUseBegin", "chooseToRespondBegin"] },
		filter(event: any, player: any) {
			if (!player.hasSkill("ww2_mujian")) return false;
			const target = event.player;
			if (!target || target === player || !target.isAlive()) return false;
			if (player.distanceTo(target) !== 1) return false;
			if (event.__ww2MujianGift) return false;
			if (player.countCards("h", (c: any) => c.name === "shan") === 0) return false;
			try {
				if (event.type === "respondShan") return true;
				return !!(event.filterCard && event.filterCard({ name: "shan" }, target, event));
			} catch (e) {
				return false;
			}
		},
		async content(event: any, trigger: any, player: any) {
			const target = trigger.player;
			const yes = await player
				.chooseBool(`【母舰】是否将一张【闪】交给${get.translation(target)}？`)
				.set("ai", () => shouldGiveMujianShan(player, target))
				.forResult();
			if (!yes.bool) return;
			const shan = player.getCards("h", (c: any) => c.name === "shan");
			if (!shan.length) return;
			// 优先交出价值最低的【闪】，把关键闪留在自己手里
			const gift = pickMujianShan(player) || shan[0];
			trigger.__ww2MujianGift = true;
			await player.give(gift, target);
			game.log(player, "发动【母舰】，将一张【闪】交给", target);
		},
	};
}

function hasArmorOrVehicle(player: any): boolean {
	return player.countCards("e", (card: any) => ["equip2", "equip3", "equip4"].includes(get.subtype(card))) > 0;
}

function jiefangKey(): string {
	const current: any = (_status as any).currentPhase;
	const id = current && (current.playerid ?? current.name ?? current.dataset?.position);
	return `${(game as any).roundNumber || 0}:${id || ""}`;
}
function jiefangTargetId(target: any): string {
	return String(target && (target.playerid ?? target.name ?? target.dataset?.position) || "");
}

function kuangwangNumber(card: any): number {
	return typeof (get as any).number === "function" ? (get as any).number(card) : Number(card?.number);
}
function findKuangwangPair(player: any): any[] | null {
	const cards = player.getCards("h");
	for (let i = 0; i < cards.length; i++) {
		for (let j = i + 1; j < cards.length; j++) {
			if (Math.abs(kuangwangNumber(cards[i]) - kuangwangNumber(cards[j])) === 1) return [cards[i], cards[j]];
		}
	}
	return null;
}

function voiceTargets(event: any): any[] {
	return (event && (event.targets || (event.target ? [event.target] : []))) || [];
}
const CUE_AUDIO: Record<string, string> = {
	ww2_kongxi: "ext:ww2kill/audio/skill:2",
	ww2_chutao: "ext:ww2kill/audio/skill:2",
	ww2_hetan: "ext:ww2kill/audio/skill:2",
	ww2_hongliu: "ext:ww2kill/audio/skill:2",
	ww2_mengjin: "ext:ww2kill/audio/skill:2",
	ww2_dixi: "ext:ww2kill/audio/skill:2",
	ww2_shenxian: "ext:ww2kill/audio/skill:2",
	ww2_hanhen: "ext:ww2kill/audio/skill:2",
	ww2_suijing: "ext:ww2kill/audio/skill:2",
};
function voiceSkill(player: any, skill: string): void {
	if (!player || !player.isAlive || !player.isAlive() || !player.hasSkill(skill)) return;
	try {
		(game as any).trySkillAudio(skill, player, true, null, { audio: CUE_AUDIO[skill] }, []);
	} catch (e) {
		console.warn("[二战杀] 主动技能语音触发失败", skill, e);
	}
}
function voiceOnce(player: any, key: string, active: boolean): boolean {
	if (!player.storage) player.storage = {};
	if (!active) {
		delete player.storage[key];
		return false;
	}
	if (player.storage[key]) return false;
	player.storage[key] = true;
	return true;
}
function voiceOutOfRange(player: any, target: any): boolean {
	try {
		return target && target !== player && player.distanceTo(target) > player.getAttackRange();
	} catch (e) {
		return false;
	}
}

/** 督战后的保护：被督战者自减体力后，下一轮不再被选为督战目标。 */
export function duzhanSkipActive(target: any, round: number = Number((game as any).roundNumber) || 0): boolean {
	const until = Number(target?.storage?.ww2DuzhanSkipUntil) || 0;
	return until > 0 && round <= until;
}

/** 督战冷却：本轮有人因督战自减体力后，下轮斯大林不再发动督战。 */
export function duzhanCooldownActive(player: any, round: number = Number((game as any).roundNumber) || 0): boolean {
	const until = Number(player?.storage?.ww2DuzhanCooldownUntil) || 0;
	return until > 0 && round <= until;
}

/** 督战三选一的 AI 优先级：出杀 > 给锦囊 > 最后才自减体力。 */
export function duzhanOptionIndex(options: string[]): number {
	const shaIndex = options.indexOf("对指定角色出【杀】");
	if (shaIndex >= 0) return shaIndex;
	const trickIndex = options.indexOf("给斯大林一张锦囊牌");
	if (trickIndex >= 0) return trickIndex;
	return options.length - 1;
}

export const skillImpl: Record<string, any> = {
	/** 通用可见标记（挂给任意角色，不需要该角色拥有技能）。 */
	ww2_nixi_mark: {
		mark: true,
		marktext: "逆",
		intro: { name: "逆袭", content: "麦克阿瑟对其造成伤害时伤害+1。" },
	},
	ww2_tongyi_mark: {
		mark: true,
		marktext: "统",
		intro: { name: "统一战线", content: "本回合与毛泽东共享攻击范围。" },
	},
	ww2_yuanmou_mark: {
		mark: true,
		marktext: "谋",
		intro: { name: "远谋", content: "武将牌上有一张“远谋”牌。" },
	},
	/** 科涅夫·坚壁：锁定技，你不能成为【焦土攻势】的目标。 */
	ww2_jianbi: {
		audio: "ext:ww2kill/audio/skill:2",
		locked: true,
		mod: {
			targetEnabled(card, player, target) {
				if (card && card.name === "guohe") {
					return false;
				}
			},
		},
	},

	/** 科涅夫·清野：当你受到伤害时，可以弃两张装备牌抵消一点伤害。 */
	ww2_qingye: {
		audio: "ext:ww2kill/audio/skill:2",
		trigger: { player: "damageBegin3" },
		filter(event, player) {
			return event.num > 0 && player.countCards("e") >= 2;
		},
		async cost(event, trigger, player) {
			// 致命/低血才拆装备；否则 AI 直接放弃（返回 bool:false）
			const use = shouldUseQingye(player, trigger.num);
			event.result = await player
				.chooseToDiscard({
					prompt: "弃置两张装备牌，抵消1点伤害",
					selectCard: [2, 2],
					position: "e",
					filterCard: (card: any) => get.type(card) === "equip",
				})
				.set("ai", (card: any) => (use ? discardScore(card, player) : 0))
				.forResult();
		},
		async content(event, trigger, player) {
			await player.discard(event.cards);
			trigger.num = Math.max(0, trigger.num - 1);
		},
		ai: {
			maixie_defend: true,
		},
	},


	/**
	 * 巴顿·血胆：出牌阶段限一次，弃两张同花色手牌或自减1点体力；
	 * 本回合你的下一次伤害 +1（原效果为「无法被抵消」，此处按可玩性近似实现）。
	 */
	ww2_xuedan: {
		audio: "ext:ww2kill/audio/skill:2",
		trigger: { global: "useCard" },
		usable: 1,
		filter(event, player) {
			if (!(event.card && ["shan", "wuxie"].includes(event.card.name))) return false;
			if (event.player === player) return false;
			return _status.currentPhase === player;
		},
		check(event, player) {
			// AI 是否发动：有同花色牌就弃牌；没有则只在关键伤害时卖血，1 体力不卖
			return planXuedan(player, event.player, player.getCards("h")) !== "decline";
		},
		async content(event, trigger, player) {
			const target = trigger.player;
			const hand = player.getCards("h");
			const plan = planXuedan(player, target, hand);
			if (plan === "decline") return;
			const suits = ["spade", "heart", "club", "diamond"];
			const labels = ["♠ 黑桃", "♥ 红桃", "♣ 梅花", "♦ 方块"];
			const pairSuits = suits.filter(suit => hand.filter((c: any) => get.suit(c) === suit).length >= 2);
			let payWithHp = false;
			if (!pairSuits.length) {
				if (plan !== "hp") return;
				payWithHp = true;
			} else {
				const choice = await player
					.chooseControl("弃两张同花色手牌", "自减1点体力")
					.set("prompt", "【血胆】选择费用")
					.set("ai", () => (plan === "hp" ? 1 : 0))
					.forResult();
				payWithHp = choice.index !== 0;
				if (!payWithHp) {
					const availableLabels = labels.filter((_, i) => pairSuits.includes(suits[i]));
					const availableSuits = suits.filter(suit => pairSuits.includes(suit));
					const pickSuit = bestXuedanSuit(hand, player);
					const pickIndex = Math.max(0, availableSuits.indexOf(pickSuit ?? ""));
					const suitPick = await player
						.chooseControl(availableLabels)
						.set("prompt", "【血胆】选择弃牌花色")
						.set("ai", () => pickIndex)
						.forResult();
					const pickedLabel = suitPick.control;
					const suit = suits[labels.indexOf(pickedLabel)] || pickSuit || pairSuits[0];
					const discard = await player
						.chooseToDiscard("【血胆】弃置两张同花色手牌", 2, "h", (c: any) => get.suit(c) === suit)
						.set("ai", (card: any) => discardScore(card, player))
						.forResult();
					if (!discard || !discard.bool) return;
				}
			}
			if (payWithHp) await player.loseHp();
			if (target && target.isAlive()) {
				await target.damage({ num: 1, source: player, nocard: true });
			}
		},
		ai: { order: 6, result: { target: 1 } },
	},
	/** 隆美尔·压制：目标手牌数 >= 你的体力值，或 <= 你的攻击范围时，你的【杀】不可被闪避。 */
	ww2_yazhi: {
		audio: "ext:ww2kill/audio/skill:2",
		locked: true,
		forced: true,
		trigger: { player: "useCardToPlayered" },
		filter(event, player) {
			if (!event.card || event.card.name !== "sha" || !event.target || event.target === player) {
				return false;
			}
			const target = event.target;
			return target.countCards("h") >= player.hp || target.countCards("h") <= player.getAttackRange();
		},
		async content(event, trigger, player) {
			trigger.directHit.add(trigger.target);
		},
		ai: { directHit_ai: true },
	},

	/** 罗科索夫斯基·洪流：出牌阶段使用【装甲集群】后，本回合【杀】/【会战】伤害+1。 */
	ww2_hongliu: {
		locked: true,
		forced: true,
		trigger: { player: "useCardAfter" },
		filter(event, player) {
			return !!(event.card && event.card.name === "jiu");
		},
		async content(event, trigger, player) {
			player.addTempSkill("ww2_hongliu_buff", "phaseEnd");
		},
		subSkill: {
			buff: {
				charlotte: true,
				forced: true,
				silent: true,
				popup: false,
				trigger: { source: "damageBegin1" },
				filter(event, player) {
					return !!(event.card && (event.card.name === "sha" || event.card.name === "juedou"));
				},
				async content(event, trigger, player) {
					// 装甲集群自身的 +1 已经计入时，洪流只保证伤害为 2，不再叠成 3。
					trigger.num = Math.max(trigger.num, 2);
				},
			},
		},
	},

	/** 华西列夫斯基·围剿：指定手牌数超过你体力值的角色，展示其一张手牌；若你有同花色手牌交给他，则其翻面。 */
	ww2_weijiao: {
		audio: "ext:ww2kill/audio/skill:2",
		enable: "phaseUse",
		usable: 1,
		filter(event, player) {
			return player.countCards("h") > 0 && game.hasPlayer((t: any) => t !== player && t.isAlive() && t.countCards("h") > player.hp);
		},
		filterTarget(card, player, target) {
			return target !== player && target.isAlive() && target.countCards("h") > player.hp && player.countCards("h") > 0;
		},
		async content(event, trigger, player) {
			const target = event.targets[0];
			if (!target || target === player) return;
			const show = await target.chooseCard("【围剿】选择一张手牌展示", "h", 1).forResult();
			const theirCard = show && show.cards && show.cards[0];
			if (!theirCard) return;
			await target.showCards(theirCard);
			game.log(target, "展示了", theirCard);
			const suit = get.suit(theirCard);
			const mine = player.getCards("h").filter(c => get.suit(c) === suit);
			if (!mine.length) return;
			const give = await player
				.chooseCard(`【围剿】选择一张${get.translation(suit)}手牌交给${get.translation(target)}`, "h", 1)
				.set("filterCard", (card: any) => get.suit(card) === suit)
				.set("ai", (card: any) => discardScore(card, player))
				.forResult();
			const chosen = give && give.cards && give.cards[0];
			if (!chosen) return;
			await player.give(chosen, target);
			logGive(player, target, [chosen], "ww2_weijiao");
			await target.turnOver();
		},
		ai: {
			order: 4,
			result: {
				target_use: (p: any, t: any) => {
					// 已翻面的敌人再围剿会帮其翻回正面，收益为 0。
					if (isEnemy(p, t) && t.isTurnedOver?.()) return 0;
					return enemyTargetUseScore(p, t, { control: true });
				},
			},
		},
	},

	/** 戴高乐·含恨：锁定技，不能使用会战、装甲集群和武器牌。 */
	ww2_hanhen: {
		locked: true,
		mod: {
			cardEnabled(card: any, player: any) {
				const name = get.name(card, player);
				if (name === "juedou" || name === "jiu") return false;
				if (get.subtype(card, player) === "equip1") return false;
			},
		},
		// 技能/效果直接调用 equip 时拦截；弃牌阶段的语音由 ww2_voice_cues 处理。
		trigger: { player: "equipAfter" },
		forced: true,
		silent: true,
		popup: false,
		filter(event: any, player: any) {
			return !!(event.cards && event.cards.some((c: any) => get.subtype(c, player) === "equip1"));
		},
		async content(event: any, trigger: any) {
			trigger.cancel();
		},
	},

	/** 戴高乐·救亡：限定技，濒死时弃所有牌、复原、摸3、回3、换技能。 */
	ww2_jiuwang: {
		audio: "ext:ww2kill/audio/skill:1",
		limited: true,
		trigger: { player: "dying" },
		filter(event: any, player: any) {
			return player.hp <= 0;
		},
		async cost(event: any, trigger: any, player: any) {
			event.result = await player.chooseBool("是否发动【救亡】？").set("ai", () => true).forResult();
		},
		async content(event: any, trigger: any, player: any) {
			player.awakenSkill("ww2_jiuwang");
			await player.discard(player.getCards("hej"));
			if (player.isTurnedOver()) await player.turnOver();
			if (player.isLinked()) await player.link();
			player.removeSkill("ww2_hanhen");
			player.addSkill("ww2_jiefang");
			player.hp = Math.min(3, player.maxHp);
			player.update();
			await player.draw(3);
		},
	},

	/** 戴高乐·解放：其他角色杀结算后，每回合每名角色限一次，立即对其出杀。 */
	ww2_jiefang: {
		audio: "ext:ww2kill/audio/skill:2",
		charlotte: true,
		trigger: { global: "useCardAfter" },
		filter(event: any, player: any) {
			if (!(event.card && event.card.name === "sha")) return false;
			const targets = (event.targets || (event.target ? [event.target] : [])).filter((t: any) => t && t !== player && t.isAlive());
			if (!targets.length) return false;
			const key = jiefangKey();
			const used = player.storage.ww2JiefangKey === key ? player.storage.ww2JiefangUsed || [] : [];
			return targets.some((t: any) => !used.includes(jiefangTargetId(t)) && player.getCards("h", (c: any) => c.name === "sha").some((c: any) => player.canUse(c, t)));
		},
		check(event: any, player: any) {
			const key = jiefangKey();
			const used = player.storage.ww2JiefangKey === key ? player.storage.ww2JiefangUsed || [] : [];
			const targets = (event.targets || (event.target ? [event.target] : [])).filter((t: any) => t && t !== player && t.isAlive());
			// AI 仅对敌方目标发动【解放】，绝不误杀队友。
			return targets.some(
				(t: any) =>
					isEnemy(player, t) &&
					!used.includes(jiefangTargetId(t)) &&
					player.getCards("h", (c: any) => c.name === "sha").some((c: any) => player.canUse(c, t))
			);
		},
		async content(event: any, trigger: any, player: any) {
			const key = jiefangKey();
			if (player.storage.ww2JiefangKey !== key) {
				player.storage.ww2JiefangKey = key;
				player.storage.ww2JiefangUsed = [];
			}
			const used: string[] = player.storage.ww2JiefangUsed || (player.storage.ww2JiefangUsed = []);
			const targets = (trigger.targets || (trigger.target ? [trigger.target] : [])).filter(
				(t: any) =>
					t &&
					t !== player &&
					t.isAlive() &&
					!used.includes(jiefangTargetId(t)) &&
					player.getCards("h", (c: any) => c.name === "sha").some((c: any) => player.canUse(c, t))
			);
			const enemyTargets = targets.filter((t: any) => isEnemy(player, t));
			const pool = enemyTargets.length ? enemyTargets : targets;
			const target = pool.sort((a: any, b: any) => scoreEnemyTarget(player, b, { sha: true }) - scoreEnemyTarget(player, a, { sha: true }))[0];
			if (!target) return;
			const sha = player.getCards("h", (c: any) => c.name === "sha").find((c: any) => player.canUse(c, target));
			if (!sha) return;
			used.push(jiefangTargetId(target));
			player.storage.ww2JiefangMarkUsed = true;
			await player.useCard(sha, target, false);
		},
	},

	/** 丘吉尔·防空：未装备防具时，远距离角色的【杀】先判定，红牌视为闪；黑牌再正常出闪。 */
	ww2_fangkong: {
		audio: "ext:ww2kill/audio/skill:2",
		trigger: { player: ["chooseToRespondBegin", "chooseToUseBegin"] },
		filter(event, player) {
			if (event.responded || event.fangkong) return false;
			if (player.countCards("e", { subtype: "armor" }) > 0) return false;
			if (!event.filterCard || !event.filterCard({ name: "shan" }, player, event)) return false;
			if (event.name === "chooseToRespond" && !lib.filter.cardRespondable({ name: "shan" }, player, event)) return false;
			const shaEvent = event.getParent("sha") || event.getParent();
			const source = shaEvent && shaEvent.player;
			return !!(shaEvent && shaEvent.card && shaEvent.card.name === "sha" && source && source !== player && player.distanceTo(source) > 1);
		},
		async content(event, trigger, player) {
			trigger.fangkong = true;
			const result = await player.judge({ judge: card => (get.color(card) === "red" ? 1 : -1) }).forResult();
			const judgeColor = judgeColorOf(result);
			game.log(player, "发动【防空】，判定为", result.card, "，", judgeColor === "red" ? "视为打出【闪】" : "判定失败，需自行打出【闪】");
			if (judgeColor === "red") {
				trigger.untrigger();
				trigger.set("responded", true);
				trigger.result = { bool: true, card: { name: "shan", isCard: true } };
			}
		},
		ai: { maixie_defend: true, threaten: 1.2 },
	},

	/** 戴安澜·远征：可用【杀】对攻击范围外的角色使用，然后弃一张基本牌。 */
	ww2_yuanzheng: {
		audio: "ext:ww2kill/audio/skill:2",
		enable: "phaseUse",
		filter(event, player) {
			if (player.getCardUsable("sha") <= 0) return false;
			const basics = player.getCards("h", c => get.type(c) === "basic");
			const shas = player.getCards("h", c => c.name === "sha");
			return basics.some(b => shas.some(s => s !== b));
		},
		filterTarget(card, player, target) {
			return target !== player && target.isAlive() && !player.inRange(target);
		},
		async content(event, trigger, player) {
			const target = event.targets[0];
			const basicResult = await player
				.chooseToDiscard(
					"【远征】弃置一张基本牌",
					1,
					"h",
					(c: any) =>
						get.type(c) === "basic" &&
						player.countCards("h", (s: any) => s.name === "sha" && s !== c) > 0
				)
				.set("ai", (card: any) => discardScore(card, player))
				.forResult();
			if (!basicResult || !basicResult.bool) return;
			const shaResult = await player
				.chooseCard("【远征】选择要使用的【杀】", "h", 1, (c: any) => c.name === "sha", true)
				.set("ai", (card: any) => discardScore(card, player))
				.forResult();
			const sha = shaResult && shaResult.cards && shaResult.cards[0];
			if (!sha) return;
			if (!(lib.skill as any).ww2_yuanzheng_force) {
				(lib.skill as any).ww2_yuanzheng_force = {
					charlotte: true,
					mod: {
						targetInRange(card: any, player: any, target: any) {
							if (card && card.name === "sha" && player.storage.ww2YuanzhengTarget === target) return true;
						},
					},
				};
			}
			player.storage.ww2YuanzhengTarget = target;
			player.addTempSkill("ww2_yuanzheng_force", "phaseUseAfter");
			try {
				await player.useCard(sha, target, false);
			} finally {
				player.removeSkill("ww2_yuanzheng_force");
				delete player.storage.ww2YuanzhengTarget;
			}
		},
		ai: {
			order: 4,
			result: {
				target_use(p: any, t: any) {
					if (p.getCardUsable("sha") <= 0) return 0;
					const shas = p.getCards("h", (c: any) => c.name === "sha");
					const basics = p.getCards("h", (c: any) => get.type(c) === "basic");
					const expendable = basics.filter((b: any) => {
						if (!shas.some((s: any) => s !== b)) return false;
						if (b.name === "tao" && p.hp < p.maxHp) return false;
						return true;
					});
					if (!expendable.length) return 0;
					return enemyTargetUseScore(p, t, { sha: true });
				},
			},
		},
	},
	/** 华西列夫斯基·调遣：出牌阶段限一次，与一名角色随机交换一张手牌。 */
	ww2_diaoqian: {
		audio: "ext:ww2kill/audio/skill:2",
		enable: "phaseUse",
		usable: 1,
		filter(event, player) {
			return player.countCards("h") > 0;
		},
		filterTarget(card, player, target) {
			return (
				target !== player &&
				target.countCards("h") > 0 &&
				target.storage &&
				target.storage.ww2Faction === player.storage.ww2Faction
			);
		},
		async content(event, trigger, player) {
			const target = event.targets[0];
			const mine = await player
				.chooseCard("【调遣】选择你要交换的手牌", "h", 1)
				.set("ai", (card: any) => diaoqianGiveScore(card, player))
				.forResult();
			if (!mine || !mine.bool || !mine.cards.length) return;
			// 盟友也优先换出低价值牌，不换走最后一张关键防御
			const theirs = await target
				.chooseCard("【调遣】选择你要交换的手牌", "h", 1)
				.set("ai", (card: any) => diaoqianGiveScore(card, target))
				// 目标有手牌时交换是强制的；避免玩家选好牌后目标取消，看起来“没给出去”。
				.set("forced", true)
				.forResult();
			if (!theirs || !theirs.bool || !theirs.cards.length) {
				game.log(player, "【调遣】", target, "未选择交换牌，交换取消");
				return;
			}
			await player.gain(theirs.cards[0], target);
			await target.gain(mine.cards[0], player);
			logSwap(player, target, "ww2_diaoqian");
		},
		ai: {
			order(item, player) {
				return game.hasPlayer(c => c !== player && c.isAlive() && isAlly(player, c) && shouldUseDiaoqian(player, c)) ? 5 : 0;
			},
			result: { target_use: (p: any, t: any) => diaoqianTargetScore(p, t) },
		},
	},

	/** 斯大林·清洗：使用有伤害的群体锦囊（游击战/炮火覆盖）前，可弃X张手牌并指定X名角色无法抵消伤害。 */
	ww2_qingxi: {
		audio: "ext:ww2kill/audio/skill:2",
		trigger: { player: "useCard" },
		filter(event, player) {
			const name = event.card && event.card.name;
			return ["nanman", "wanjian"].includes(name) && player.countCards("h") > 0;
		},
		async cost(event, trigger, player) {
			// 先弃 X 张，再指定 X 名目标；两者数量一致
			let candidates = (trigger.targets || []).filter((t: any) => t && t.isAlive());
			if (!candidates.length) {
				const name = trigger.card && trigger.card.name;
				candidates = game.players.filter((t: any) => {
					if (!t.isAlive()) return false;
					if (name === "taoyuan" || name === "wugu") return true;
					return t !== player;
				});
			}
			const maxTargets = Math.min(player.countCards("h"), candidates.length);
			if (maxTargets < 1) {
				event.result = { bool: false };
				return;
			}
			const discard = await player
				.chooseToDiscard(`【清洗】弃置1至${maxTargets}张手牌，并指定等量目标`, [1, maxTargets], "h")
				.set("ai", (card: any) => 1 - get.value(card))
				.forResult();
			const cards = (discard && discard.cards) || [];
			if (!cards.length) {
				event.result = { bool: false };
				return;
			}
			const targetResult = await player
				.chooseTarget(`【清洗】指定${cards.length}名角色，使其无法抵消此锦囊`, cards.length, (card: any, p: any, t: any) => candidates.includes(t))
				.set("ai", (target: any) => scoreEnemyTarget(player, target, { sha: true }))
				.forResult();
			const targets = (targetResult && targetResult.targets) || [];
			event.result = targets.length === cards.length ? { bool: true, cards, targets } : { bool: false };
		},
		async content(event, trigger, player) {
			const cards = (event.cards || (event.result && event.result.cards) || []) as any[];
			const targets = (event.targets || (event.result && event.result.targets) || []) as any[];
			if (!cards.length || !targets.length) return;
			trigger.directHit = trigger.directHit || [];
			for (const target of targets) {
				trigger.directHit.add(target);
				game.log(player, "令", target, "无法抵消", trigger.card);
			}
		},
		ai: { order: 4 },
	},

	/** 蒙哥马利·冒进：出牌阶段限2次，弃任意张装备牌摸等量牌；结束阶段翻面。 */
	ww2_maojin: {
		audio: "ext:ww2kill/audio/skill:2",
		enable: "phaseUse",
		usable: 2,
		filter(event, player) {
			return player.countCards("he", (c: any) => get.type(c) === "equip") > 0;
		},
		async content(event, trigger, player) {
			const result = await player
				.chooseToDiscard({
					prompt: "【冒进】选择任意张装备牌弃置",
					selectCard: [1, Infinity],
					position: "he",
					filterCard: (card: any) => get.type(card) === "equip",
				})
				.set("ai", (card: any) => discardScore(card, player))
				.forResult();
			const cards = (result && result.bool && result.cards) || [];
			if (!cards.length) {
				const stat = player.getStat?.("skill");
				if (stat && stat.ww2_maojin > 0) stat.ww2_maojin--;
				return;
			}
			await player.discard(cards);
			await player.draw(cards.length);
			// 不在出牌阶段立刻翻面：避免第二次发动翻回来。
			player.addSkill("ww2_maojin_end");
		},
		ai: {
			order(item: any, player: any) {
				// 冒进回合结束会翻面（丢一整轮行动），只有手牌匮乏且有 >=2 张可弃装备，或 0 手牌且血线安全时才考虑。
				const equips = player.countCards("he", (c: any) => get.type(c) === "equip");
				const hand = player.countCards("h");
				if (equips >= 2 && hand <= 1) return 3;
				if (equips >= 1 && hand === 0 && player.hp >= 3) return 2;
				return 0;
			},
			result: { player: 1 },
		},
		subSkill: {
			end: {
				charlotte: true,
				forced: true,
				trigger: { player: "phaseJieshuBegin" },
				async content(event, trigger, player) {
					await player.turnOver();
					player.removeSkill("ww2_maojin_end");
				},
			},
		},
	},

	/** 山下奉文·奔袭：锁定技，未装备武器时，与其他角色的距离-1。 */
	ww2_benxi: {
		locked: true,
		forced: true,
		mod: {
			globalFrom(from: any, to: any, distance: number) {
				if (from && from.countCards("e", (c: any) => get.subtype(c) === "equip1") === 0) {
					return Math.max(1, distance - 1);
				}
				return distance;
			},
		},
	},

	/** 山下奉文·白刃：出牌阶段，弃一张武器牌或翻面，然后对攻击范围内一名角色造成1点伤害。 */
	ww2_bairen: {
		audio: "ext:ww2kill/audio/skill:2",
		enable: "phaseUse",
		usable: 1,
		filter(event, player) {
			return player.countCards("e") > 0 || !player.isTurnedOver();
		},
		async content(event, trigger, player) {
			const weapons = player.getCards("e").filter((c: any) => get.subtype(c) === "equip1");
			if (weapons.length) {
				// 必须让玩家自己选武器；取消选择则改为翻面。
				const result = await player
					.chooseToDiscard({
						prompt: "【白刃】弃置一张武器牌；取消则翻面",
						selectCard: [1, 1],
						position: "e",
						filterCard: (card: any) => get.subtype(card) === "equip1",
					})
					.set("ai", (card: any) => discardScore(card, player))
					.forResult();
				const weapon = result && result.cards && result.cards[0];
				if (weapon) await player.discard(weapon);
				else await player.turnOver();
			} else {
				await player.turnOver();
			}
			// 本回合黑色杀不可被闪避；不自动使用杀，也不额外造成伤害
			player.addTempSkill("ww2_bairen_buff", "phaseEnd");
		},
		ai: {
			order(item: any, player: any) {
				// 只在本回合能击杀/压制关键敌人时，才让 AI 弃武器或翻面
				const candidates = (game.players || []).filter((p: any) => p && p !== player && p.isAlive?.() !== false);
				return shouldUseBairen(player, candidates) ? 5 : -1;
			},
			result: { player: 1 },
		},
	},

	/** 朱可夫·炮击：出牌阶段限一次，可将一张手牌当做【炮火覆盖】使用。 */
	ww2_paoji: {
		audio: "ext:ww2kill/audio/skill:2",
		trigger: { player: "phaseZhunbeiBegin" },
		filter(event, player) {
			return (
				player.countCards("h", c => c.name === "sha") > 0 &&
				player.countCards("e", c => get.subtype(c) === "equip1") > 0 &&
				game.hasPlayer(t => t !== player && t.isAlive() && player.inRange(t))
			);
		},
		async content(event, trigger, player) {
			const shaResult = await player
				.chooseCard("【炮击】选择一张【杀】", "h", 1, (c: any) => c.name === "sha")
				.set("ai", () => 1)
				.forResult();
			const sha = shaResult && shaResult.cards && shaResult.cards[0];
			if (!sha) return;
			const targetResult = await player
				.chooseTarget("【炮击】选择攻击范围内至多三名角色", [1, 3], (c: any, p: any, t: any) => t !== p && t.isAlive() && p.inRange(t))
				// 与 ai.result.target_use 使用同一评分，避免显式 chooseTarget 退化为“第一个合法目标”。
				.set("ai", (target: any) => scoreEnemyTarget(player, target, { sha: true }))
				.forResult();
			const targets = (targetResult && targetResult.targets) || [];
			if (!targets.length) return;
			try {
				await player.useCard(sha, targets, false);
			} finally {
				const weapon = player.getCards("e", c => get.subtype(c) === "equip1");
				if (weapon.length) await player.discard(weapon[0]);
				player.skip("phaseUse");
			}
		},
		ai: {
			order: 5,
			result: { player: 1, target_use: (p: any, t: any) => enemyTargetUseScore(p, t, { sha: true }) },
		},
	},
	/** 毛泽东·人民战争（锁定技部分）：【游击战】对你无效。 */
	ww2_renminzhanzheng: {
		audio: "ext:ww2kill/audio/skill:2",
		forced: true,
		mod: {
			targetEnabled(card, player, target) {
				if (card && card.name === "nanman") {
					return false;
				}
			},
		},
		// 第二段：其他角色使用【游击战】结算后，你可获得此牌
		trigger: { global: "useCardAfter" },
		filter(event, player) {
			return !!(event.card && event.card.name === "nanman" && event.player !== player);
		},
		async content(event, trigger, player) {
			const cards = (trigger.cards || []).slice(0);
			if (cards.length) {
				await player.gain(cards, "gain2");
			}
		},
	},

	/** 毛泽东·持久战：出牌阶段限一次，可将一张红桃手牌当做【持久战】使用。 */
	ww2_lunchijiuzhan: {
		audio: "ext:ww2kill/audio/skill:2",
		enable: "phaseUse",
		usable: 1,
		filterCard(card, player) {
			return get.suit(card) === "heart";
		},
		viewAs: { name: "taoyuan" },
		viewAsFilter(player) {
			return player.countCards("h", c => get.suit(c) === "heart") > 0;
		},
		prompt: "将一张红桃手牌当做【持久战】使用",
		check(card) {
			return 1;
		},
	},

	/** 麦克阿瑟·逆袭：受伤后给一名角色「逆袭」标记；对带标记角色造成伤害时 +1 并移除标记。 */
	ww2_nixi: {
		audio: "ext:ww2kill/audio/skill:2",
		trigger: { player: "damageBegin1" },
		filter(event, player) {
			return event.num > 0 && !!event.source && event.source !== player;
		},
		async content(event, trigger, player) {
			// 伤害来源获得「逆袭」标记（无需额外选择，保证在下一张杀之前完成）
			const source = trigger.source;
			if (source && source !== player && source.isAlive()) {
				source.addMark("ww2_nixi_mark", 1, false);
			}
		},
	},

	/** 戈林·空袭：锁定技，你使用锦囊无距离限制。 */
	ww2_kongxi: {
		locked: true,
		mod: {
			targetInRange(card, player, target) {
				if (card && get.type(card) === "trick") {
					return true;
				}
			},
		},
	},

	/** 东条英机·野心：摸牌阶段可少摸一张；本回合造成伤害后摸X张（X为伤害过的角色数，最多2）。 */
	ww2_yexin: {
		audio: "ext:ww2kill/audio/skill:2",
		trigger: { player: "phaseDrawBegin2" },
		filter(event, player) {
			return !event.numFixed && event.num > 0;
		},
		async cost(event, trigger, player) {
			const canDealDamage = () => {
				const hasAoeOrDuel = player.countCards("h", (c: any) => ["juedou", "nanman", "wanjian"].includes(c.name)) > 0;
				if (hasAoeOrDuel) return true;
				const hasSha = player.countCards("h", (c: any) => c.name === "sha") > 0;
				return hasSha && game.hasPlayer(t => t !== player && t.isAlive() && isEnemy(player, t) && player.inRange(t));
			};
			event.result = await player.chooseBool("是否少摸一张牌？本回合造成伤害后可摸一张").set("ai", canDealDamage).forResult();
		},
		async content(event, trigger, player) {
			trigger.num--;
			player.storage.ww2YexinDamaged = [];
			player.addTempSkill("ww2_yexin_draw", "phaseEnd");
		},
		subSkill: {
			draw: {
				charlotte: true,
				trigger: { source: "damageSource" },
				async content(event, trigger, player) {
					const damaged: string[] = player.storage.ww2YexinDamaged || (player.storage.ww2YexinDamaged = []);
					const target = trigger.player;
					if (!target) return;
					const id = String(target.playerid ?? target.name ?? target.dataset?.position ?? "");
					if (id && !damaged.includes(id)) damaged.push(id);
					// X = 本回合已经伤害过的角色数量（去重），最多为 2。
					await player.draw(Math.max(1, Math.min(2, damaged.length)));
				},
				onremove(player: any) {
					delete player.storage.ww2YexinDamaged;
				},
			},
		},
	},

	/** 蒋介石·弃土：受到伤害时，可弃两张手牌抵消一点伤害。 */
	ww2_qitu: {
		audio: "ext:ww2kill/audio/skill:2",
		trigger: { player: "damageBegin3" },
		filter(event, player) {
			return event.num > 0 && player.countCards("he") >= 2;
		},
		async cost(event, trigger, player) {
			// 只在致命/低血时用两张牌换 1 点伤害；position 必须放在参数对象里，
			// chooseToDiscard 的字符串参数会被当成提示文本，而不是位置。
			const use = shouldUseQitu(player, trigger.num);
			event.result = await player
				.chooseToDiscard({
					selectCard: [2, 2],
					position: "he",
					prompt: "弃两张牌（手牌或装备），抵消1点伤害",
					filterCard: (card: any) => lib.filter.cardDiscardable(card, player),
				})
				.set("ai", (card: any) => (use ? discardScore(card, player) : 0))
				.forResult();
		},
		async content(event, trigger, player) {
			await player.discard(event.cards);
			trigger.num = Math.max(0, trigger.num - 1);
		},
		ai: { maixie_defend: true },
	},

	/** 汪精卫·亲善共荣：受到伤害时，可给来源一张手牌，然后摸两张。 */
	ww2_qinshangongrong: {
		audio: "ext:ww2kill/audio/skill:2",
		trigger: { player: "damageEnd" },
		filter(event, player) {
			return event.num > 0 && event.source && event.source.isAlive() && player.countCards("h") > 0;
		},
		async content(event, trigger, player) {
			const source = trigger.source;
			const result = await player
				.chooseCard("交给伤害来源一张手牌", "h", 1)
				.set("ai", (card: any) => discardScore(card, player))
				.forResult();
			const cards = result && result.cards;
			if (cards && cards.length) {
				await player.give(cards, source);
				logGive(player, source, cards, "ww2_qinshangongrong");
				await player.draw(2);
			}
		},
		check(event, player) {
			// 1 体力不冒险；不给敌方核心送牌
			return shouldUseQinshangongrong(player, event.source);
		},
		ai: { maixie: true },
	},

	/** 冈村宁次·扫荡：成为【游击战】/【缴获】目标时判定，黑牌则使用者受1点伤害。 */
	ww2_saodang: {
		audio: "ext:ww2kill/audio/skill:2",
		trigger: { target: "useCardToPlayered" },
		filter(event, player) {
			return event.card && (event.card.name === "nanman" || event.card.name === "shunshou");
		},
		async content(event, trigger, player) {
			const result = await player.judge({}).forResult();
			const useEvt = trigger.getParent && trigger.getParent("useCard");
			const source = (useEvt && useEvt.player) || trigger.source;
			const ok = judgeColorOf(result) === "black" && source && source.isAlive() && source !== player;
			game.log(player, "发动【扫荡】，判定为", result.card, "，", ok ? "令" + get.translation(source) + "受到1点伤害" : "未生效");
			if (ok) {
				await source.damage(1, player);
			}
		},
	},

	/** 裕仁天皇·玉碎（转化牌部分）：体力为1时，红色手牌可当做【杀】。 */
	ww2_yusui: {
		audio: "ext:ww2kill/audio/skill:2",
		enable: ["chooseToUse", "chooseToRespond"],
		filterCard(card, player) {
			return get.color(card) === "red";
		},
		viewAs: { name: "sha" },
		viewAsFilter(player) {
			return player.hp === 1 && player.countCards("h", c => get.color(c) === "red") > 0;
		},
		prompt: "将一张红色手牌当做【杀】使用",
		check(card) {
			return 1;
		},
		// 第二段：体力为1时，一回合内使用【杀】次数不限
		mod: {
			cardUsable(card, player) {
				if (card && card.name === "sha" && player.hp === 1) {
					return Infinity;
				}
			},
		},
	},

	/** 佛朗哥·骑墙：若本回合未造成伤害，可跳过弃牌阶段。 */
	ww2_qiqiang: {
		audio: "ext:ww2kill/audio/skill:2",
		trigger: { player: "phaseDiscardBegin" },
		filter(event, player) {
			return !player.hasHistory("sourceDamage");
		},
		async content(event, trigger, player) {
			trigger.cancel();
		},
		ai: { threaten: 0.5 },
	},

	/** 艾森豪威尔·协调：出牌阶段，将至多3张手牌交给一名角色；给出多于2张则摸1张。 */
	/** 艾森豪威尔·登陆：准备阶段可判定；方块则本回合伤害可拆装备，否则获得判定牌且本回合不能用杀/会战。 */
	ww2_denglu: {
		audio: "ext:ww2kill/audio/skill:2",
		trigger: { player: "phaseZhunbeiBegin" },
		async cost(event, trigger, player) {
			// 非♦判定有 75% 概率自锁【杀】和【会战】：仅在手里没有【杀/会战】且本回合无进攻打算，或敌方有装备可拆时才赌判定。
			const wantDenglu = () => {
				const hasAttack = player.countCards("h", (c: any) => c.name === "sha" || c.name === "juedou") > 0;
				const enemyInRange = game.hasPlayer(t => t !== player && t.isAlive() && isEnemy(player, t) && player.inRange(t));
				if (hasAttack && enemyInRange) return false;
				return true;
			};
			event.result = await player.chooseBool("是否进行【登陆】判定？").set("ai", wantDenglu).forResult();
		},
		async content(event, trigger, player) {
			const result = await player.judge({}).forResult();
			const ok = judgeSuitOf(result) === "diamond";
			if (ok) {
				player.addTempSkill("ww2_denglu_damage", "phaseEnd");
				game.log(player, "发动【登陆】，判定为", result.card, "，天气合适：本回合造成伤害可弃置目标一张装备牌");
				return;
			}
			if (result.card) await player.gain(result.card, "gain2");
			player.addTempSkill("ww2_denglu_lock", "phaseUseAfter");
			game.log(player, "发动【登陆】，判定为", result.card, "，获得判定牌；本回合不能使用【杀】和【会战】");
		},
		subSkill: {
			damage: {
				charlotte: true,
				trigger: { source: "damageSource" },
				filter(event, player) {
					return !!(event.player && event.player !== player && event.player.countCards("e") > 0);
				},
				async content(event, trigger, player) {
					const target = trigger.player;
					if (!target || !target.isAlive() || target.countCards("e") === 0) return;
					const yes = await player
						.chooseBool(`【登陆】是否弃置${get.translation(target)}的一张装备牌？`)
						.set("ai", () => isEnemy(player, target))
						.forResult();
					if (!yes.bool) return;
					const cards = target.getCards("e");
					if (cards.length) await target.discard(cards[0]);
				},
			},
			lock: {
				charlotte: true,
				mod: {
					cardEnabled(card, player) {
						const name = typeof (get as any).name === "function" ? get.name(card, player) : card?.name;
						return !["sha", "juedou"].includes(name);
					},
				},
			},
		},
	},

	ww2_xietiao: {
		audio: "ext:ww2kill/audio/skill:2",
		enable: "phaseUse",
		filter(event, player) {
			return player.countCards("h") > 0;
		},
		async content(event, trigger, player) {
			// 可以分多次交给不同角色；每次选择目标后再选择任意张手牌。
			let total = 0;
			while (player.countCards("h") > 0) {
				const targetResult = await player
					.chooseTarget("【协调】选择一名角色，然后选择任意张手牌交给他", 1, (card: any, p: any, t: any) => t !== p && t.isAlive())
					.set("ai", (t: any) => xietiaoTargetScore(player, t))
					.forResult();
				const target = targetResult && targetResult.targets && targetResult.targets[0];
				if (!target) break;
				const result = await player
					.chooseToGive({
						target,
						position: "h",
						selectCard: [1, Infinity],
						prompt: `【协调】选择任意张手牌交给${get.translation(target)}`,
						allowChooseAll: true,
					})
					.set("ai", (card: any) => xietiaoGiveScore(card, player, target))
					.forResult();
				const cards = (result && result.cards) || [];
				if (!cards.length) break;
				await player.give(cards, target);
				logGive(player, target, cards, "ww2_xietiao");
				total += cards.length;
				// AI 只给一次，避免反复空转；人类可以继续分配给其他角色。
				if (!player.isUnderControl() || player.countCards("h") === 0) break;
				if (!game.hasPlayer((p: any) => p !== player && p.isAlive())) break;
				const more = await player
					.chooseBool("【协调】是否继续将手牌交给其他角色？")
					.set("ai", () => false)
					.forResult();
				if (!more.bool) break;
			}
			if (total > 1) await player.draw();
		},
		ai: {
			order(item, player) {
				return game.hasPlayer(c => c !== player && c.isAlive() && isAlly(player, c) && shouldUseXietiao(player, c)) ? 3 : 0;
			},
		},
	},

	/**
	 * 希特勒·效忠（主公技）：受到伤害时，可让一名其他德国角色替你承受；
	 * 该角色弃两张牌后摸一张（M1 用「转移伤害承受者」近似实现）。
	 */
	ww2_xiaozhong: {
		audio: "ext:ww2kill/audio/skill:2",
		zhuSkill: true,
		trigger: { player: "damageBegin3" },
		filter(event, player) {
			return event.num > 0 && game.hasPlayer(c => c !== player && c.isAlive() && c.group === "germany" && c.countCards("he") >= 2);
		},
		async content(event, trigger, player) {
			let ally = player.next;
			while (ally !== player) {
				if (ally.isAlive() && ally.group === "germany" && ally.countCards("he") >= 2) {
					const yes = await ally
						.chooseBool(`【效忠】是否替${get.translation(player)}承受此伤害？`)
						.set("ai", () => shouldTakeDamageForAlly(ally, player, trigger.num))
						.forResult();
					if (yes.bool) {
						const discard = await ally
							.chooseToDiscard("【效忠】弃置两张牌", 2, "he")
							.set("ai", (card: any) => discardScore(card, ally))
							.forResult();
						if (!discard || !discard.bool) {
							ally = ally.next;
							continue;
						}
						await ally.draw();
						trigger.player = ally;
						return;
					}
				}
				ally = ally.next;
			}
		},
		ai: { maixie_defend: true },
	},
	/** 孙立人·解围：你或攻击范围内角色受到敌方伤害时判定，黑牌抵消该伤害，红牌令其摸1张。 */
	ww2_jiewei: {
		audio: "ext:ww2kill/audio/skill:2",
		trigger: { global: "useCardToPlayered" },
		filter(event, player) {
			if ((_status as any).currentPhase === player) return false;
			if (!(event.card && event.card.name === "sha" && event.target && player.countCards("h") > 0)) return false;
			if (!(event.target === player || player.inRange(event.target))) return false;
			const dh = event.directHit;
			if (dh) {
				if (typeof dh.has === "function" && dh.has(event.target)) return false;
				if (Array.isArray(dh) && dh.includes(event.target)) return false;
			}
			return true;
		},
		check(event, player) {
			// 只保护自己/范围内盟友；目标为敌人时不浪费
			return shouldUseJiewei(player, event.target);
		},
		async content(event, trigger, player) {
			const discard = await player
				.chooseToDiscard("【解围】弃置一张手牌", 1, "h")
				.set("ai", (card: any) => discardScore(card, player))
				.forResult();
			if (!discard || !discard.bool) return;
			const result = await player.judge({}).forResult();
			const black = judgeColorOf(result) === "black";
			game.log(player, "发动【解围】，判定为", result.card, "，", black ? "视为该角色打出【闪】" : "该角色摸一张牌");
			if (black) {
				const parent = trigger.parent || (trigger.getParent && trigger.getParent("useCard"));
				const excluded = (parent && parent.excluded) || trigger.excluded;
				if (excluded && excluded.add) excluded.add(trigger.target);
				else trigger.cancel();
			} else if (trigger.target && trigger.target.isAlive()) {
				await trigger.target.draw();
			}
		},
		ai: { maixie_defend: true },
	},

	/** 朱可夫·救火：生命值为1的角色成为【杀】目标时，你可弃一张【闪】为其挡下。 */
	ww2_jiuhuo: {
		audio: "ext:ww2kill/audio/skill:2",
		enable: "phaseUse",
		usable: 1,
		filter(event, player) {
			return (
				player.countCards("h", c => c.name === "shan") > 0 &&
				game.hasPlayer(c => c !== player && c.isAlive() && c.hp === 1)
			);
		},
		filterTarget(card, player, target) {
			return target !== player && target.isAlive() && target.hp === 1;
		},
		async content(event, trigger, player) {
			const target = event.targets[0];
			const shan = player.getCards("h", c => c.name === "shan");
			if (!shan.length) return;
			const result = await player
				.chooseToGive({
					target,
					position: "h",
					selectCard: [1, shan.length],
					filterCard: (card: any) => card.name === "shan",
					prompt: `【救火】选择任意张【闪】交给${get.translation(target)}`,
					allowChooseAll: true,
				})
				.set("ai", (card: any) => jiuhuoGiveScore(card, player, target))
				.forResult();
			const cards = (result && result.cards) || [];
			if (!cards.length) return;
			await player.give(cards, target);
			logGive(player, target, cards, "ww2_jiuhuo");
		},
		ai: {
			order(item, player) {
				return game.hasPlayer(c => c !== player && c.isAlive() && isAlly(player, c) && shouldUseJiuhuo(player, c)) ? 4 : 0;
			},
			result: { target_use: (p: any, t: any) => jiuhuoTargetScore(p, t) },
		},
	},

	/** 彭德怀·百团：【游击战】对你无效；出牌阶段可将两张梅花/红桃手牌当做【游击战】使用。 */
	ww2_baituan: {
		audio: "ext:ww2kill/audio/skill:2",
		enable: "phaseUse",
		selectCard: 2,
		complexCard: true,
		filterCard(card, player) {
			const suit = get.suit(card);
			// 任意花色的两张同花色手牌
			return player.countCards("h", c => c !== card && get.suit(c) === suit) > 0;
		},
		viewAs: { name: "nanman" },
		viewAsFilter(player) {
			const counts: Record<string, number> = {};
			for (const card of player.getCards("h")) {
				const suit = get.suit(card);
				counts[suit] = (counts[suit] || 0) + 1;
			}
			return Object.values(counts).some(n => n >= 2);
		},
		prompt: "将两张同花色手牌当做【游击战】使用",
		check(card) {
			const player = (get as any).event?.()?.player;
			if (!player) return 0;
			// 不把最后一张【救/桃】【无懈】【闪】当游击战烧掉。
			const s = giveAwayScore(card, player);
			return s > 0 ? Math.max(0.5, s / 20) : 0;
		},
	},


	/** 彭德怀·破袭：游击战对自己无效；使用时可不指定一名角色，或令所有其他角色正常受影响。 */
	ww2_poxi: {
		audio: "ext:ww2kill/audio/skill:2",
		locked: true,
		forced: true,
		mod: {
			targetEnabled(card: any, player: any, target: any) {
				if (card && card.name === "nanman" && target && target.hasSkill && target.hasSkill("ww2_poxi")) return false;
			},
		},
		trigger: { player: "useCard" },
		filter(event: any, player: any) {
			const targets = event.targets || (event.target ? [event.target] : []);
			return !!(event.card && event.card.name === "nanman" && targets.length > 1);
		},
		async content(event: any, trigger: any, player: any) {
			const targets = trigger.targets || (trigger.target ? [trigger.target] : []);
			const hasAllyTarget = targets.some((t: any) => t && t !== player && isAlly(player, t));
			const choice = await player
				.chooseControl(["所有其他角色", "豁免一名角色"])
				.set("prompt", "【破袭】是否让一名角色不受【游击战】影响？")
				.set("ai", () => (hasAllyTarget ? 1 : 0))
				.forResult();
			const control = String(choice.control || "");
			if (!control.includes("豁免")) return;
			const pick = await player
				.chooseTarget("【破袭】选择一名不受【游击战】影响的角色", 1, (card: any, p: any, t: any) => targets.includes(t))
				.set("ai", (t: any) => scoreAllyTarget(player, t, { rescue: true }))
				.forResult();
			const target = pick && pick.targets && pick.targets[0];
			if (!target) return;
			const index = targets.indexOf(target);
			if (index >= 0) targets.splice(index, 1);
			trigger.targets = targets;
			if (trigger.target === target) trigger.target = targets[0];
			game.log(player, "【破袭】令", target, "不受【游击战】影响");
		},
	},


	/** 邓尼茨·狼群：黑色基本/装备牌当【战略封锁】使用。 */
	ww2_langqun: {
		audio: "ext:ww2kill/audio/skill:2",
		enable: "phaseUse",
		filterCard(card, player) {
			return (get.type(card) === "basic" || get.type(card) === "equip") && get.color(card) === "black";
		},
		viewAs: { name: "bingliang" },
		viewAsFilter(player) {
			return player.countCards("h", c => (get.type(c) === "basic" || get.type(c) === "equip") && get.color(c) === "black") > 0;
		},
		prompt: "将黑色基本牌或装备牌当做【战略封锁】使用",
		check(card) {
			return 1;
		},
		// 狼群第二段：可对距离 2 以内的角色使用【战略封锁】
		mod: {
			targetInRange(card, player, target) {
				if (card && card.name === "bingliang") {
					return player.distanceTo(target) <= 2;
				}
			},
		},
	},

	/** 丘吉尔·解密：出牌阶段，可将任意红色手牌当做【破译】使用。 */
	ww2_jiemi: {
		audio: "ext:ww2kill/audio/skill:2",
		enable: "phaseUse",
		filterCard(card, player) {
			return get.color(card) === "red";
		},
		viewAs: { name: "huogong" },
		viewAsFilter(player) {
			return player.countCards("h", c => get.color(c) === "red") > 0;
		},
		prompt: "将一张红色手牌当做【破译】使用",
		check(card) {
			const player = (get as any).event?.()?.player;
			if (!player) return 0;
			const enemies = (game.players || []).filter((t: any) => t && t !== player && t.isAlive() && isEnemy(player, t));
			if (!enemies.some((t: any) => shouldUseJiemiTarget(player, t))) return 0;
			return jiemiCardScore(card, player, { enemies });
		},
	},

	/** 南云忠一·稳重：出牌阶段限一次，收回武器摸两张；本回合禁装武器，结束阶段翻面。 */
	ww2_wenzhong: {
		audio: "ext:ww2kill/audio/skill:2",
		enable: "phaseUse",
		usable: 1,
		filter(event, player) {
			return player.countCards("e", (c: any) => get.subtype(c) === "equip1") > 0;
		},
		async content(event, trigger, player) {
			const weapons = player.getCards("e", (c: any) => get.subtype(c) === "equip1");
			if (!weapons.length) return;
			await player.gain(weapons, player);
			await player.draw(2);
			player.addTempSkill("ww2_wenzhong_lock", "phaseEnd");
			player.addSkill("ww2_wenzhong_end");
			game.log(player, "收回了武器牌，本回合不能再装备武器");
		},
		ai: {
			order(item: any, player: any) {
				// 稳重回合结束会翻面，仅在手牌极少且血线安全时才考虑换取 2 张牌。
				if (player.hp >= 3 && player.countCards("h") <= 1) return 3;
				return 0;
			},
			result: { player: 1 },
		},
		subSkill: {
			lock: {
				charlotte: true,
				mod: {
					cardEnabled(card: any, player: any) {
						if (get.subtype(card, player) === "equip1") return false;
					},
				},
			},
			end: {
				charlotte: true,
				forced: true,
				trigger: { player: "phaseJieshuBegin" },
				async content(event, trigger, player) {
					await player.turnOver();
					player.removeSkill("ww2_wenzhong_end");
				},
			},
		},
	},

	/** 南云忠一·自裁：手牌>1时，将所有手牌交给攻击范围内一名角色，再对攻击范围内一名角色造成2点伤害，然后自减4点体力。 */
	ww2_zicai: {
		audio: "ext:ww2kill/audio/skill:1",
		limited: true,
		enable: "phaseUse",
		filter(event, player) {
			return player.countCards("h") > 1 && game.hasPlayer((t: any) => t !== player && t.isAlive() && player.inRange(t));
		},
		filterTarget(card, player, target) {
			return target !== player && target.isAlive() && player.inRange(target);
		},
		async content(event, trigger, player) {
			player.awakenSkill("ww2_zicai");
			const giveTarget = event.target;
			const hand = player.getCards("h");
			if (giveTarget && giveTarget.isAlive() && hand.length) {
				await player.give(hand, giveTarget);
			}
			if (game.hasPlayer((t: any) => t !== player && t.isAlive() && player.inRange(t))) {
				const damageResult = await player
					.chooseTarget("【自裁】选择一名攻击范围内的角色，对其造成2点伤害", 1, true, (card: any, p: any, t: any) => t !== p && t.isAlive() && p.inRange(t))
					.set("ai", (t: any) => scoreEnemyTarget(player, t))
					.forResult();
				const damageTarget = damageResult && damageResult.targets && damageResult.targets[0];
				if (damageTarget && damageTarget.isAlive()) {
					await damageTarget.damage(2, player);
				}
			}
			if (player.isAlive()) {
				await player.loseHp(4);
			}
		},
		ai: {
			order: 1,
			result: {
				target(player: any, target: any) {
					if (player.hp > 1) return 0;
					if (scoreAllyTarget(player, target, { giveCards: true }) <= 0) return 0;
					const hasEnemy = game.hasPlayer((t: any) => t !== player && t.isAlive() && player.inRange(t) && scoreEnemyTarget(player, t) > 0 && t.hp <= 2);
					return hasEnemy ? 2 : 0;
				},
			},
		},
	},

	/** 山本五十六·偷袭：摸牌阶段可弃一张手牌并放弃摸牌，从至多两名角色手牌里各抽一张。 */
	ww2_touxi: {
		audio: "ext:ww2kill/audio/skill:2",
		trigger: { player: "phaseDrawBegin2" },
		filter(event, player) {
			return !event.numFixed && player.countCards("h") > 0 && game.hasPlayer(c => c !== player && c.countCards("h") > 0);
		},
		async cost(event, trigger, player) {
			event.result = await player.chooseToDiscard("弃一张手牌并放弃摸牌", 1, "h").forResult();
		},
		async content(event, trigger, player) {
			trigger.num = 0;
			const result = await player
				.chooseTarget("从至多两名角色的手牌里各抽一张", [1, 2], (card, player, target) => target !== player && target.countCards("h") > 0)
				.set("ai", (target: any) => scoreEnemyTarget(player, target, { control: true }))
				.forResult();
			for (const target of result.targets || []) {
				if (target.countCards("h")) {
					const card = target.getCards("h").randomGet();
					await player.gain(card, target, "giveAuto");
				}
			}
			// 锁定技部分：本回合出牌阶段只允许使用/打出两种锦囊。
			player.addTempSkill("ww2_touxi_lock", "phaseUseAfter");
		},
		subSkill: {
			lock: {
				charlotte: true,
				mod: {
					cardEnabled(card: any, player: any) {
						const name = get.name(card, player);
						if (get.type(card, null, player) === "trick" && name !== "guohe" && name !== "wuxie") return false;
					},
				},
			},
		},
		ai: { order: 8, result: { player: 1, target_use: (p: any, t: any) => scoreEnemyTarget(p, t, { control: true }) } },
	},

	/** 蒋介石·嫡系：锁定技，场上每有一名存活的中国角色，手牌上限+2。 */
	ww2_dixi: {
		locked: true,
		mod: {
			maxHandcard(player, num) {
				const count = game.countPlayer(current => current.isAlive() && current.group === "china");
				return num + 2 * count;
			},
		},
		// 嫡系本身是锁定技；在弃牌阶段手牌超体力时主动播报台词。
		trigger: { player: "phaseDiscardBegin" },
		forced: true,
		silent: true,
		popup: false,
		filter(event, player) {
			return player.countCards("h") > player.hp;
		},
		async content(event, trigger, player) {
			voiceSkill(player, "ww2_dixi");
		},
	},

	/** 罗斯福·债券：锁定技，摸牌阶段若体力上限-2大于手牌数，则多摸一张。 */
	ww2_zhaiquan: {
		audio: "ext:ww2kill/audio/skill:2",
		locked: true,
		forced: true,
		trigger: { player: "phaseDrawBegin2" },
		filter(event, player) {
			return !event.numFixed && player.maxHp - 2 > player.countCards("h");
		},
		async content(event, trigger, player) {
			trigger.num++;
		},
	},

	/** 裕仁天皇·回天：锁定技，被从濒死状态救回时，立即摸两张牌。 */
	ww2_huitian: {
		audio: "ext:ww2kill/audio/skill:2",
		locked: true,
		forced: true,
		trigger: { player: "dyingEnd" },
		filter(event, player) {
			return player.hp > 0;
		},
		async content(event, trigger, player) {
			await player.draw(2);
		},
	},

	/** 戴安澜·死守：体力为1时，弃一张红色手牌或装备牌，视为使用或打出【闪】。 */
	ww2_sishou: {
		audio: "ext:ww2kill/audio/skill:2",
		enable: ["chooseToRespond", "chooseToUse"],
		position: "he",
		filterCard(card, player) {
			return get.color(card, player) === "red";
		},
		viewAs: { name: "shan" },
		viewAsFilter(player) {
			return player.hp === 1 && player.countCards("he", (c: any) => get.color(c, player) === "red") > 0;
		},
		prompt: "弃一张红色手牌或装备牌，视为打出【闪】",
		check(card) {
			return 1;
		},
	},

	/** 丘吉尔·坚毅：可将任意黑色手牌当做【无懈可击】使用。 */
	ww2_jianyi: {
		audio: "ext:ww2kill/audio/skill:2",
		// 与描述一致：仅黑色手牌，不含装备区
		enable: "chooseToUse",
		position: "h",
		filterCard(card, player) {
			return get.color(card) === "black";
		},
		viewAs: { name: "wuxie" },
		viewAsFilter(player) {
			return player.countCards("h", c => get.color(c) === "black") > 0;
		},
		prompt: "将一张黑色手牌当做【谍报行动】使用",
		check(card) {
			return 8 - get.value(card);
		},
	},

	/** 古德里安·铁流：出牌阶段，可将任意非基本牌当做【装甲集群】使用。 */
	ww2_tieliu: {
		audio: "ext:ww2kill/audio/skill:2",
		enable: "phaseUse",
		usable: 1,
		filterCard(card, player) {
			return get.type(card) !== "basic";
		},
		viewAs: { name: "jiu" },
		viewAsFilter(player) {
			return player.countCards("h", c => get.type(c) !== "basic") > 0;
		},
		prompt: "将一张非基本牌当做【装甲集群】使用",
		check(card) {
			return 1;
		},

	},

	/** 斯大林·还牙：受到伤害后判定，黑牌则来源弃两张手牌或受到1点伤害。 */
	ww2_haiya: {
		audio: "ext:ww2kill/audio/skill:2",
		trigger: { player: "damageEnd" },
		filter(event, player) {
			// 「还牙」是纯负面报复：只对敌方伤害来源发动，友方误伤不触发。
			return event.num > 0 && event.source && event.source.isAlive() && event.source !== player && isEnemy(player, event.source);
		},
		async content(event, trigger, player) {
			const source = trigger.source;
			const result = await player.judge({}).forResult();
			if (judgeColorOf(result) === "black") {
				const wantDiscard = source.hp <= 2 || source.countCards("h") >= 4;
				const discard = await source
					.chooseToDiscard("弃两张手牌，否则受到1点伤害", 2, "h")
					.set("ai", (card: any) => (wantDiscard ? discardScore(card, source) : 0))
					.forResult();
				if (!discard.bool) {
					await source.damage(1, player);
				}
			}
		},
		ai: { maixie: true },
	},

	/** 蒙哥马利·跳鼠：受到【杀】伤害后可拼点，胜利则来源立即进入弃牌阶段。 */
	ww2_tiaoshu: {
		audio: "ext:ww2kill/audio/skill:2",
		trigger: { player: "damageEnd" },
		filter(event, player) {
			return (
				event.card &&
				event.card.name === "sha" &&
				event.source &&
				event.source.isAlive() &&
				event.source !== player &&
				player.countCards("h") > 0 &&
				event.source.countCards("h") > 0
			);
		},
		async content(event, trigger, player) {
			const source = trigger.source;
			const result = await player.chooseToCompare(source).forResult();
			if (result && result.winner === player && source.isAlive()) {
				await source.phaseDiscard();
			}
		},
		ai: { maixie: true },
	},

	/** 孙立人·身先：锁定技，你与其他角色的距离始终-1。 */
	ww2_shenxian: {
		locked: true,
		mod: {
			globalFrom(from, to, distance) {
				return distance - 1;
			},
		},
	},

	/** 凯塞林·空援：回合外，可将一张红桃手牌当【救】使用（弱化版急救）。 */
	ww2_kongyuan: {
		audio: "ext:ww2kill/audio/skill:2",
		// 回合外，可将一张红桃手牌当【桃】使用（弱化版「急救」：仅红桃、仅手牌）
		enable: "chooseToUse",
		position: "h",
		filterCard(card, player) {
			return get.suit(card) === "heart";
		},
		viewAsFilter(player) {
			return (!_status.currentPhase || player !== _status.currentPhase) && player.countCards("h", c => get.suit(c) === "heart") > 0;
		},
		viewAs: { name: "tao" },
		prompt: "将一张红桃手牌当【救】使用",
		check(card) {
			return 15 - get.value(card);
		},
	},

	/** 古德里安·闪击：本回合使用过【装甲集群】后，你的【杀】不可被闪避（近似）。 */
	ww2_shanji: {
		audio: "ext:ww2kill/audio/skill:2",
		forced: true,
		trigger: { player: ["useCardToPlayered", "useCard", "useCardAfter"] },
		filter(event, player) {
			if (event.name === "useCard" || event.name === "useCardAfter") {
				const target = player.storage.ww2ShanjiTarget;
				return !!(event.card && event.card.name === "sha" && target && target.isAlive());
			}
			return !!(
				event.card &&
				event.card.name === "sha" &&
				event.target &&
				event.target !== player &&
				(event.jiu || player.hasHistory("useCard", evt => evt.card && evt.card.name === "jiu"))
			);
		},
		async content(event, trigger, player) {
			if (trigger.name === "useCard" || trigger.name === "useCardAfter") {
				const target = player.storage.ww2ShanjiTarget;
				delete player.storage.ww2ShanjiTarget;
				if (target && target.isAlive()) {
					const used = target.getHistory("useCard", (evt: any) => {
						if (!evt.card || evt.card.name !== "shan") return false;
						const parent = evt.getParent && evt.getParent("useCard");
						return !!(parent && parent.card && parent.card.name === "sha");
					}).length > 0;
					if (used) await target.damage({ num: 1, source: player, nocard: true });
				}
				if (target) delete target.storage.ww2ShanjiSha;
				return;
			}
			const target = trigger.target;
			const choice = await target
				.chooseControl("打出两张【闪】", "打出一张【闪】，受到1点伤害")
				.set("prompt", "【闪击】选择应对方式")
				.set("ai", () => {
					const shan = target.countCards("h", (c: any) => c.name === "shan");
					if (shan >= 2) return "打出两张【闪】";
					if (shan === 1) return "打出一张【闪】，受到1点伤害";
					return "打出两张【闪】";
				})
				.forResult();
			const oneShan = choice.index === 1;
			const parent = trigger.parent || (trigger.getParent && trigger.getParent("useCard"));
			if (!oneShan) {
				let success = true;
				for (let i = 0; i < 2; i++) {
					const res = await target
						.chooseToRespond({
							prompt: `【闪击】打出第${i + 1}张【闪】`,
							filterCard: (c: any) => c.name === "shan",
						})
						.forResult();
					if (!res || !res.bool) {
						success = false;
						break;
					}
				}
				if (success) {
					if (parent && parent.excluded) parent.excluded.add(target);
					else trigger.cancel();
				} else {
					trigger.directHit = trigger.directHit || [];
					trigger.directHit.add(target);
				}
				return;
			}
			trigger.shanRequired = 1;
			if (parent) parent.shanRequired = 1;
			target.storage.ww2ShanjiSha = trigger.card;
			player.storage.ww2ShanjiTarget = target;
		},
		ai: {
			result: { target_use: (p: any, t: any) => enemyTargetUseScore(p, t, { sha: true }) },
		},
	},
	/** 尼米兹·母舰：出牌阶段给距离1角色一张杀；其需要闪时可给一张闪。 */
	ww2_mujian: {
		audio: "ext:ww2kill/audio/skill:2",
		enable: "phaseUse",
		usable: 1,
		filter(event, player) {
			return (
				player.countCards("h", c => c.name === "sha") > 0 &&
				game.hasPlayer(c => c !== player && c.isAlive() && player.distanceTo(c) === 1)
			);
		},
		filterTarget(card, player, target) {
			return target !== player && target.isAlive() && player.distanceTo(target) === 1;
		},
		async content(event, trigger, player) {
			const target = event.targets[0];
			const sha = player.getCards("h", c => c.name === "sha");
			if (!sha.length) return;
			// 优先交出价值最低的【杀】，避免把关键输出送走
			const preferred = pickMujianSha(player);
			if (preferred) {
				const index = sha.indexOf(preferred);
				if (index > 0) {
					sha.splice(index, 1);
					sha.unshift(preferred);
				}
			}
			const result = await player
				.chooseCardButton?.(sha, "【母舰】选择一张【杀】交给目标")?.forResult?.();
			// 兼容不同版本：chooseCardButton 不存在时退回 chooseCard
			let card = result && result.cards && result.cards[0];
			if (!card) {
				const r = await player.chooseCard("【母舰】选择一张【杀】交给目标", "h", 1, (c: any) => c.name === "sha").forResult();
				card = r && r.cards && r.cards[0];
			}
			if (!card) return;
			await player.give(card, target);
			logGive(player, target, [card], "ww2_mujian");
		},
		ai: {
			order(item, player) {
				return game.hasPlayer(
					c => c !== player && c.isAlive() && player.distanceTo(c) === 1 && shouldGiveMujianSha(player, c)
				)
					? 4
					: 0;
			},
			result: { target_use: (p: any, t: any) => mujianShaScore(p, t) },
		},
	},

	/** 尼米兹·部署：回合开始可与一名角色交换座位。 */
	ww2_bushu: {
		audio: "ext:ww2kill/audio/skill:1",
		trigger: { player: "phaseZhunbeiBegin" },
		limited: true,
		skillAnimation: true,
		animationColor: "gray",
		async cost(event, trigger, player) {
			// 母舰只能给距离 1 的角色牌：若当前身边没有盟友，且换座后可紧邻盟友（优先主公），则主动部署。
			const hasAdjacentAlly = (seatOwner: any) =>
				game.hasPlayer(c => c !== player && c !== seatOwner && c.isAlive() && isAlly(player, c) && seatOwner.distanceTo(c) === 1);
			const wantBushu = () => {
				if (hasAdjacentAlly(player)) return false;
				return game.hasPlayer(t => t !== player && t.isAlive() && hasAdjacentAlly(t));
			};
			event.result = await player.chooseBool("是否改变座位？").set("ai", wantBushu).forResult();
		},
		async content(event, trigger, player) {
			player.awakenSkill("ww2_bushu");
			const others = game.filterPlayer(c => c !== player && c.isAlive());
			if (!others.length) return;
			const chosen = await player
				.chooseTarget("选择一名其他角色交换座位", 1, (card: any, p: any, t: any) => t !== p)
				.set("ai", (t: any) => {
					const adjAllies = game.filterPlayer(c => c !== player && c !== t && c.isAlive() && isAlly(player, c) && t.distanceTo(c) === 1);
					return adjAllies.reduce((sum: number, ally: any) => sum + (ally.isZhu ? 15 : 8), 0);
				})
				.forResult();
			const target = (chosen && chosen.targets && chosen.targets[0]) || others[0];
			const a = player.dataset.position;
			const b = target.dataset.position;
			if (a == null || b == null) return;
			player.changeSeat(b);
			target.changeSeat(a);
		},
	},

	/** 巴多格里奥·和谈：体力1或无手牌成为【杀】/【会战】目标时无效。 */
	ww2_hetan: {
		locked: true,
		mod: {
			targetEnabled(card: any, player: any, target: any) {
				if (!card || (card.name !== "sha" && card.name !== "juedou")) return;
				// player 是使用者，target 才是可能受伤的巴多格里奥。
				if (target.hp === 1 || target.countCards("h") === 0) return false;
			},
		},
	},

	/** 希特勒·煽动：弃两张手牌，令一名角色获得额外出牌阶段。 */
	ww2_shandong: {
		audio: "ext:ww2kill/audio/skill:3",
		enable: "phaseUse",
		usable: 1,
		filter(event, player) {
			// 煽动获得的额外回合内不再显示/使用煽动，避免继续滚雪球。
			if (player.storage.ww2ExtraTurn) return false;
			return player.countCards("h") >= 2 && game.hasPlayer(c => c.isAlive());
		},
		filterTarget(card, player, target) {
			// 可以煽动自己：弃两张牌，令自己获得一个额外回合。
			// 每个完整回合只能自煽动一次；额外回合内不能再次自煽动。
			if (target === player && player.storage.ww2ShandongSelfUsed) return false;
			return target.isAlive();
		},
		async content(event, trigger, player) {
			const target = event.targets[0];
			const res = await player
				.chooseToDiscard("【煽动】弃两张手牌，令一名角色获得额外出牌阶段", 2, "h")
				.set("ai", (card: any) => discardScore(card, player))
				.forResult();
			if (!res || !res.bool || !res.cards || res.cards.length < 2) return;
			await player.discard(res.cards);
			// 额外回合开始时才挂 buff/标记，避免在自煽动的当前阶段 end 被提前清掉。
			if (!(lib.skill as any).ww2_shendong_enter) {
				(lib.translate as any).ww2_shendong_mark = "煽";
				(lib.translate as any)["ww2_shendong_mark_bg"] = "煽";
				(lib.skill as any).ww2_shendong_mark = {
					charlotte: true,
					mark: true,
					marktext: "煽",
					intro: { content: "处于【煽动】获得的额外回合。" },
					onremove(player: any) {
						player.removeMark("ww2_shendong_mark", player.countMark("ww2_shendong_mark"), false);
					},
				};
				(lib.skill as any).ww2_shendong_enter = {
					charlotte: true,
					forced: true,
					silent: true,
					popup: false,
					trigger: { player: "phaseBegin" },
					filter(event: any) {
						return event.skill === "ww2_shandong";
					},
					async content(event: any, trigger: any, player: any) {
						player.addSkill("ww2_shendong_buff");
						player.addSkill("ww2_shendong_clear");
						player.addTempSkill("ww2_shendong_mark", "phaseEnd");
						player.addMark("ww2_shendong_mark", 1, false);
						player.markSkill("ww2_shendong_mark");
						player.update();
					},
				};
			}
			if (target === player) {
				player.storage.ww2ShandongSelfUsed = true;
				if (!(lib.skill as any).ww2_shandong_self_clear) {
					(lib.skill as any).ww2_shandong_self_clear = {
						charlotte: true,
						forced: true,
						silent: true,
						popup: false,
						trigger: { player: "phaseZhunbeiBegin" },
						filter(event: any, player: any) {
							return !!player.storage.ww2ShandongSelfUsed && !player.storage.ww2ExtraTurn;
						},
						async content(event: any, trigger: any, player: any) {
							delete player.storage.ww2ShandongSelfUsed;
							player.removeSkill("ww2_shandong_self_clear");
						},
					};
				}
				player.addSkill("ww2_shandong_self_clear");
			}
			target.storage.ww2ShendongFrom = player;
			target.storage.ww2ExtraTurn = true;
			// 由 ww2_shendong_enter 在额外回合开始时挂 buff/标记
			target.addSkill("ww2_shendong_enter");
			// 人类玩家不能 await（会卡住输入事件）；AI 额外回合需要立即推进，
			// 否则 runLoop 已经走远，额外阶段只留下一个空出牌阶段。
			target.insertPhase("ww2_shandong");
		},
		ai: {
			order: 3,
			result: {
				target_use: (p: any, t: any) =>
					t === p ? 4 + Math.max(0, 5 - p.hp) : scoreAllyTarget(p, t, { rescue: true }),
			},
		},
	},

	/** 戈林·狂妄：两张手牌当任意非延时锦囊使用。 */
	ww2_kuangwang: {
		audio: "ext:ww2kill/audio/skill:2",
		enable: "phaseUse",
		filter(event, player) {
			return !!findKuangwangPair(player);
		},
		async content(event, trigger, player) {
			const options = ["焦土攻势", "缴获", "会战", "游击战", "炮火覆盖", "破译", "军工动员", "友军攻击", "战场补给", "持久战"];
			const names = ["guohe", "shunshou", "juedou", "nanman", "wanjian", "huogong", "wugu", "jiedao", "wuzhong", "taoyuan"];
			let cards: any[] = [];
			if (!player.isUnderControl()) {
				// AI 不能保证随机的两张牌连续；直接挑一组合法牌，避免内容提前 return 后无限重试。
				cards = findKuangwangPair(player) || [];
			} else {
				const picked = await player
					.chooseCard("【狂妄】选择两张点数连续的手牌", 2, "h", (card: any, p: any) => {
						const selected = (ui as any)?.selected?.cards || [];
						const n = kuangwangNumber(card);
						if (selected.length === 0) {
							return p
								.getCards("h")
								.some((other: any) => other !== card && Math.abs(kuangwangNumber(other) - n) === 1);
						}
						return Math.abs(kuangwangNumber(selected[0]) - n) === 1;
					})
					.set("complexCard", true)
					.forResult();
				cards = (picked && picked.bool && picked.cards) || [];
			}
			if (cards.length !== 2 || Math.abs(kuangwangNumber(cards[0]) - kuangwangNumber(cards[1])) !== 1) return;
			// 玩家取消选目标时不误弃手牌；一旦确认使用（或 AI 发动）则在 finally 确保弃置这两张牌。
			let used = false;
			try {
				const res = await player
					.chooseControl(options)
					.set("prompt", "【狂妄】选择要转化成的锦囊")
					.set("ai", () => {
						const enemies = game.players.filter(t => t.isAlive() && t !== player && isEnemy(player, t));
						const allies = game.players.filter(t => t.isAlive() && t !== player && isAlly(player, t));
						// 1. 距离 1 有带牌敌人 → 缴获（下标 1）
						if (enemies.some(t => t.countCards("he") > 0 && player.distanceTo(t) <= 1)) return 1;
						// 2. 敌方人数显著多于盟友或残血多 → 炮火覆盖（下标 4）
						if (enemies.length >= allies.length + 1 && allies.every(a => a.hp >= 2)) return 4;
						// 3. 自己有余杀且存在低血/空手敌人 → 会战（下标 2）
						const remainSha = player.countCards("h", (c: any) => c.name === "sha" && !cards.includes(c));
						if (remainSha >= 1 && enemies.some(t => t.hp <= 2 || t.countCards("h") === 0)) return 2;
						// 4. 兜底拆敌关键牌 → 焦土攻势（下标 0）
						return enemies.some(t => t.countCards("he") > 0) ? 0 : 2;
					})
					.forResult();
				const idx = typeof res.index === "number" ? res.index : options.indexOf(String(res.control ?? ""));
				let cardName = names[idx] || "guohe";
				// AI 不选“战场补给”做净摸牌循环；玩家不限制次数，可以持续转化战场补给。
				if (!player.isUnderControl() && cardName === "wuzhong") cardName = "wanjian";
				const card = get.autoViewAs({ name: cardName, isCard: true }, cards);
				let targets: any[] = [];
				if (["nanman", "wanjian"].includes(cardName)) {
					targets = game.players.filter(t => t.isAlive() && t !== player);
				} else if (["wugu", "taoyuan"].includes(cardName)) {
					targets = game.players.filter(t => t.isAlive());
				} else if (cardName === "wuzhong") {
					targets = [player];
				} else if (cardName === "jiedao") {
					const primary = await player
						.chooseTarget("【狂妄·友军攻击】选择有武器的角色", 1, (c: any, p: any, t: any) => {
							if (t === p || !t.getCards("e").some((x: any) => get.subtype(x) === "equip1")) return false;
							return game.hasPlayer(v => v !== t && t.inRange(v) && lib.filter.targetEnabled({ name: "sha" }, t, v));
						})
						.forResult();
					const p1 = primary && primary.targets && primary.targets[0];
					if (!p1) return;
					const victim = await player
						.chooseTarget("【狂妄·友军攻击】选择【杀】的目标", 1, (c: any, p: any, t: any) => t !== p1 && p1.inRange(t) && lib.filter.targetEnabled({ name: "sha" }, p1, t))
						.forResult();
					const p2 = victim && victim.targets && victim.targets[0];
					if (!p2) return;
					targets = [p1, p2];
				} else {
					const target = await player
						.chooseTarget(`【狂妄】选择【${get.translation(cardName)}】的目标`, 1, (c: any, p: any, t: any) => {
							if (t === p) return false;
							if (cardName === "guohe") return t.countCards("he") > 0;
							if (cardName === "shunshou") return t.countCards("he") > 0 && lib.filter.targetEnabled(card, p, t);
							if (cardName === "huogong") return t.countCards("h") > 0;
							return true;
						})
						.set("ai", (t: any) => scoreEnemyTarget(player, t, { control: cardName === "guohe" || cardName === "shunshou" }))
						.forResult();
					const p1 = target && target.targets && target.targets[0];
					if (!p1) return;
					targets = [p1];
				}
				game.log(player, `发动【狂妄】，将两张手牌当做【${get.translation(cardName)}】使用`);
				used = true;
				// 交给 useCard 携带实体牌；转化牌本身不经过 chooseToUse 的弃置流程，需在 finally 弃置。
				await player.useCard(card, targets, false).forResult();
			} catch (e) {
				console.error("狂妄使用失败", e);
			} finally {
				if (used || !player.isUnderControl()) {
					const remain = cards.filter((c: any) => player.getCards("h").includes(c));
					if (remain.length) await player.discard(remain);
				}
			}
		},
		ai: { order: 5, result: { player: 1, target_use: (p: any, t: any) => enemyTargetUseScore(p, t, { control: true }) } },
	},
	/** 斯大林·督战：指定苏联角色，其给锦囊或减1点体力。 */
	ww2_duzhan: {
		audio: "ext:ww2kill/audio/skill:2",
		zhuSkill: true,
		enable: "phaseUse",
		usable: 1,
		filter(event, player) {
			return !duzhanCooldownActive(player);
		},
		filterTarget(card, player, target) {
			// 低体力/低手牌不督战；被督战后自减体力者下一轮跳过。
			return (
				target !== player &&
				target.isAlive() &&
				target.group === "ussr" &&
				target.hp >= 3 &&
				target.countCards("h") >= 2 &&
				!duzhanSkipActive(target)
			);
		},
		async content(event, trigger, player) {
			const target = event.targets[0];
			const discard = await player
				.chooseToDiscard("【督战】弃置一张牌", 1, "he")
				.set("ai", (card: any) => discardScore(card, player))
				.forResult();
			if (!discard || !discard.bool) return;
			const sha = target.getCards("h", c => c.name === "sha");
			const hasShaTarget = !!sha.length && game.hasPlayer(v => v !== target && target.inRange(v) && lib.filter.targetEnabled({ name: "sha" }, target, v));
			const tricks = target.getCards("h", c => get.type(c) === "trick");
			const options: string[] = [];
			if (hasShaTarget) options.push("对指定角色出【杀】");
			if (tricks.length) options.push("给斯大林一张锦囊牌");
			options.push("自减1点体力");
			const choice = await target
				.chooseControl(options)
				.set("prompt", "【督战】选择一项")
				.set("ai", () => duzhanOptionIndex(options))
				.forResult();
			const picked = choice.control;
			if (picked === "对指定角色出【杀】") {
				const victimResult = await player
					.chooseTarget("【督战】指定其攻击范围内的一名其他角色", 1, (c: any, p: any, t: any) => t !== target && target.inRange(t) && lib.filter.targetEnabled({ name: "sha" }, target, t))
					// 由被督战者出【杀】，按被督战者的敌我关系选择目标，而不是选第一个合法目标。
					.set("ai", (candidate: any) => scoreEnemyTarget(target, candidate, { sha: true }))
					.forResult();
				const victim = victimResult && victimResult.targets && victimResult.targets[0];
				if (!victim) return;
				await target.useCard(sha[0], victim, false);
			} else if (picked === "给斯大林一张锦囊牌") {
				const give = await target
					.chooseCard("【督战】选择交给斯大林的一张锦囊牌", "h", 1, (c: any) => get.type(c) === "trick")
					.set("ai", (card: any) => giveAwayScore(card, target))
					.forResult();
				const card = give && give.cards && give.cards[0];
				if (!card) return;
				await target.give(card, player);
			} else {
				await target.loseHp(1);
				// 下一次督战（下一轮）跳过该角色，避免连续压血。
				const round = Number((game as any).roundNumber) || 0;
				target.storage.ww2DuzhanSkipUntil = Math.max(Number(target.storage.ww2DuzhanSkipUntil) || 0, round + 1);
				player.storage.ww2DuzhanCooldownUntil = Math.max(Number(player.storage.ww2DuzhanCooldownUntil) || 0, round + 1);
				game.log(target, "因【督战】自减体力，下轮不再成为【督战】目标");
			}
		},
		ai: { order: 4, result: { player: 1, target_use: (p: any, t: any) => scoreAllyTarget(p, t, { giveCards: true }) } },
	},
	/** 曼施坦因·攻坚：手牌<3时，杀无视目标防具（青釭剑式）。 */
	ww2_gongjian: {
		audio: "ext:ww2kill/audio/skill:2",
		trigger: { player: "useCardToPlayered" },
		forced: true,
		filter(event, player) {
			if (!(event.card && event.card.name === "sha" && player.countCards("h") < 3 && event.target && event.target !== player)) {
				return false;
			}
			const hasArmor =
				Boolean(event.target.getEquip?.(2)) ||
				Boolean(event.target.getCards?.("e")?.some((c: any) => get.subtype(c) === "equip2"));
			return hasArmor;
		},
		async content(event, trigger, player) {
			const target = trigger.target;
			target.addTempSkill("qinggang2");
			target.storage.qinggang2 = target.storage.qinggang2 || [];
			target.storage.qinggang2.add(trigger.card);
			target.markSkill("qinggang2");
			game.log(player, "的【攻坚】令", target, "的防具无效");
		},
	},

	/** 毛泽东·统一战线：给一名角色一张手牌，本回合共享攻击范围。 */
	ww2_tongyizhanxian: {
		audio: "ext:ww2kill/audio/skill:2",
		enable: "phaseUse",
		usable: 1,
		filter(event, player) {
			return player.countCards("h") > 0 && game.hasPlayer(c => c !== player && c.isAlive());
		},
		filterTarget(card, player, target) {
			return target !== player && target.isAlive();
		},
		async content(event, trigger, player) {
			const target = event.targets[0];
			const cardResult = await player
				.chooseCard("【统一战线】选择交给目标的一张手牌", "h", 1)
				// 给盟友的低价值牌优先，不送关键牌。
				.set("ai", (card: any) => discardScore(card, player))
				.forResult();
			const card = cardResult && cardResult.cards && cardResult.cards[0];
			if (!card) return;
			await player.give(card, target);
			logGive(player, target, [card], "ww2_tongyizhanxian");
			if (!(lib.skill as any).ww2_tongyi_range) {
				(lib.skill as any).ww2_tongyi_range = {
					charlotte: true,
					mod: {
						targetInRange(card: any, player: any, target: any) {
							if (!card || card.name !== "sha") return;
							const partner = player.storage.ww2TongyiPartner;
							if (!partner || !partner.isAlive()) return;
							if (target.distanceTo(player) <= player.getAttackRange()) return true;
							if (target.distanceTo(partner) <= partner.getAttackRange()) return true;
						},
					},
				};
			}
			player.storage.ww2TongyiPartner = target;
			target.storage.ww2TongyiPartner = player;
			target.addMark("ww2_tongyi_mark", 1, false);
			player.storage.ww2TongyiMarkTarget = target;
			player.addTempSkill("ww2_tongyi_clear", "phaseAfter");
			player.addTempSkill("ww2_tongyi_range", "phaseAfter");
			target.addTempSkill("ww2_tongyi_range", "phaseAfter");
		},
		ai: { order: 3, result: { player: 1, target_use: (p: any, t: any) => scoreAllyTarget(p, t, { giveCards: true }) } },
		subSkill: {
			clear: {
				charlotte: true,
				forced: true,
				silent: true,
				popup: false,
				trigger: { player: "phaseAfter" },
				async content(event: any, trigger: any, player: any) {
					const target = player.storage.ww2TongyiMarkTarget;
					if (target) target.removeMark("ww2_tongyi_mark", target.countMark("ww2_tongyi_mark"), false);
					delete player.storage.ww2TongyiMarkTarget;
				},
			},
		},
	},
	/** 汪精卫·曲线救国：成为【杀】目标时弃一张牌，令出杀者弃掉此杀。 */
	ww2_quxianjiuguo: {
		audio: "ext:ww2kill/audio/skill:2",
		trigger: { target: "useCardToPlayered" },
		filter(event, player) {
			return !!(event.card && event.card.name === "sha" && event.target === player && event.player !== player && player.countCards("he") > 0);
		},
		async cost(event, trigger, player) {
			const wantAvoid = player.hp <= 2 || player.countCards("h", (c: any) => c.name === "shan") === 0;
			event.result = await player
				.chooseToDiscard("弃一张牌发动【曲线救国】", 1, "he")
				.set("ai", (card: any) => (wantAvoid ? discardScore(card, player) : 0))
				.forResult();
		},
		async content(event, trigger, player) {
			const attacker = trigger.player;
			const oldTarget = trigger.target;
			const sha = { name: "sha", isCard: true };
			const candidates = game.players.filter(t => {
				if (t === oldTarget || t === attacker || !t.isAlive()) return false;
				if (!attacker.inRange(t)) return false;
				try {
					return lib.filter.targetEnabled(sha, attacker, t);
				} catch (e) {
					return false;
				}
			});
			const options = candidates.length ? ["改为攻击范围内的另一名角色", "弃掉此【杀】"] : ["弃掉此【杀】"];
			const hasEnemyAlt = candidates.some(t => isEnemy(attacker, t));
			const choice = await attacker
				.chooseControl(options)
				.set("ai", () => (candidates.length && hasEnemyAlt ? 0 : options.length - 1))
				.forResult();
			if (choice.control === "改为攻击范围内的另一名角色") {
				const result = await attacker
					.chooseTarget("【曲线救国】选择新的【杀】目标", 1, (c: any, p: any, t: any) => candidates.includes(t))
					// 改判目标时仍按出杀者（attacker）的敌我评分，不选第一个合法目标。
					.set("ai", (candidate: any) => scoreEnemyTarget(attacker, candidate, { sha: true }))
					.forResult();
				const newTarget = result && result.targets && result.targets[0];
				if (!newTarget) return;
				trigger.target = newTarget;
				const parent = trigger.parent || (trigger.getParent && trigger.getParent("useCard"));
				if (parent && parent.targets) {
					parent.targets = parent.targets.map((t: any) => (t === oldTarget ? newTarget : t));
				}
				return;
			}
			// 弃掉整张【杀】
			const parent = trigger.parent || (trigger.getParent && trigger.getParent("useCard"));
			if (parent) parent.all_excluded = true;
			trigger.cancel();
		},
	},
	/** 罗斯福·宣言：与一名同盟国角色交换一张手牌，每回合限两次。 */
	ww2_xuanyan: {
		audio: "ext:ww2kill/audio/skill:2",
		enable: "phaseUse",
		usable: 1,
		filter(event, player) {
			return player.countCards("h") > 0 && game.hasPlayer(c => c !== player && c.isAlive() && ["usa", "uk", "china", "ussr"].includes(c.group));
		},
		async content(event, trigger, player) {
			const cards = await player
				.chooseCard("【宣言】选择要展示的一张手牌", "h", 1)
				.set("ai", (card: any) => xuanyanShowScore(card, player))
				.forResult();
			const shown = cards && cards.cards && cards.cards[0];
			if (!shown) return;
			const labels = ["杀", "闪", "救", "装甲集群"];
			const names = ["sha", "shan", "tao", "jiu"];
			// 按自己当前最缺的基本牌来要，而不是永远固定【杀】
			const pickedIndex = xuanyanTypeIndex(player);
			const pick = await player
				.chooseControl(labels)
				.set("prompt", "【宣言】指定一种基本牌")
				.set("ai", () => pickedIndex)
				.forResult();
			// chooseControl 可能只返回 control 文本，不返回 index；不能因此退回 AI 默认值。
			const pickedByControl = labels.indexOf(String((pick as any).control ?? ""));
			const idx = typeof (pick as any).index === "number" ? (pick as any).index : pickedByControl >= 0 ? pickedByControl : pickedIndex;
			const basicName = names[idx] || names[pickedIndex];
			game.log(player, "展示了", shown, "，宣言", get.translation(basicName));
			let target = player.next;
			while (target !== player) {
				const current = target;
				target = target.next;
				if (current === player || !current.isAlive()) continue;
				if (!["usa", "uk", "china", "ussr"].includes(current.group)) continue;
				const yes = await current
					.chooseBool(`【宣言】是否用一张【${labels[idx]}】与${get.translation(player)}展示的牌交换？`)
					.set("ai", () => shouldAllySwapXuanyan(current, player, basicName))
					.forResult();
				if (!yes.bool) continue;
				const matching = current.getCards("h", c => c.name === basicName);
				if (!matching.length) {
					game.log(current, "【宣言】没有", get.translation(basicName), "，无法交换", player);
					continue;
				}
				const choice = await current
					.chooseCard(`【宣言】选择一张【${labels[idx]}】交换`, "h", 1, (c: any) => c.name === basicName)
					.set("ai", (card: any) => xuanyanGiveScore(card, current, player, basicName))
					.forResult();
				const card = choice && choice.cards && choice.cards[0];
				if (!card) continue;
				await player.give(shown, current);
				await current.give(card, player);
				logSwap(player, current, "ww2_xuanyan");
				return;
			}
			game.log(player, "【宣言】没有同盟国角色交换，展示牌收回");
		},
		ai: {
			order(item, player) {
				const allies = game.players.filter(c => c !== player && c.isAlive() && isAlly(player, c));
				return shouldUseXuanyan(player, allies) ? 2 : 0;
			},
			result: { player: 1 },
		},
	},

	ww2_youbang: {
		audio: "ext:ww2kill/audio/skill:2",
		zhuSkill: true,
		group: ["ww2_youbang_respond"],
		// 出牌阶段主动发动（视为使用【杀】，受攻击范围与出杀次数限制）；回合外响应【闪】/【杀】由 ww2_youbang_respond 处理。
		enable: "phaseUse",
		filter(event, player) {
			if (!player.hasZhuSkill("ww2_youbang")) return false;
			if (player.countCards("h") === 0) return false;
			if (!game.hasPlayer(c => c !== player && c.isAlive() && ["usa", "uk", "china", "ussr", "france"].includes(c.group))) {
				return false;
			}
			return game.hasPlayer(t => t !== player && t.isAlive() && player.canUse({ name: "sha", isCard: true }, t));
		},
		filterTarget(card, player, target) {
			return target !== player && target.isAlive() && player.canUse({ name: "sha", isCard: true }, target);
		},
		selectTarget: 1,
		async content(event, trigger, player) {
			const target = (event.targets && event.targets[0]) || event.target;
			if (!target) return;
			const name = "sha";
			const discard = await player
				.chooseToDiscard("【友邦】弃置一张手牌", 1, "h")
				.set("ai", (card: any) => youbangDiscardScore(card, player))
				.forResult();
			if (!discard || !discard.bool) return;
			let anyHelped = false;
			let current = player.next;
			while (current !== player) {
				event.current = current;
				if (current.isAlive() && ["usa", "uk", "china", "ussr", "france"].includes(current.group)) {
					const hasNeed = current.countCards("h", (c: any) => c.name === name) > 0;
					if (!hasNeed) {
						game.log(current, "【友邦】没有", get.translation(name), "，无法帮助", player);
						current = current.next;
						continue;
					}
					player.storage.ww2Youbanging = true;
					const next = current.chooseToRespond({
						prompt: `【友邦】是否替${get.translation(player)}打出一张${get.translation(name)}？`,
						filterCard: get.filter({ name }),
					});
					next.set("source", player);
					next.set("ai", (card: any) => youbangRespondScore(card, current, player, name, { active: true }));
					const result = await next.forResult();
					player.storage.ww2Youbanging = false;
					if (result && result.bool) {
						anyHelped = true;
						game.log(current, "【友邦】替", player, "打出", get.translation(name));
						await player.useCard({ name: "sha", isCard: true }, target);
						return;
					}
					game.log(current, "【友邦】选择不帮", player, "打出", get.translation(name));
				}
				current = current.next;
			}
			if (!anyHelped) {
				const phaseUse = event.getParent?.("phaseUse");
				if (phaseUse) phaseUse._ww2YoubangFailed = true;
				game.log(player, "【友邦】没有同盟国角色愿意打出", get.translation(name), "，未生效");
			}
		},

		ai: {
			order(item: any, player: any) {
				// 本出牌阶段已无人响应时不再重复发动，避免 AI 烧光手牌。
				const curEv: any = _status.event;
				const phaseUse = curEv?.name === "phaseUse" ? curEv : curEv?.getParent?.("phaseUse");
				if (phaseUse?._ww2YoubangFailed) return 0;
				// 所有其他同盟国角色均无手牌时，无人可能响应，不发动。
				if (!game.hasPlayer(c => c !== player && c.isAlive() && ["usa", "uk", "china", "ussr", "france"].includes(c.group) && c.countCards("h") > 0)) {
					return 0;
				}
				// 手牌已有杀时直接出自己的杀，不额外烧弃牌；无杀且有可弃冗余牌时才借盟友之杀进攻。
				if (player.countCards("h", (c: any) => c.name === "sha") > 0) return 0;
				if (player.countCards("h") <= 1 && player.hp <= 2) return 0;
				return 3;
			},
			result: { target_use: (p: any, t: any) => enemyTargetUseScore(p, t, { sha: true }) },
			respondShan: true,
			respondSha: true,
		},
	},

	ww2_youbang_respond: {
		audio: "ext:ww2kill/audio/skill:2",
		sourceSkill: "ww2_youbang",
		trigger: { player: ["chooseToRespondBefore", "chooseToUseBefore"] },
		filter(event, player) {
			if (event.responded) return false;
			if (event._ww2YoubangTried) return false;
			if (player.storage.ww2Youbanging) return false;
			if (!player.hasZhuSkill("ww2_youbang")) return false;
			// 出牌阶段主动出杀由主技能 ww2_youbang 处理，此处只处理回合外/响应场景。
			if (event.type === "phase") return false;
			if (player.countCards("h") === 0) return false;
			const needShan = !!event.filterCard?.({ name: "shan", isCard: true }, player, event);
			const needSha = !needShan && event.name === "chooseToRespond" && !!event.filterCard?.({ name: "sha", isCard: true }, player, event);
			if (!needShan && !needSha) return false;
			return game.hasPlayer(c => c !== player && c.isAlive() && ["usa", "uk", "china", "ussr", "france"].includes(c.group));
		},
		prompt(event, player) {
			const needShan = !!event.filterCard?.({ name: "shan", isCard: true }, player, event);
			return `是否发动【友邦】弃置一张手牌，询问其他同盟国角色替你打出一张【${needShan ? "闪" : "杀"}】？`;
		},
		check(event, player) {
			const needShan = !!event.filterCard?.({ name: "shan", isCard: true }, player, event);
			const need = needShan ? "shan" : "sha";
			if (needShan && event.player && get.damageEffect(player, event.player, player) >= 0) return false;
			const hasAllyWithHand = game.hasPlayer(
				c => c !== player && c.isAlive() && ["usa", "uk", "china", "ussr", "france"].includes(c.group) && c.countCards("h") > 0
			);
			return shouldUseYoubang(player, need, { hasAlly: hasAllyWithHand });
		},
		async content(event, trigger, player) {
			trigger._ww2YoubangTried = true;
			const needShan = !!trigger.filterCard?.({ name: "shan", isCard: true }, player, trigger);
			const name = needShan ? "shan" : "sha";
			const discard = await player
				.chooseToDiscard("【友邦】弃置一张手牌", 1, "h")
				.set("ai", (card: any) => youbangDiscardScore(card, player))
				.forResult();
			if (!discard || !discard.bool) return;
			let anyHelped = false;
			let current = player.next;
			while (current !== player) {
				event.current = current;
				if (current.isAlive() && ["usa", "uk", "china", "ussr", "france"].includes(current.group)) {
					const hasNeed = current.countCards("h", (c: any) => c.name === name) > 0;
					if (!hasNeed) {
						game.log(current, "【友邦】没有", get.translation(name), "，无法帮助", player);
						current = current.next;
						continue;
					}
					player.storage.ww2Youbanging = true;
					const next = current.chooseToRespond({
						prompt: `【友邦】是否替${get.translation(player)}打出一张${get.translation(name)}？`,
						filterCard: get.filter({ name }),
					});
					next.set("source", player);
					next.set("ai", (card: any) => youbangRespondScore(card, current, player, name));
					const result = await next.forResult();
					player.storage.ww2Youbanging = false;
					if (result && result.bool) {
						anyHelped = true;
						game.log(current, "【友邦】替", player, "打出", get.translation(name));
						trigger.result = { bool: true, card: { name, isCard: true } };
						trigger.responded = true;
						trigger.animate = false;
						return;
					}
					game.log(current, "【友邦】选择不帮", player, "打出", get.translation(name));
				}
				current = current.next;
			}
			if (!anyHelped) {
				game.log(player, "【友邦】没有同盟国角色愿意打出", get.translation(name), "，你仍可正常使用或打出");
			}
		},
	},
	/** 莫德尔·合围：出牌阶段限一次，先弃两张黑色手牌，再选择多名位置连续的角色，本回合被合围者与未被合围者距离视为无限大。 */
	ww2_hewei: {
		audio: "ext:ww2kill/audio/skill:2",
		enable: "phaseUse",
		usable: 1,
		filter(event, player) {
			const aliveCount = game.players.filter(p => p.isAlive()).length;
			return aliveCount >= 2 && player.countCards("h", c => get.color(c) === "black") >= 2;
		},
		async content(event, trigger, player) {
			const discard = await player
				.chooseToDiscard("【合围】弃置两张黑色手牌", 2, "h", (c: any) => get.color(c) === "black")
				.set("ai", (card: any) => discardScore(card, player))
				.forResult();
			if (!discard || !discard.bool) {
				const stat = player.getStat?.("skill");
				if (stat && stat.ww2_hewei > 0) stat.ww2_hewei--;
				return;
			}
			const alive = game.players.filter(p => p.isAlive());
			const n = alive.length;
			const maxCount = n - 1;
			if (maxCount < 1) return;

			const isContiguousArc = (list: any[]): boolean => {
				if (list.length <= 0 || list.length >= n) return false;
				if (list.length === 1) return alive.includes(list[0]);
				const idxSet = new Set(list.map(p => alive.indexOf(p)).filter(i => i >= 0));
				if (idxSet.size !== list.length) return false;
				let transitions = 0;
				for (let i = 0; i < n; i++) {
					if (idxSet.has(i) && !idxSet.has((i + 1) % n)) transitions++;
				}
				return transitions === 1;
			};

			const targetResult = await player
				.chooseTarget(
					`【合围】点击选择1至${maxCount}名位置连续的角色（再点取消）`,
					[1, maxCount],
					(c: any, p: any, t: any) => {
						if (!alive.includes(t)) return false;
						const cur: any[] = ((ui as any)?.selected?.targets || []).slice();
						if (cur.length === 0) return true;
						if (cur.includes(t)) return true;
						if (cur.length >= maxCount) return false;
						return isContiguousArc([...cur, t]);
					}
				)
				.set("complexTarget", true)
				.set("filterOk", () => isContiguousArc((ui as any)?.selected?.targets || []))
				.set("ai", (target: any) => {
					if (isEnemy(player, target)) return 10 + (target.isZhu ? 5 : 0);
					return -25;
				})
				.forResult();

			const selected: any[] = (targetResult && targetResult.bool && targetResult.targets) || [];
			if (!isContiguousArc(selected)) return;

			if (!(lib.skill as any).ww2_hewei_mark) {
				(lib.skill as any).ww2_hewei_mark = {
					charlotte: true,
					mark: true,
					marktext: "围",
					intro: {
						content: "受到「合围」影响，与未被合围角色距离为无限大。",
					},
					mod: {
						globalFrom(from: any, to: any) {
							if (from.hasSkill("ww2_hewei_mark") && !to.hasSkill("ww2_hewei_mark")) return 99;
						},
						globalTo(from: any, to: any) {
							if (!from.hasSkill("ww2_hewei_mark") && to.hasSkill("ww2_hewei_mark")) return 99;
						},
					},
					onremove(p: any) {
						const cnt = p.countMark?.("ww2_hewei_mark") || 0;
						if (cnt > 0) p.removeMark("ww2_hewei_mark", cnt, false);
					},
				};
			}
			if (!(lib.skill as any).ww2_hewei_cleanup) {
				(lib.skill as any).ww2_hewei_cleanup = {
					charlotte: true,
					forced: true,
					silent: true,
					trigger: { player: ["phaseBegin", "dieAfter"] },
					async content(ev: any, tr: any, p: any) {
						for (const pl of game.players.concat(game.dead || [])) {
							if (pl.hasSkill?.("ww2_hewei_mark")) pl.removeSkill("ww2_hewei_mark");
						}
						p.removeSkill("ww2_hewei_cleanup");
					},
				};
			}
			// 若场上存在旧的合围标记，先清理再施加新一轮合围。
			for (const pl of game.players.concat(game.dead || [])) {
				if (pl.hasSkill?.("ww2_hewei_mark")) pl.removeSkill("ww2_hewei_mark");
			}
			for (const target of selected) {
				if (!target || !target.isAlive()) continue;
				target.addSkill("ww2_hewei_mark");
				target.addMark("ww2_hewei_mark", 1, false);
				target.markSkill("ww2_hewei_mark");
			}
			player.addSkill("ww2_hewei_cleanup");
			game.log(player, "对", selected, "发动了【合围】（持续至下回合开始）");
		},
		ai: {
			order: 3,
			result: {
				player(player: any) {
					return game.hasPlayer(t => t.isAlive() && isEnemy(player, t)) ? 1 : 0;
				},
			},
		},
	},
	/** 蒋介石·兵谏：中国角色出牌阶段开始时，将至多两张【杀】/【会战】交给你。 */
	ww2_bingjian: {
		audio: "ext:ww2kill/audio/skill:2",
		zhuSkill: true,
		trigger: { global: "phaseUseBegin" },
		filter(event, player) {
			return event.player !== player && event.player.group === "china" && event.player.countCards("h", c => c.name === "sha" || c.name === "juedou") > 0;
		},
		check(event, player) {
			return isAlly(event.player, player);
		},
		async content(event, trigger, player) {
			const giver = trigger.player;
			const giverEnemyInRange = game.hasPlayer(t => t !== giver && t.isAlive() && isEnemy(giver, t) && giver.inRange(t));
			const shaCount = giver.countCards("h", (c: any) => c.name === "sha");
			const picked = await giver
				.chooseCard("【兵谏】选择交给蒋介石的牌（0~2张）", [0, 2], "h", (c: any) => c.name === "sha" || c.name === "juedou")
				.set("ai", (card: any) => {
					if (!isAlly(giver, player)) return -100;
					// 队友自己攻击范围内有敌人且只有 1 张杀、主公又不危急时，保留 1 张杀不把自己掏空。
					if (card.name === "sha" && shaCount <= 1 && giverEnemyInRange && player.hp > 2) return 0;
					let score = 1;
					if (player.countCards("h") <= 2) score += 3;
					if (player.hp <= 2) score += 2;
					if (card.name === "sha") score += 1;
					return score;
				})
				.forResult();
			const cards = (picked && picked.cards) || [];
			if (!cards.length) return;
			await giver.give(cards, player);
			logGive(giver, player, cards, "ww2_bingjian");
		},
	},
	/** 裕仁天皇·勤皇：日本角色出牌阶段开始时，可给你一张【桃】并翻面。 */
	ww2_qinhuang: {
		audio: "ext:ww2kill/audio/skill:2",
		zhuSkill: true,
		trigger: { player: "damageEnd" },
		filter(event, player) {
			if (event.num <= 0 || player.hp <= 0) return false;
			return game.hasPlayer(
				c => c !== player && c.isAlive() && !c.isTurnedOver() && c.group === "japan" && c.countCards("h", card => card.name === "tao") > 0
			);
		},
		async content(event, trigger, player) {
			const givers = game.filterPlayer(c => c !== player && c.isAlive() && !c.isTurnedOver() && c.group === "japan" && c.countCards("h", card => card.name === "tao") > 0);
			for (const giver of givers) {
				const tao = giver.getCards("h", c => c.name === "tao");
				if (!tao.length) continue;
				const yes = await giver
					.chooseBool(`【勤皇】是否将一张【救】交给${get.translation(player)}并翻面？`)
					.set("ai", () => shouldQinhuangGive(giver, player))
					.forResult();
				if (yes.bool) {
					await giver.give(tao[0], player);
					logGive(giver, player, [tao[0]], "ww2_qinhuang");
					await giver.turnOver();
				}
			}
		},
	},

	/** 张伯伦·绥靖（锁定技近似）：回合开始时，你总是会被【绥靖政策】影响。 */
	ww2_suijing: {
		locked: true,
		forced: true,
		trigger: { player: "phaseJudgeBegin" },
		filter(event, player) {
			return player.hasJudge("lebu");
		},
		async content(event, trigger, player) {
			const judges = player.getCards("j", (c: any) => c.name === "lebu");
			if (!judges.length) return;
			await player.discard(judges);
			player.storage.ww2YinmouPassive = true;
			player.skip("phaseUse");
			game.log(player, "的【绥靖】跳过判定，直接受到【绥靖政策】影响");
			voiceSkill(player, "ww2_suijing");
		},
	},
	/** 张伯伦·阴谋：可跳过出牌阶段，并翻面一名角色。 */
	ww2_yinmou: {
		audio: "ext:ww2kill/audio/skill:2",
		trigger: { player: ["phaseUseBefore", "phaseJudgeAfter"] },
		async content(event, trigger, player) {
			const passive = player.storage.ww2YinmouPassive;
			if (passive) delete player.storage.ww2YinmouPassive;
			const skipped = player.skipList?.includes("phaseUse");
			if (!passive && !skipped) {
				const wantSkip = () => {
					if (player.countCards("h") < 2) return false;
					const hasAttack = player.countCards("h", (c: any) => ["sha", "juedou", "nanman", "wanjian"].includes(c.name)) > 0;
					const hasEnemyCore = game.hasPlayer(
						t => t !== player && t.isAlive() && isEnemy(player, t) && !t.isTurnedOver() && (t.isZhu || t.countCards("h") >= 3)
					);
					return !hasAttack && hasEnemyCore;
				};
				const yes = await player
					.chooseBool("【阴谋】是否主动跳过出牌阶段？")
					.set("ai", wantSkip)
					.forResult();
				if (!yes.bool) return;
				player.skip("phaseUse");
			}
			if (!player.countCards("h")) return;
			if (!game.hasPlayer(c => c !== player && c.isAlive() && !c.isTurnedOver())) return;
			const discard = await player
				.chooseToDiscard("【阴谋】弃一张手牌，令一名正面朝上的角色翻面", 1, "h")
				.set("ai", (card: any) => discardScore(card, player))
				.forResult();
			if (!discard || !discard.bool) return;
			const result = await player
				.chooseTarget("【阴谋】选择一名正面朝上的其他角色", 1, (card: any, p: any, t: any) => t !== p && t.isAlive() && !t.isTurnedOver())
				// 翻面是控制效果：优先敌方核心/高威胁，而不是第一个合法目标。
				.set("ai", (candidate: any) => scoreEnemyTarget(player, candidate, { control: true }))
				.forResult();
			const target = result && result.targets && result.targets[0];
			if (target) await target.turnOver();
		},
	},
	/** 墨索里尼·助纣：有人对另一角色使用【杀】且后者打出【闪】时，你可给杀使用者一张手牌。 */
	ww2_zhuzhou: {
		audio: "ext:ww2kill/audio/skill:2",
		trigger: { global: "useCard" },
		filter(event, player) {
			if (!event.card || event.card.name !== "shan" || event.player === player || player.countCards("h") === 0) return false;
			const shaEvent = event.getParent && event.getParent("useCard");
			if (
				!shaEvent ||
				!shaEvent.card ||
				shaEvent.card.name !== "sha" ||
				!shaEvent.player ||
				shaEvent.player === player ||
				!shaEvent.targets ||
				!shaEvent.targets.includes(event.player)
			) {
				return false;
			}
			// 只资助友方出杀者；敌人杀被闪时绝不给牌。
			return isAlly(player, shaEvent.player);
		},
		check(event, player) {
			// 自己低血且仅剩最后一张防御牌时不硬送。
			if (player.hp <= 1 && player.countCards("h") <= 1) return false;
			return player.getCards("h").some((c: any) => giveAwayScore(c, player) > 0);
		},
		async content(event, trigger, player) {
			const shaEvent = trigger.getParent("useCard");
			const target = shaEvent && shaEvent.player;
			if (!target || !target.isAlive()) return;
			const result = await player
				.chooseCard(`【助纣】选择一张手牌交给${get.translation(target)}`, "h", 1)
				.set("ai", (card: any) => giveAwayScore(card, player))
				.forResult();
			const card = result && result.cards && result.cards[0];
			if (!card) return;
			await player.give(card, target);
			game.log(player, "发动【助纣】，将一张手牌交给", target);
		},
	},

	/** 墨索里尼·出逃：体力1且有装备时，杀/会战/炮火覆盖对你无效；游击战对你伤害+1。 */
	ww2_chutao: {
		locked: true,
		forced: true,
		mod: {
			targetEnabled(card, player, target) {
				if (!card) return;
				if (target.hp === 1 && hasArmorOrVehicle(target) && ["sha", "juedou", "wanjian"].includes(card.name)) {
					return false;
				}
			},
		},
		trigger: { player: "damageBegin1" },
		filter(event, player) {
			return !!(event.card && event.card.name === "nanman" && player.hp === 1 && hasArmorOrVehicle(player));
		},
		async content(event, trigger, player) {
			trigger.num++;
		},
	},

	/** 希姆莱·借口：令目标对你出【杀】；否则你弃一张【杀】，视为对其使用【焦土】或【会战】。 */
	ww2_jiekou: {
		audio: "ext:ww2kill/audio/skill:2",
		enable: "phaseUse",
		usable: 1,
		filter(event, player) {
			return player.countCards("h", c => c.name === "sha") > 0;
		},
		filterTarget(card, player, target) {
			return target !== player && target.isAlive() && target.inRange(player);
		},
		async content(event, trigger, player) {
			const target = event.targets[0];
			const targetSha = target.getCards("h", c => c.name === "sha" && target.canUse(c, player));
			const labels = [];
			if (targetSha.length) labels.push("对你使用一张【杀】");
			labels.push("由你弃一张【杀】");
			const choice = await target
				.chooseControl(labels)
				.set("prompt", "【借口】选择一项")
				.set("ai", () => labels.length - 1)
				.forResult();
			if (choice.control === "对你使用一张【杀】") {
				await target.useCard(targetSha[0], player, false);
				return;
			}
			const mine = player.getCards("h", c => c.name === "sha");
			if (!mine.length) return;
			const discard = await player
				.chooseToDiscard("【借口】弃置一张【杀】", 1, "h", (c: any) => c.name === "sha")
				.set("ai", (card: any) => discardScore(card, player))
				.forResult();
			const sha = discard && discard.cards && discard.cards[0];
			if (!sha) return;
			const pick = await player
				.chooseControl("焦土攻势", "会战")
				.set("prompt", "【借口】选择视为使用的锦囊")
				.set("ai", () => {
					// 目标无牌可拆，或目标残血且我方仍有余杀时选会战直接打伤害。
					const targetCards = target.countCards("he");
					const remainSha = player.countCards("h", (c: any) => c.name === "sha");
					if (targetCards === 0) return "会战";
					if (target.hp <= 2 && remainSha >= 1) return "会战";
					return "焦土攻势";
				})
				.forResult();
			const cardName = pick.control === "会战" ? "juedou" : "guohe";
			await player.useCard({ name: cardName }, target, false);
		},
		ai: { order: 4, result: { target_use: (p: any, t: any) => enemyTargetUseScore(p, t, { control: true }) } },
	},

	/** 希姆莱·恐怖（简化）：弃一张牌，令至多三名角色猜测类型，猜错者减1点体力，然后你翻面。 */
	ww2_kongbu: {
		audio: "ext:ww2kill/audio/skill:2",
		enable: "phaseUse",
		usable: 1,
		multitarget: true,
		filter(event, player) {
			return player.countCards("h") > 0;
		},
		filterTarget(card, player, target) {
			return target !== player && target.isAlive();
		},
		selectTarget: [1, 3],
		async content(event, trigger, player) {
			const picked = await player.chooseCard("【恐怖】选择一张正面朝下的手牌", "h", 1).set("ai", (card: any) => discardScore(card, player)).forResult();
			const card = picked && picked.cards && picked.cards[0];
			if (!card) return;
			const type = get.type(card, null, player);
			const labels = ["基本牌", "锦囊牌", "装备牌"];
			const types = ["basic", "trick", "equip"];
			const actual = types.indexOf(type);
			// 直接弃置，不再用 lose 的位置参数；避免不同版本对 position 处理不一致。
			await player.discard(card);
			const targets = event.targets || (event.target ? [event.target] : []);
			for (const target of targets) {
				if (!target || target === player || !target.isAlive()) continue;
				const choice = await target
					.chooseControl(labels)
					.set("prompt", "【恐怖】猜测这张牌的类型")
					.set("ai", () => Math.floor(Math.random() * 3))
					.forResult();
				// 真实 UI 可能只返回 control 文本，驱动/版本不一定有 index。
				const chosen = typeof (choice as any).index === "number" ? (choice as any).index : labels.indexOf(String((choice as any).control ?? ""));
				game.log(target, "猜测为", labels[chosen] || "未知");
				if (chosen !== actual) await target.loseHp(1);
			}
			await player.turnOver();
		},
		ai: {
			order(item: any, player: any) {
				// 恐怖会令自己翻面，仅在血线安全且场上至少 2 名敌人（或有 1 血敌核可击杀）时才发动。
				if (player.hp <= 1) return 0;
				const enemies = (game.players || []).filter((t: any) => t && t !== player && t.isAlive() && isEnemy(player, t));
				if (enemies.length >= 2 || enemies.some((t: any) => t.hp <= 1)) return 3;
				return 0;
			},
			result: { target_use: (p: any, t: any) => enemyTargetUseScore(p, t, { control: true }) },
		},
	},
	/** 冈村宁次·免罪（近似）：判定前弃一张同花色手牌，然后重新判定并替换结果。 */
	ww2_mianzui: {
		audio: "ext:ww2kill/audio/skill:2",
		trigger: { player: "judge" },
		filter(event, player) {
			if (!event || !triggerInJudgePhase(event)) return false;
			const judged = player.judging && player.judging[0];
			return !!(judged && player.countCards("h", c => get.suit(c) === get.suit(judged)) > 0);
		},
		check(event, player) {
			// 只有改判后收益真的变高才发动，避免无意义弃牌
			const judged = player.judging && player.judging[0];
			if (!judged) return false;
			const suit = get.suit(judged);
			const candidates = player.getCards("h", (card: any) => get.suit(card) === suit);
			return shouldUseMianzui(player, judged, event.judge, candidates);
		},
		async content(event, trigger, player) {
			const judged = player.judging && player.judging[0];
			if (!judged) return;
			const suit = get.suit(judged);
			const discard = await player
				.chooseToDiscard(`【免罪】弃一张${get.translation(suit)}手牌，然后指定判定结果`, 1, "h", (card: any) => get.suit(card) === suit)
				.set("ai", (card: any) => discardScore(card, player))
				.forResult();
			if (!discard || !discard.bool) return;
			const suits = ["spade", "heart", "club", "diamond"];
			const labels = ["♠ 黑桃", "♥ 红桃", "♣ 梅花", "♦ 方块"];
			// 根据判定函数选择期望收益最高的花色，而不是固定选第一项
			const bestSuit = pickJudgeSuit(trigger.judge, judgeBaseResult(judged));
			const bestIndex = judgeSuitIndex(bestSuit);
			const pick = await player
				.chooseControl(labels)
				.set("prompt", "【免罪】指定本次判定结果的花色")
				.set("ai", () => bestIndex)
				.forResult();
			const chosenIndex = typeof pick.index === "number" ? pick.index : bestIndex;
			const chosenSuit = suits[chosenIndex] || bestSuit;
			judged.suit = chosenSuit;
			player.judging[0] = judged;
			trigger.judging = player.judging;
			game.log(player, "【免罪】弃牌并指定判定结果为", labels[chosenIndex]);
		},
	},

	/** 凯塞林·轰炸：摸牌阶段少摸一张，本回合【杀】可额外指定一名目标。 */
	ww2_hongzha: {
		audio: "ext:ww2kill/audio/skill:2",
		trigger: { player: "phaseDrawBegin2" },
		filter(event, player) {
			return !event.numFixed && event.num > 0;
		},
		async cost(event, trigger, player) {
			const wantHongzha = () => {
				if (player.countCards("h", (c: any) => c.name === "sha") <= 0) return false;
				const enemiesInRange = (game.players || []).filter(
					(t: any) => t && t !== player && t.isAlive() && isEnemy(player, t) && player.inRange(t)
				);
				return enemiesInRange.length >= 2;
			};
			event.result = await player.chooseBool("是否少摸一张牌？本回合【杀】可额外指定一名目标").set("ai", wantHongzha).forResult();
		},
		async content(event, trigger, player) {
			trigger.num--;
			if (!(lib.skill as any).ww2_hongzha_buff) {
				(lib.skill as any).ww2_hongzha_buff = {
					charlotte: true,
					mod: {
						selectTarget(card: any, player: any, range: any) {
							if (card && card.name === "sha" && range[1] !== -1) {
								range[1] += 1;
							}
						},
					},
				};
			}
			player.addTempSkill("ww2_hongzha_buff", "phaseAfter");
		},
	},

	/** 曼施坦因·远谋：出牌阶段存一张“远谋”牌；回合外可用/打出，之后摸一张。 */
	ww2_yuanmou: {
		audio: "ext:ww2kill/audio/skill:2",
		enable: "phaseUse",
		usable: 1,
		filter(event, player) {
			return player.countCards("h") > 0;
		},
		prompt: "将一张手牌作为“远谋”牌移出手牌（可替换已有的远谋牌）",
		async content(event, trigger, player) {
			const result = await player
				.chooseCard("选择一张手牌作为“远谋”牌", "h", 1)
				.set("ai", (card: any) => {
					// 回合外使用/打出远谋牌可摸 1 张，优先存【闪】【无懈】【救/桃】或【杀】。
					if (card.name === "shan") return 10;
					if (card.name === "wuxie") return 9;
					if (card.name === "tao") return 8;
					if (card.name === "sha") return 6;
					return 2;
				})
				.forResult();
			const card = result.cards && result.cards[0];
			if (!card) return;
			const old = player.getExpansions("ww2_yuanmou");
			if (old.length) {
				await player.gain(old, player);
				player.removeMark("ww2_yuanmou_mark", player.countMark("ww2_yuanmou_mark"), false);
				game.log(player, "收回了旧的“远谋”牌");
			}
			await player.addToExpansion({ cards: [card], gaintag: ["ww2_yuanmou"], animate: "gain2" });
			player.addMark("ww2_yuanmou_mark", 1, false);
			player.addSkill("ww2_yuanmou_play");
			player.addSkill("ww2_yuanmou_draw");
			game.log(player, "将", card, "作为“远谋”牌移出手牌");
		},
		ai: {
			order(item: any, player: any) {
				const old = player.getExpansions("ww2_yuanmou");
				const hasOffTurnCard = player.countCards("h", (c: any) => ["shan", "wuxie", "tao", "sha"].includes(c.name)) > 0;
				if (old.length && old.some((c: any) => ["shan", "wuxie", "tao"].includes(c.name)) && player.countCards("h") <= player.hp) {
					return 0;
				}
				return hasOffTurnCard || player.countCards("h") > player.hp ? 1.5 : 0;
			},
			result: { player: 1 },
		},
		subSkill: {
			play: {
				charlotte: true,
				enable: ["chooseToUse", "chooseToRespond"],
				hiddenCard(player: any, name: string) {
					return player.getExpansions("ww2_yuanmou").some((c: any) => c.name === name);
				},
				filter(event: any, player: any) {
					if ((_status as any).currentPhase === player) return false;
					return player.getExpansions("ww2_yuanmou").some((card: any) => event.filterCard(card, player, event));
				},
				chooseButton: {
					dialog(event: any, player: any) {
						return ui.create.dialog("远谋", player.getExpansions("ww2_yuanmou"), "hidden");
					},
					filter(button: any, player: any) {
						const evt = _status.event.getParent();
						return evt.filterCard(button.link, player, evt);
					},
					check(button: any) {
						const player = get.player();
						// 回合外使用/打出远谋牌会额外摸 1 张，优先于手牌打出。
						if (get.event().getParent().type !== "phase") return 15;
						return player.getUseValue(button.link) + 8;
					},
					backup(links: any[], player: any) {
						const card = links[0];
						card.storage = { ...(card.storage || {}), ww2_yuanmou: true };
						return {
							filterCard(c: any) { return c === card; },
							selectCard: -1,
							position: "x",
							viewAs: card,
							card,
						};
					},
					prompt(links: any[]) {
						return `使用“远谋”牌：${get.translation(links[0])}`;
					},
				},
				ai: {
					order: 20,
					respondSha: true,
					respondShan: true,
					save: true,
					wuxie: true,
					skillTagFilter(player: any, tag: string) {
						const exp = player.getExpansions("ww2_yuanmou");
						if (!exp.length) return false;
						if (tag === "respondSha") return exp.some((c: any) => c.name === "sha");
						if (tag === "respondShan") return exp.some((c: any) => c.name === "shan");
						if (tag === "save") return exp.some((c: any) => c.name === "tao");
						if (tag === "wuxie") return exp.some((c: any) => c.name === "wuxie");
						return true;
					},
					result: { player: 1 },
				},
			},
			draw: {
				charlotte: true,
				forced: true,
				trigger: { player: ["useCardAfter", "respondAfter"] },
				filter(event: any, player: any) {
					return !!(event.card && event.card.storage && event.card.storage.ww2_yuanmou);
				},
				async content(event: any, trigger: any, player: any) {
					const card = trigger.card;
					if (card && card.storage) delete card.storage.ww2_yuanmou;
					const stored = player.getExpansions("ww2_yuanmou");
					if (stored.includes(card)) await player.loseToDiscardpile([card]);
					await player.draw();
					if (!player.getExpansions("ww2_yuanmou").length) {
						player.removeMark("ww2_yuanmou_mark", player.countMark("ww2_yuanmou_mark"), false);
					}
					game.log(player, "使用了“远谋”牌，摸一张牌");
					if (!player.getExpansions("ww2_yuanmou").length) {
						player.removeSkill("ww2_yuanmou_play");
						player.removeSkill("ww2_yuanmou_draw");
					}
				},
			},
		},
	},

	/** 罗科索夫斯基·猛进（近似）：你的出牌阶段，其他角色不能使用【救】或【装甲集群】。 */
	ww2_mengjin: {
		locked: true,
		forced: true,
		trigger: { global: "useCard" },
		filter(event, player) {
			if (event.player === player) return false;
			if (_status.currentPhase !== player) return false;
			if (!event.card) return false;
			// 其他角色不能使用装甲集群（jiu），
			// 救（tao）只允许对濒死角色使用。
			if (event.card.name === "jiu") return true;
			if (event.card.name !== "tao") return false;
			const targets = event.targets || (event.target ? [event.target] : []);
			return !targets.some((t: any) => t && (t.isDying?.() || t.hp <= 0));
		},
		async content(event, trigger, player) {
			trigger.cancel();
		},
	},
	/**
	 * 莫德尔·独断（近似）：「其他轴心国角色的技能对你无效」。
	 * 引擎无通用的「技能免疫」钩子，这里拦截「非卡牌来源（即技能）的伤害」。
	 */
	ww2_duduan: {
		audio: "ext:ww2kill/audio/skill:2",
		locked: true,
		forced: true,
		trigger: { player: "phaseBegin" },
		filter(event, player) {
			return !!(player.storage.ww2ExtraTurn || (player.storage.ww2BlitzAwaitExtra && player.storage.ww2BlitzActive));
		},
		async content(event, trigger, player) {
			game.log(player, "触发了【独断】，本额外回合无法使用【杀】");
		},
		mod: {
			cardEnabled(card: any, player: any) {
				if (card && card.name === "sha" && player.storage.ww2ExtraTurn) return false;
			},
		},
	},

	/** 被动/无时机技能的语音播报：仅负责按约定条件触发台词。 */
	ww2_voice_cues: {
		charlotte: true,
		forced: true,
		silent: true,
		popup: false,
		trigger: {
			player: ["phaseBegin", "phaseDrawBegin", "damageEnd", "equipAfter", "useCardAfter", "phaseDiscardEnd"],
			global: ["useCard", "dying"],
		},
		filter(event: any, player: any) {
			const name = event && event.name;
			if (name === "phaseBegin" || name === "phaseDrawBegin" || name === "damageEnd" || name === "equipAfter") {
				return player.hasSkill("ww2_chutao") || player.hasSkill("ww2_hetan");
			}
			if (name === "useCardAfter") {
				return player.hasSkill("ww2_hetan");
			}
			if (name === "phaseDiscardEnd") {
				if (!player.hasSkill("ww2_hanhen")) return false;
				const phase = event.getParent && event.getParent("phaseDiscard");
				const cards = (phase && phase.cards) || event.cards || [];
				return cards.some((c: any) => {
					const cardName = get.name(c, player);
					return cardName === "juedou" || cardName === "jiu" || get.subtype(c, player) === "equip1";
				});
			}
			if (name === "dying") {
				return player.hasSkill("ww2_mengjin") && (_status as any).currentPhase === player;
			}
			if (name === "useCard") {
				const card = event.card;
				if (!card || event.player !== player) return false;
				if (player.hasSkill("ww2_kongxi") && ["shunshou", "bingliang"].includes(card.name)) {
					return voiceTargets(event).some((t: any) => voiceOutOfRange(player, t));
				}
				if (player.hasSkill("ww2_hongliu") && (_status as any).currentPhase === player) {
					return ["sha", "juedou"].includes(card.name) && player.hasSkill("ww2_hongliu_buff");
				}
				if (player.hasSkill("ww2_shenxian") && (_status as any).currentPhase === player && ["sha", "shunshou", "bingliang"].includes(card.name)) {
					const candidates = game.players.filter((t: any) => t !== player && t.isAlive() && player.inRange(t));
					if (!candidates.length) return false;
					const maxDistance = Math.max(...candidates.map((t: any) => player.distanceTo(t, "raw")));
					if (maxDistance <= 1) return false;
					return voiceTargets(event).some((t: any) => t !== player && t.isAlive() && player.inRange(t) && player.distanceTo(t, "raw") > 1 && player.distanceTo(t, "raw") >= maxDistance);
				}
			}
			return false;
		},
		async content(event: any, trigger: any, player: any) {
			const name = trigger && trigger.name;
			if (name === "phaseBegin" || name === "phaseDrawBegin" || name === "damageEnd" || name === "equipAfter") {
				if (player.hasSkill("ww2_chutao") && voiceOnce(player, "ww2VoiceChutao", player.hp === 1 && hasArmorOrVehicle(player))) {
					voiceSkill(player, "ww2_chutao");
				}
				if (player.hasSkill("ww2_hetan") && voiceOnce(player, "ww2VoiceHetan", player.hp === 1 || player.countCards("h") === 0)) {
					voiceSkill(player, "ww2_hetan");
				}
				return;
			}
			if (name === "useCardAfter") {
				if (player.hasSkill("ww2_hetan") && voiceOnce(player, "ww2VoiceHetan", player.hp === 1 || player.countCards("h") === 0)) {
					voiceSkill(player, "ww2_hetan");
				}
				return;
			}
			if (name === "phaseDiscardEnd") {
				if (player.hasSkill("ww2_hanhen")) voiceSkill(player, "ww2_hanhen");
				return;
			}
			if (name === "dying") {
				if (player.hasSkill("ww2_mengjin") && (_status as any).currentPhase === player) voiceSkill(player, "ww2_mengjin");
				return;
			}
			if (name === "useCard") {
				const card = trigger.card;
				if (!card || trigger.player !== player) return;
				if (player.hasSkill("ww2_kongxi") && ["shunshou", "bingliang"].includes(card.name) && voiceTargets(trigger).some((t: any) => voiceOutOfRange(player, t))) {
					voiceSkill(player, "ww2_kongxi");
					return;
				}
				if (player.hasSkill("ww2_hongliu") && (_status as any).currentPhase === player && ["sha", "juedou"].includes(card.name) && player.hasSkill("ww2_hongliu_buff")) {
					voiceSkill(player, "ww2_hongliu");
					return;
				}
				if (player.hasSkill("ww2_shenxian") && (_status as any).currentPhase === player && ["sha", "shunshou", "bingliang"].includes(card.name)) {
					const candidates = game.players.filter((t: any) => t !== player && t.isAlive() && player.inRange(t));
					const maxDistance = candidates.length ? Math.max(...candidates.map((t: any) => player.distanceTo(t, "raw"))) : -1;
					if (maxDistance > 1 && voiceTargets(trigger).some((t: any) => t !== player && t.isAlive() && player.inRange(t) && player.distanceTo(t, "raw") > 1 && player.distanceTo(t, "raw") >= maxDistance)) voiceSkill(player, "ww2_shenxian");
				}
			}
		},
	},

};
