import { lib, game, get, ui, _status } from "noname";
import characters from "./data/characters.json";
import skills from "./data/skills.json";
import cards from "./data/cards.json";
import groups from "./data/groups.json";
import rename from "./data/rename.json";
import { skillImpl } from "./skills/index.js";
import { cardImpl } from "./cards/index.js";
import axisAlliesMode, { MODE_NAME } from "./mode/axisallies.js";
import identityMode, { IDENTITY_MODE } from "./mode/identity.js";
import { installTestPanel } from "./ui/testPanel.js";
import { installEventLogPanel } from "./ui/eventLogPanel.js";
import { installChatPanel } from "./ui/chatPanel.js";
import { installPlayerSkillButtons } from "./ui/playerSkills.js";
import { installCharacterCards } from "./ui/characterCards.js";
import { installCharSelectUi } from "./ui/charSelect.js";
import { installEquipSelectUi } from "./ui/equipSelect.js";
import { installHandCards } from "./ui/handCards.js";
import { installCardDetail } from "./ui/cardDetail.js";
import { installTableBackground } from "./ui/tableBackground.js";
import { installEquipmentCards } from "./ui/equipmentCards.js";
import { installAudioOverrides, installEquipSfx } from "./ui/audioOverrides.js";
import { installSkillAudio, wrapSkillImpl } from "./ui/skillAudio.js";
import { installMobileLayout } from "./ui/mobile.js";
import { installAndroidDownloadPrompt } from "./ui/androidDownload.js";
import { installSongtiFont } from "./ui/songtiFont.js";
import { installWw2Landing } from "./ui/landing.js";
import { unmountWaitingRoomBar } from "./ui/waitingRoomBar.js";
import { showRoleBanner } from "./ui/roleBanner.js";
import { installWw2Branding } from "./ui/branding.js";
import { installNativeMenuCleanup } from "./ui/nativeMenuCleanup.js";
import { installBgm } from "./ui/bgm.js";
import { installGameControls } from "./ui/gameControls.js";
import { installEventLog } from "./core/eventLog.js";
import { installTestApi } from "./test/index.js";
import { huogongColorIndex, huogongTargetScore, shandianTargetScore } from "./ai/card-policies.js";

export const type = "extension";

/**
 * 联机具名消息处理器（房主/客机通用）。
 * 统一使用具名消息避免 game.broadcast 闭包序列化问题，且严格保证幂等、不重建牌桌。
 */
function installOnlineClientHandlers(): void {
	const client = (lib as any).message?.client;
	if (!client || client.__ww2OnlineHandlers) return;
	client.__ww2OnlineHandlers = true;

	// 客机/房主关键事件钩子：开局清理等待条、失败透传给大厅 UI。
	const origGameStart = client.gameStart;
	if (typeof origGameStart === "function") {
		client.gameStart = function (...args: any[]) {
			unmountWaitingRoomBar();
			return origGameStart.apply(this, args);
		};
	}

	const origEnterFailed = client.enterroomfailed;
	client.enterroomfailed = function (reason?: string) {
		unmountWaitingRoomBar();
		const cb = (window as any).__ww2OnHallError;
		if (typeof cb === "function") {
			cb("enter", reason || "unknown");
			(_status as any).enteringroom = false;
			return;
		}
		if (typeof origEnterFailed === "function") return origEnterFailed.apply(this, arguments as any);
	};

	client.createroomfailed = function (reason?: string) {
		unmountWaitingRoomBar();
		const cb = (window as any).__ww2OnHallError;
		if (typeof cb === "function") cb("create", reason || "unknown");
	};

	const origOpened = client.opened;
	if (typeof origOpened === "function") {
		client.opened = function (...args: any[]) {
			const cb = (window as any).__ww2OnGuestOpened;
			if (typeof cb === "function") {
				try { cb(); } catch {}
			}
			return origOpened.apply(this, args);
		};
	}

	client.ww2_room_closed = function (reason?: string) {
		unmountWaitingRoomBar();
		const msg = reason || "房主已断开连接，本局结束";
		try {
			(window as any).__ww2RoomClosedReason = msg;
			sessionStorage.setItem("ww2_room_closed_reason", msg);
			alert(msg);
		} catch {}
		try {
			(_status as any).reloading = true;
			window.onbeforeunload = null;
			location.href = `${location.origin}${location.pathname}`;
		} catch {}
	};

	// 仅联机客机（game.online === true）按需补齐运行时内部规则技占位定义，
	// 防止客机查看角色技能时 lib.skill[id].nobracket 报错，同时绝不干扰单机/房主端的真实技能注册。
	const RUNTIME_SKILL_STUBS = [
		"ww2_rules",
		"ww2_identity_rules",
		"ww2_shandian_mark",
		"ww2_jiu",
		"ww2_jiu_buff",
		"ww2_jiu_guard",
		"ww2_shendong_clear",
		"ww2_shendong_buff",
		"ww2_shendong_mark",
		"ww2_shendong_enter",
		"ww2_shandong_self_clear",
		"ww2_hetan_immune",
		"ww2_hetan_damage",
		"ww2_yexin_draw",
		"ww2_denglu_damage",
		"ww2_damage_cancel_clear",
		"ww2_bairen_buff",
		"ww2_nixi_buff",
		"ww2_nixi_clear",
		"ww2_mujian_gift",
		"ww2_voice_cues",
		"ww2_yuanzheng_force",
		"ww2_tongyi_range",
		"ww2_hewei_mark",
		"ww2_hewei_start",
		"ww2_hewei_end",
		"ww2_hongzha_buff",
		"ww2_zhuque_skill",
		"ww2_tengjia_skill",
		"ww2_blitz_pending",
		"ww2_blitz_extra",
		"ww2_blitz_restrict",
		"ww2_trace",
	];
	const ensureOnlineGuestSkillStubs = () => {
		if (!(game as any).online) return;
		for (const sid of RUNTIME_SKILL_STUBS) {
			if (!(lib.skill as any)[sid]) {
				(lib.skill as any)[sid] = { charlotte: true, popup: false, silent: true, nobracket: true, __ww2Stub: true };
			}
		}
	};

	// 客机幂等建桌：收到房主 ww2_init_arena 后建立 players / playerOL / game.me（已建桌则跳过）。
	client.ww2_init_arena = function (payload: any) {
		ensureOnlineGuestSkillStubs();
		if (!payload || !Array.isArray(payload.players) || !payload.players.length) return;
		if (Array.isArray((game as any).players) && (game as any).players.length > 0) return;
		try {
			(lib as any).configOL = { ...((lib as any).configOL || {}), ...(payload.config || {}), number: payload.players.length };
			_status.mode = payload.mode || (lib as any).configOL.mode;
			(lib as any).playerOL = (lib as any).playerOL || {};
			(ui as any).create.players(payload.players.length);
			(ui as any).create.me();
			let list = payload.players.slice();
			const myId = (game as any).onlineID;
			const myIdx = list.findIndex((item: any) => item && item.id === myId);
			if (myIdx > 0) list = list.concat(list.splice(0, myIdx));
			for (let i = 0; i < (game as any).players.length; i++) {
				const p = (game as any).players[i];
				const info = list[i];
				if (!p || !info) continue;
				p.playerid = info.id;
				p.nickname = info.nickname || "";
				if (typeof p.setNickname === "function") p.setNickname();
				(lib as any).playerOL[p.playerid] = p;
				if (p.playerid === myId) (game as any).me = p;
			}
			(ui as any).update?.();
		} catch (e) {
			console.warn("[二战杀] 客机建桌失败", e);
		}
	};

	// 同盟国vs轴心国：幂等同步阵营/主帅/武将/控制权（绝不重建 arena）。
	client.ww2_setup_sync = function (payload: any) {
		const infos = Array.isArray(payload) ? payload : payload?.infos;
		if (!Array.isArray(infos)) return;
		for (const info of infos) {
			if (!info || !info.id || !info.char) continue;
			const p = (lib as any).playerOL?.[info.id];
			if (!p) continue;
			try {
				p.isZhu = !!info.zhu;
				p.identity = info.zhu ? "zhu" : "feng";
				p.storage = p.storage || {};
				p.storage.ww2Faction = info.faction;
				p.storage.ww2Controller = info.controller;
				p.storage.ww2Acted = false;
				if (p.classList) {
					p.classList.remove("ww2-axis", "ww2-allies");
					if (info.faction) p.classList.add("ww2-" + info.faction);
				}
				if (!p.name && typeof p.init === "function") p.init(info.char);
				if (info.zhu && !p.storage.__ww2ZhuHpApplied) {
					p.storage.__ww2ZhuHpApplied = true;
					p.maxHp += 1;
					p.hp += 1;
				}
				if (typeof p.setIdentity === "function") p.setIdentity(p.identity);
				if (typeof p.update === "function") p.update();
			} catch (e) {
				console.warn("[二战杀] 联机座位同步失败", info.id, e);
			}
		}
	};

	// 身份局：幂等同步武将与身份（只亮明主公与自己视角，不泄露他人暗身份）。
	client.ww2_identity_sync = function (payload: any) {
		ensureOnlineGuestSkillStubs();
		const infos = Array.isArray(payload) ? payload : payload?.infos;
		if (!Array.isArray(infos)) return;
		const myId = (game as any).onlineID || (game as any).me?.playerid;
		for (const info of infos) {
			if (!info || !info.id) continue;
			const p = (lib as any).playerOL?.[info.id];
			if (!p) continue;
			try {
				p.isZhu = !!info.isZhu;
				p.storage = p.storage || {};
				p.storage.ww2Controller = info.controller || p.storage.ww2Controller;
				if (info.char && !p.name && typeof p.init === "function") p.init(info.char);
				if (info.isZhu && !p.storage.__ww2ZhuHpApplied && !info.skipZhuHp) {
					p.storage.__ww2ZhuHpApplied = true;
					p.maxHp += 1;
					p.hp += 1;
				}
				const visible = info.shown || info.isZhu || info.id === myId;
				if (visible && info.identity) {
					p.identity = info.identity;
					p.identityShown = !!info.shown || !!info.isZhu;
					if (typeof p.setIdentity === "function") p.setIdentity(info.identity);
				} else if (!p.identityShown && typeof p.setIdentity === "function") {
					p.setIdentity("cai");
				}
				if (typeof p.update === "function") p.update();
			} catch (e) {
				console.warn("[二战杀] 身份局联机同步失败", info.id, e);
			}
		}
	};

	// 技能语音 / BGM 同步（M3 由对应模块注册本地播放回调）。
	client.ww2_voice = function (payload: any) {
		try {
			(window as any).__ww2PlaySyncedVoice?.(payload);
		} catch {}
	};
	client.ww2_bgm = function (payload: any) {
		try {
			(window as any).__ww2ApplySyncedBgm?.(payload);
		} catch {}
	};
	// 开局身份提示横幅（联机客机按本人视角显示）。
	client.ww2_role_banner = function (text: string) {
		if (typeof text === "string" && text) {
			try { showRoleBanner(text); } catch {}
		}
	};
}

/**
 * 确保模式已注册。
 * - 必须在 precontent 就注册：directstart 时会在扩展 content 之前调用 importMode，
 *   若此时 lib.mode 里没有该模式，会退化成“启动画面等待选模式”从而卡住。
 * - boot 会清理 lib.init 里的 setMode_*，所以 content 阶段要补回，供后续切换模式使用。
 */
function ensureMode(): void {
	if (!(lib.mode as any)[MODE_NAME]) {
		game.addMode(MODE_NAME, axisAlliesMode, { translate: "同盟国vs轴心国", config: {} });
	}
	if (!(lib.init as any)["setMode_" + MODE_NAME]) {
		(lib.init as any)["setMode_" + MODE_NAME] = async () => {
			await game.import("mode", () => {
				(axisAlliesMode as any).name = MODE_NAME;
				return axisAlliesMode;
			});
		};
	}
	if (!(lib.mode as any)[IDENTITY_MODE]) {
		game.addMode(IDENTITY_MODE, identityMode, { translate: "二战杀·身份局", config: {} });
	}
	if (!(lib.init as any)["setMode_" + IDENTITY_MODE]) {
		(lib.init as any)["setMode_" + IDENTITY_MODE] = async () => {
			await game.import("mode", () => {
				(identityMode as any).name = IDENTITY_MODE;
				return identityMode;
			});
		};
	}
}

/**
 * 二战杀扩展入口。
 * 自定义内容全部在此扩展内：武将、技能、手牌、势力，以及「同盟国vs轴心国」模式。
 */
export default function (): importExtensionConfig {
	return {
		name: "ww2kill",
		editable: false,
		connect: true,
		content: function () {
			if (typeof window !== "undefined") {
				(window as any).__ww2Content = true;
				// content 在 boot 设置 lib.init.start 之后、创建 game 事件之前执行；
				// 这里覆盖才真正能阻止 landing 页面按持久化 mode 自动开本地局。
				try {
					const params = new URLSearchParams(location.search);
					const direct = localStorage.getItem(lib.configprefix + "directstart");
					const allowDirect = localStorage.getItem(lib.configprefix + "ww2kill_allow_directstart") === "1";
					const landingLaunch = localStorage.getItem(lib.configprefix + "ww2kill_landing") === "1";
					const testMode = !!(lib.config as any).ww2kill_testmode || !!(lib.config as any).ww2kill_test?.executor;
					const launch = params.has("ww2test") || testMode || direct === "true" || direct === "1" || allowDirect || landingLaunch;
					(window as any).__ww2LaunchInfo = { launch, direct, allowDirect, landingLaunch, url: location.href, test: params.has("ww2test") };
					if (launch) (window as any).__ww2LaunchingUntil = Date.now() + 8000;
					if (!launch) (lib.init as any).start = async () => {};
				} catch (e) {}
				// 调试/联机诊断用只读入口（不改变游戏逻辑）。
				(window as any).__ww2 = { lib, game };
			}
			// 版本标记：用于确认浏览器加载的是最新构建（可在控制台查看）
			console.log("[二战杀] build 2026-11-22-v3");
			// 事件日志
			try {
				installEventLog();
			} catch (e) {
				console.error("事件日志初始化失败", e);
			}
			// 二战杀统一入口（隐藏无名杀自带模式）
			try {
				installWw2Branding();
			} catch (e) {
				console.warn("品牌清理初始化失败", e);
			}
			try {
				installBgm();
			} catch (e) {
				console.warn("BGM 初始化失败", e);
			}
			try {
				installGameControls();
			} catch (e) {
				console.warn("对局控制条初始化失败", e);
			}
			try {
				installTableBackground();
			} catch (e) {
				console.warn("牌桌背景初始化失败", e);
			}
			try {
				installNativeMenuCleanup();
			} catch (e) {
				console.warn("原生菜单清理失败", e);
			}
			try {
				installSongtiFont();
			} catch (e) {
				console.warn("宋体兜底字体挂载失败", e);
			}
			try {
				installWw2Landing();
			} catch (e) {
				console.error("二战杀入口初始化失败", e);
			}
			// 测试模式面板
			try {
				installTestPanel();
			} catch (e) {
				console.error("测试面板初始化失败", e);
			}
			// 基础移动端横屏适配
			try {
				installMobileLayout();
			} catch (e) {
				console.error("移动端适配初始化失败", e);
			}
			// 安卓浏览器访问时推荐下载安卓 APK 客户端
			try {
				installAndroidDownloadPrompt();
			} catch (e) {
				console.error("安卓下载引导初始化失败", e);
			}
			// 滚动事件日志 + 武将技能按钮
			try {
				installEventLogPanel();
				installChatPanel();
			} catch (e) {
				console.error("事件日志面板初始化失败", e);
			}
			try {
				installPlayerSkillButtons();
			} catch (e) {
				console.error("武将技能按钮初始化失败", e);
			}
			try {
				installCharacterCards();
				installCharSelectUi();
				installEquipSelectUi();
			} catch (e) {
				console.error("角色人物卡初始化失败", e);
			}
			try {
				installCardDetail();
			} catch (e) {
				console.error("卡牌详情图初始化失败", e);
			}
			try {
				installHandCards();
			} catch (e) {
				console.error("基本牌/锦囊牌牌面初始化失败", e);
			}
			try {
				installEquipmentCards();
			} catch (e) {
				console.error("装备牌牌面初始化失败", e);
			}
			try {
				installAudioOverrides();
				installEquipSfx();
			} catch (e) {
				console.error("音效替换初始化失败", e);
			}
			try {
				installSkillAudio();
			} catch (e) {
				console.warn("技能语音初始化失败", e);
			}
			// 用例执行器入口（window.__ww2Test）
			try {
				installTestApi();
			} catch (e) {
				console.error("测试执行器初始化失败", e);
			}
			ensureMode();
			try {
				installOnlineClientHandlers();
			} catch (e) {
				console.warn("[二战杀] 联机客户端处理器初始化失败", e);
			}
			// 移动端仅适配横屏：竖屏时给出提示（不阻塞桌面端）
			if (typeof document !== "undefined" && !(document as any).__ww2LandscapeHint) {
				(document as any).__ww2LandscapeHint = true;
				const style = document.createElement("style");
				style.textContent = `@media (orientation: portrait) and (max-width: 900px) {
					body::after {
						content: "二战杀 · 请将设备横屏游玩";
						position: fixed; inset: 0; z-index: 200000;
						display: flex; align-items: center; justify-content: center;
						background: rgba(0,0,0,0.88); color: #fff; font-size: 20px; letter-spacing: 2px;
					}
				}`;
				document.head.appendChild(style);
				const lockLandscape = () => {
					try {
						const orientation = (screen as any).orientation;
						const result = orientation?.lock?.("landscape");
						if (result?.catch) result.catch(() => {});
					} catch {}
				};
				window.addEventListener("pointerdown", lockLandscape, { once: true });
			}
			// 阵营边框 / 已行动置灰 / 已行动标签
			if (typeof document !== "undefined" && !(document as any).__ww2FactionCss) {
				(document as any).__ww2FactionCss = true;
				const style = document.createElement("style");
				style.textContent = `
					#arena .player.ww2-axis .avatar { box-shadow: inset 0 0 0 3px #c0392b; }
					#arena .player.ww2-allies .avatar { box-shadow: inset 0 0 0 3px #2e86c1; }
					#arena .player.ww2-acted .avatar { filter: grayscale(1); opacity: .6; }
					#arena .player .ww2-seat-num {
						position: absolute; top: 2px; right: 2px; z-index: 30;
						background: #000; color: #ffd54f; font-size: 16px; font-weight: bold;
						width: 22px; height: 22px; line-height: 22px; text-align: center;
						border-radius: 50%; pointer-events: none;
					}
					#arena .player .ww2-acted-badge {
						position: absolute; top: 2px; left: 2px; z-index: 20;
						background: rgba(0,0,0,.78); color: #fff; font-size: 12px;
						line-height: 16px; padding: 0 5px; border-radius: 3px; pointer-events: none;
					}
				`;
				document.head.appendChild(style);
			}
			// 「闪电战」：立即判定；♠ 于弃牌阶段后获得受限额外回合，♥ 交给目标
			const shandianCard = (lib as any).card && (lib as any).card.shandian;
			if (shandianCard && !shandianCard.__ww2BlitzPatched) {
				// 运行时技能：在弃牌阶段结束后插入额外回合
				(lib.skill as any).ww2_blitz_pending = {
					charlotte: true,
					trigger: { player: "phaseDiscardEnd" },
					forced: true,
					silent: true,
					popup: false,
					filter(event: any, player: any) {
						return !!player.storage.ww2BlitzPending;
					},
					async content(event: any, trigger: any, player: any) {
						const target = player.storage.ww2BlitzTarget;
						delete player.storage.ww2BlitzPending;
						player.removeSkill("ww2_blitz_pending");
						if (!target || !target.isAlive()) return;
						player.storage.ww2BlitzActive = target;
						player.storage.ww2BlitzAwaitExtra = true;
						player.addSkill("ww2_blitz_extra");
						player.insertPhase("ww2_blitz_extra");
						game.log(player, "的【闪电战】将在弃牌阶段后获得额外回合");
					},
				};
				(lib.skill as any).ww2_blitz_extra = {
					charlotte: true,
					trigger: { player: "phaseBegin" },
					forced: true,
					silent: true,
					popup: false,
					filter(event: any, player: any) {
						// phaseBegin 事件本身没有 event.skill；用 pending 标记判断下一次阶段。
						return !!player.storage.ww2BlitzAwaitExtra && !!player.storage.ww2BlitzActive;
					},
					async content(event: any, trigger: any, player: any) {
						const target = player.storage.ww2BlitzActive;
						delete player.storage.ww2BlitzActive;
						delete player.storage.ww2BlitzAwaitExtra;
						player.removeSkill("ww2_blitz_extra");
						if (!target) return;
						player.storage.ww2BlitzRestrictTarget = target;
						player.storage.ww2ExtraTurn = true;
						player.addTempSkill("ww2_blitz_restrict", "phaseAfter");
						game.log(player, "进入【闪电战】额外回合，只能影响", target);
					},
				};
				(lib.skill as any).ww2_blitz_restrict = {
					charlotte: true,
					mod: {
						cardEnabled(card: any, player: any) {
							const chosen = player.storage.ww2BlitzRestrictTarget;
							if (!chosen) return;
							const name = get.name(card, player);
							// 额外回合内只允许焦土攻势/谍报行动两种锦囊
							if (get.type(card, null, player) === "trick" && name !== "guohe" && name !== "wuxie") return false;
						},
						targetEnabled(card: any, player: any, target: any) {
							const chosen = player.storage.ww2BlitzRestrictTarget;
							if (!chosen) return;
							const name = get.name(card, player);
							// 只有杀/焦土攻势受目标限制；桃、酒、装备、闪等保持原规则
							if ((name === "sha" || name === "guohe") && target !== chosen) return false;
						},
						globalFrom(from: any, to: any, distance: number) {
							const chosen = from.storage && from.storage.ww2BlitzRestrictTarget;
							if (chosen && to === chosen) return 1;
							return distance;
						},
					},
					onremove(player: any) {
						delete player.storage.ww2BlitzRestrictTarget;
						delete player.storage.ww2ExtraTurn;
					},
				};
				shandianCard.type = "trick";
				// 不是延时锦囊；必须保留可主动使用的标记，否则出牌阶段无法点选。
				shandianCard.enable = true;
				// 原【闪电】的 modTarget 只允许判定区目标，会误拦截新目标。
				delete shandianCard.modTarget;
				delete shandianCard.judge;
				delete shandianCard.judge2;
				delete shandianCard.effect;
				shandianCard.filterTarget = function (card: any, player: any, target: any) {
					return target !== player;
				};
				shandianCard.selectTarget = 1;
				shandianCard.toself = false;
				shandianCard.content = async function (event: any, trigger: any, player: any) {
					const target = event.target || (event.targets && event.targets[0]);
					if (!target) return;
					const result = await player.judge({}).forResult();
					const suit = get.suit(result && result.card);
					const color = get.color(result && result.card);
					if (color === "black") {
						player.storage.ww2BlitzTarget = target;
						player.storage.ww2BlitzPending = true;
						player.addSkill("ww2_blitz_pending");
						game.log(player, "的【闪电战】判定为黑色（", result && result.card, "），将在弃牌阶段后获得额外回合");
					} else if (suit === "heart") {
						const cards = event.cards && event.cards.length ? event.cards : event.card ? [event.card] : [];
						await target.gain(cards, "gain2");
						game.log(player, "的【闪电战】判定为♥，将此牌交给", target);
					} else {
						game.log(player, "的【闪电战】判定为", result && result.card, "，未命中");
					}
				};
				// 批次 D：闪电战 AI —— 只对敌人；有受限牌/可击杀/额外回合价值高才用。
				shandianCard.ai = {
					order: 2,
					result: {
						target_use(player: any, target: any) {
							return shandianTargetScore(player, target);
						},
					},
				};
				shandianCard.__ww2BlitzPatched = true;
			}

			// 「破译」：火攻展示的牌改为明置（所有玩家可见，弃置/被拿走后依然可见）
			const huogongCard = (lib as any).card && (lib as any).card.huogong;
			if (huogongCard && !huogongCard.__ww2PoyiPatched) {
				// 与【铁索连环】相同的重铸入口：出牌阶段可弃置并摸一张。
				huogongCard.recastable = true;
				(lib.translate as any)._recasting = "重铸「破译」";
				// 「破译」：猜对方手牌颜色（红/黑），猜对继续，猜错停止；展示过的牌明置
				huogongCard.content = async function (event: any, trigger: any, player: any) {
					const target = event.target;
					const colors = ["red", "black"];
					const colorLabels = ["红色", "黑色"];
					let guard = 0;
					let shownIndex = 0;
					while (guard++ < 5 && target && shownIndex < target.countCards("h")) {
						const guessRes = await player
							.chooseControl(colorLabels)
							.set("prompt", "【破译】猜测对方一张手牌的颜色")
							// 批次 D：只按公开已知牌/自己手牌猜，不读取目标隐藏手牌。
							.set("ai", () => huogongColorIndex(player, target))
							.forResult();
						const guess = colors[guessRes.index ?? 0];
						const cards = target.getCards("h");
						// 按手牌顺序依次展示（便于用例复现）
						const card = cards[shownIndex++];
						if (!card) break;
						await target.showCards(card, "因【破译】展示的牌");
						try {
							card.addGaintag("visible_ww2_poyi");
						} catch (e) {}
						const actual = get.color(card);
						const hit = actual === guess;
						game.log(
							player,
							"猜",
							guess === "red" ? "红色" : "黑色",
							"，实际为",
							actual === "red" ? "红色" : "黑色",
							"，",
							hit ? "猜对" : "猜错"
						);
						if (!hit) break;
					}
				};
				// 批次 D：破译 AI —— 只对敌人；无手牌/无后续收益时不用；优先敌方核心/手牌多。
				// 保留原有 basic/wuxie/tag，仅覆盖 order 与 result（标准 AI 的牌价值判断不受影响）。
				const huogongAi = (huogongCard.ai = huogongCard.ai || {});
				huogongAi.order = 3;
				huogongAi.result = {
					target_use(player: any, target: any) {
						return huogongTargetScore(player, target);
					},
				};
				huogongCard.__ww2PoyiPatched = true;
			}
			// 卡牌改名：内部沿用三国杀名称（复用其效果与 AI），仅覆盖显示名与说明。
			for (const [internal, data] of Object.entries(rename as Record<string, { name: string; info: string }>)) {
				lib.translate[internal] = data.name;
				lib.translate[internal + "_info"] = data.info;
			}
		},
		precontent: function () {
			if (typeof window !== "undefined") (window as any).__ww2Pre = true;
			// 房主权威：浏览器默认没有 lib.node，但大厅模式下 game.createServer() 只依赖
			// lib.node.clients 等容器（不会走 require("ws")），补一个最小 shim 即可让网页端当房主。
			try {
				if ((_status as any).connectMode && !(lib as any).node) (lib as any).node = {};
			} catch (e) {}
			// 只在显式启动（directstart / 服务端权威 URL / 测试 URL）时运行模式 start；
			// 否则 boot 会按持久化的 mode（如 axisallies）直接开一局本地牌局，盖住 landing。
			try {
				const params = new URLSearchParams(location.search);
				const direct = localStorage.getItem(lib.configprefix + "directstart");
				const allowDirect = localStorage.getItem(lib.configprefix + "ww2kill_allow_directstart") === "1";
				const landingLaunch = localStorage.getItem(lib.configprefix + "ww2kill_landing") === "1";
				const launch = params.has("ww2test") || direct === "true" || direct === "1" || allowDirect || landingLaunch;
				(window as any).__ww2LaunchInfo = { launch, direct, allowDirect, landingLaunch, url: location.href, test: params.has("ww2test") };
				if (launch) (window as any).__ww2LaunchingUntil = Date.now() + 8000;
				if (!launch) (lib.init as any).start = async () => {};
			} catch (e) {}
			// 旧版本/测试留下的 directstart 可能在登录前把游戏拉起来，导致空白卡死。
			// 只有「登录后启动」或显式测试 URL 才允许保留。
			try {
				const allow = localStorage.getItem(lib.configprefix + "ww2kill_allow_directstart");
				const test = new URLSearchParams(location.search).has("ww2test");
				if (!test && allow !== "1") localStorage.removeItem(lib.configprefix + "directstart");
				if (test) localStorage.removeItem(lib.configprefix + "ww2kill_allow_directstart");
			} catch (e) {}
			// 扩展在「扩展列表」里的显示名
			lib.translate["ww2kill"] = "二战杀";
			lib.translate["ww2kill_info"] = "同盟国vs轴心国：自定义二战题材三国杀扩展";
			lib.translate["ww2kill_author"] = "ww2-kill-game";
			// 注册自定义势力（国家）。必须在武将数据合并前完成。
			for (const g of groups as Array<{ id: string; short: string; name: string; nature: string; color?: string }>) {
				// 必须传 config：addColor 钩子会读取 config.color，传 undefined 会崩溃
				game.addGroup(g.id, g.short, g.name, g.color ? { color: g.color } : {});
				if (lib.groupnature) {
					(lib.groupnature as Record<string, string>)[g.id] = g.nature;
				}
			}
			// 与 directstart 的 importMode 抢跑：必须在此注册模式
			ensureMode();
		},
		config: {
			eventlog: {
				name: "事件日志（输出 [EVT] 到控制台/录制器）",
				intro: "开启后把引擎动作同步输出为 [EVT] 文本；测试模式下还会写入 window.__ww2Events。改后需刷新。",
				init: false,
			},
			testmode: {
				name: "测试模式（按 ww2kill_test 配置指定武将/初始手牌）",
				intro: "开启后，开局不选将，按 lib.config.ww2kill_test.seats 指定每个座位的武将与初始手牌。",
				init: false,
			},
			teamSize: {
				name: "阵营模式人数",
				intro: "同盟国vs轴心国：3 为 3v3（6 人），4 为 4v4（8 人）。",
				init: 3,
				item: {
					3: "3v3（6 人）",
					4: "4v4（8 人）",
				},
			},
			identityPlayers: {
				name: "身份局人数",
				intro: "身份局：5 人为 1 主 1 忠 2 反 1 内；8 人为 1 主 2 忠 4 反 1 内。",
				init: 5,
				item: {
					5: "5 人",
					6: "6 人",
					7: "7 人",
					8: "8 人",
				},
			},
			hotseat: {
				name: "热座模式（所有座位由玩家操作）",
				intro: "开启后，对局中每个座位都由玩家手动操作（同一设备轮流），用于测试。",
				init: false,
			},
		},
		help: {},
		package: {
			character: {
				character: (characters as any).character,
				translate: (characters as any).translate,
				characterIntro: (characters as any).characterIntro ?? {},
			},
			card: {
				card: { ...(cards as any).card, ...cardImpl },
				translate: (cards as any).translate,
				list: (cards as any).list ?? [],
			},
			skill: {
				skill: { ...(skills as any).skill, ...wrapSkillImpl(skillImpl as Record<string, any>) },
				translate: (skills as any).translate,
			},
			intro: "二战杀（WW2 Kill）：以第二次世界大战为背景的三国杀规则游戏。",
			author: "ww2-kill-game",
			diskURL: "",
			forumURL: "",
			version: "0.1.0",
		},
		files: { character: [], card: [], skill: [], audio: [] },
	};
}
