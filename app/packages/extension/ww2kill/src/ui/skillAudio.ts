/**
 * 武将技能语音：串行播放 + 暂停事件流 + 屏幕下方字幕。
 *
 * - 语音队列非空时 game.pause()，播完 resume()（GameEvent.waitNext 会等 pause 解除）；
 * - 多条语音排队依次播放，避免多人同时触发时叠音；
 * - 播放时在屏幕下方显示字幕：武将名：【技能名】台词。
 */
import { lib, game, _status, get } from "noname";
import skillVoices from "../data/skillVoices.json";
import { CARD_SFX } from "./audioOverrides.js";

const MAX_WAIT_MS = 8000;
const SILENT_VOICE_MS = 500;
const VOICES = skillVoices as Record<string, string[]>;
// 这些被动技的原始 audio 已移除，由 voiceSkill 带 skillInfo 播放；
// 引擎自动触发的无音频调用必须直接忽略，不能退化到占位音。
const PASSIVE_CUE_SKILLS = new Set([
	"ww2_kongxi",
	"ww2_chutao",
	"ww2_hetan",
	"ww2_hongliu",
	"ww2_mengjin",
	"ww2_dixi",
	"ww2_shenxian",
	"ww2_hanhen",
	"ww2_suijing",
]);

/** 装备 subtype → 默认音效 */
const EQUIP_DEFAULT: Record<string, string> = {
	equip1: "equip_weapon.mp3",
	equip2: "equip_armor.mp3",
	equip3: "equip_vehicle.mp3",
	equip4: "equip_vehicle.mp3",
	equip6: "equip_vehicle.mp3",
};

type VoiceRecord = { seq: number; done: Promise<void> };
type PlayResult = { audio?: HTMLAudioElement; text?: string };

let audioSeq = 0;
let pending = 0;
let pausedByVoice = false;
let chain: Promise<void> = Promise.resolve();
const recent: VoiceRecord[] = [];

/* ---------------- 字幕 ---------------- */

let subtitleEl: HTMLDivElement | null = null;
let subtitleTimer: ReturnType<typeof setTimeout> | null = null;

function ensureSubtitleEl(): HTMLDivElement | null {
	if (typeof document === "undefined") return null;
	if (subtitleEl && subtitleEl.isConnected) return subtitleEl;
	const el = document.createElement("div");
	el.id = "ww2-skill-subtitle";
	el.style.cssText = [
		"position:fixed",
		"left:50%",
		"bottom:15.5vh",
		"transform:translateX(-50%)",
		"max-width:76vw",
		"padding:10px 20px",
		"border-radius:10px",
		"background:rgba(8,10,14,0.62)",
		"color:#fff",
		"font-family:\"Songti SC\", \"STSong\", \"SimSun\", \"WW2Songti\", serif",
		"font-size:clamp(16px,2.1vh,26px)",
		"line-height:1.5",
		"text-align:center",
		"letter-spacing:0.02em",
		"text-shadow:0 2px 8px rgba(0,0,0,0.85)",
		"box-shadow:0 6px 24px rgba(0,0,0,0.35)",
		"border:1px solid rgba(255,255,255,0.12)",
		"pointer-events:none",
		"z-index:60",
		"opacity:0",
		"transition:opacity 0.18s ease",
		"white-space:pre-wrap",
	].join(";");
	document.body.appendChild(el);
	subtitleEl = el;
	return el;
}

function showSubtitle(text: string): void {
	const el = ensureSubtitleEl();
	if (!el) return;
	if (subtitleTimer) {
		clearTimeout(subtitleTimer);
		subtitleTimer = null;
	}
	el.textContent = text;
	el.style.opacity = "1";
}

function hideSubtitle(): void {
	if (!subtitleEl) return;
	if (subtitleTimer) clearTimeout(subtitleTimer);
	subtitleTimer = setTimeout(() => {
		if (subtitleEl) subtitleEl.style.opacity = "0";
		subtitleTimer = null;
	}, 350);
}

/* ---------------- 播放等待 ---------------- */

function shouldPlayVoiceAudio(): boolean {
	if ((window as any).__ww2Muted) return false;
	if ((lib.config as any).ww2kill_menu_muted) return false;
	if (!(lib.config as any).background_speak) return false;
	if (Number((lib.config as any).volumn_audio ?? 4) <= 0) return false;
	return true;
}

function waitForAudio(audio: HTMLAudioElement | undefined): Promise<void> {
	if (!audio || typeof audio.addEventListener !== "function") {
		return new Promise<void>(resolve => setTimeout(resolve, SILENT_VOICE_MS));
	}
	if (audio.ended) return Promise.resolve();
	return new Promise<void>(resolve => {
		let settled = false;
		let timer: ReturnType<typeof setTimeout>;
		const finish = () => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			clearTimeout(graceTimer);
			audio.removeEventListener("ended", finish);
			audio.removeEventListener("error", finish);
			audio.removeEventListener("playing", onPlaying);
			resolve();
		};
		const onPlaying = () => {
			clearTimeout(graceTimer);
		};
		// play() 是异步的：刚创建时 paused 仍为 true，不能据此立即放行。
		// 移动端按需拉取语音与解码耗时较长，给足 2.5s 宽限期，避免尚未开播就被提前跳过。
		const graceTimer = setTimeout(() => {
			if (!settled && audio.paused && audio.currentTime === 0) finish();
		}, 2500);
		timer = setTimeout(finish, MAX_WAIT_MS);
		audio.addEventListener("playing", onPlaying, { once: true });
		audio.addEventListener("ended", finish, { once: true });
		audio.addEventListener("error", finish, { once: true });
	});
}

/* ---------------- 队列 ---------------- */

function enqueueVoice(start: () => PlayResult): VoiceRecord {
	const seq = ++audioSeq;
	pending += 1;
	// 队列里还有语音时，整体暂停事件流（waitNext 会等 pause 解除）
	if (pending === 1 && !_status.paused) {
		(game as any).pause();
		pausedByVoice = true;
	}
	const run = chain
		.then(async () => {
			const result = start();
			if (result.text) showSubtitle(result.text);
			await waitForAudio(result.audio);
			if (result.text) hideSubtitle();
		})
		.catch(e => {
			console.warn("[二战杀] 技能语音播放失败", e);
		})
		.finally(() => {
			pending -= 1;
			if (pending === 0 && pausedByVoice) {
				pausedByVoice = false;
				(game as any).resume();
			}
		});
	chain = run;
	const rec = { seq, done: run };
	recent.push(rec);
	if (recent.length > 30) recent.shift();
	return rec;
}

/** 在技能定义阶段包装 content：结算后等待本次技能触发的语音 */
export function wrapSkillImpl<T extends Record<string, any>>(impl: T): T {
	const out: Record<string, any> = {};
	for (const [id, info] of Object.entries(impl)) {
		if (info && typeof info.content === "function") {
			const original = info.content;
			out[id] = {
				...info,
				content: async function (this: any, ...args: any[]) {
					const startSeq = audioSeq;
					const result = await original.apply(this, args);
					const hit = [...recent].reverse().find(r => r.seq > startSeq);
					if (hit) await hit.done;
					return result;
				},
			};
		} else {
			out[id] = info;
		}
	}
	return out as T;
}

/** 装备技能（equipSkill）→ 该装备自己装上时的音效 */
function equipSfxForSkill(skill: string, player: any): string | undefined {
	const p = typeof player === "string" ? null : player;
	const equips: any[] = p?.getCards?.("e") ?? [];
	for (const card of equips) {
		const info: any = (lib as any).card?.[card?.name] || (get as any).info?.(card, false);
		const skills = info?.skills;
		if (Array.isArray(skills) && skills.includes(skill)) {
			return CARD_SFX[card.name] || EQUIP_DEFAULT[info.subtype];
		}
	}
	return undefined;
}

function nameOf(player: any): string {
	const raw = typeof player === "string" ? player : player?.name;
	if (!raw) return "";
	return (lib.translate as any)[raw] || raw;
}

function skillNameOf(skill: string, player: any): string {
	const t = (lib.translate as any)[skill];
	if (t) return t;
	return (get as any).skillTranslation?.(skill, player) || skill;
}

/* ---------------- 安装 ---------------- */

export function installSkillAudio(): void {
	if (typeof window === "undefined") return;
	const g = game as any;
	if (g.__ww2SkillAudioInstalled) return;
	g.__ww2SkillAudioInstalled = true;

	const original = g.trySkillAudio;
	if (typeof original !== "function") return;
	const lastVoice: Map<string, number> = new Map();

	// 客机接收房主广播的技能语音与字幕（只播音+显示字幕，不操作主机的 pause/resume）。
	(window as any).__ww2PlaySyncedVoice = (payload: any) => {
		if (!payload || !payload.file) return;
		try {
			const audio = shouldPlayVoiceAudio() ? g.playAudio(payload.file) : undefined;
			if (payload.text) {
				showSubtitle(payload.text);
				void waitForAudio(audio).then(() => hideSubtitle());
			}
		} catch {}
	};

	// 真正逻辑挂在 game.__ww2TrySkillAudioImpl 上，外层 game.trySkillAudio 不引用任何闭包变量，
	// 防止无名杀核心 game.broadcastAll(game.trySkillAudio, ...) 序列化发往客机 eval 时报 ReferenceError。
	g.__ww2TrySkillAudioImpl = function (this: any, skill: string, player: any, ...rest: any[]) {
		const passedInfo = Array.isArray(rest) ? rest[2] : null;
		const suppliedAudio = passedInfo?.audio || (lib.skill as any)?.[skill]?.audio;
		if (!suppliedAudio && PASSIVE_CUE_SKILLS.has(skill)) return;
		// 同一技能的“技能使用音”和“卡牌结算音”可能在极短时间内各请求一次；
		// 只放行第一次，避免被动技能台词重复。
		if (typeof skill === "string" && skill.startsWith("ww2_")) {
			const key = `${skill}:${player?.playerid ?? player?.name ?? player?.dataset?.position ?? ""}`;
			const now = Date.now();
			const previous = lastVoice.get(key) || 0;
			if (previous && now - previous < 3000) return;
			lastVoice.set(key, now);
			if (lastVoice.size > 200) lastVoice.clear();
		}
		try {
			const info: any = skill && (lib.skill as any)[skill];
			// 装备技能：不播无名杀自带的核心音效（多为统一的引擎声/人声），改播该装备自己的装备音效
			if (info && info.equipSkill) {
				if (!shouldPlayVoiceAudio()) return;
				const file = equipSfxForSkill(skill, player);
				if (file) {
					g.playAudio(`ext:ww2kill/audio/${file}`);
					return;
				}
				return;
			}
			const audio = passedInfo?.audio || info?.audio;
			if (audio) {
				const skillInfo = { ...(info || {}), ...(passedInfo || {}), audio };
				const audioList: string[] = g.parseSkillAudio(skill, player, skillInfo) || [];
				if (audioList.length) {
					// 自己挑一条，才能知道对应文本（无名杀原来的 tryAudio 是内部随机）
					const pick = Math.floor(Math.random() * audioList.length);
					const file = audioList[pick];
					const m = /(\d+)\.mp3$/.exec(file);
					const idx = m ? Number(m[1]) - 1 : pick;
					const line = VOICES[skill]?.[idx];
					const text = line ? `${nameOf(player)}：【${skillNameOf(skill, player)}】${line}` : undefined;
					enqueueVoice(() => ({ audio: shouldPlayVoiceAudio() ? g.playAudio(file) : undefined, text }));
					// 房主广播技能语音与字幕给客机，使各端听到同一句台词。
					if (g.onlineroom && !g.online && Array.isArray((lib as any).node?.clients)) {
						for (const client of (lib as any).node.clients) {
							try { client.send("ww2_voice", { file, text }); } catch {}
						}
					}
					return;
				}
			}
			// 没有配置语音的 ww2_* 技能（内部规则技、动态技如 ww2_jiu_guard）保持静音，
			// 不再退化到占位音，避免“先响一声占位音再播卡牌台词”。
		} catch (e) {
			console.warn("[二战杀] 技能语音解析失败", e);
		}
		return original.call(this, skill, player, ...rest);
	};

	g.trySkillAudio = function (...args: any[]) {
		if (typeof (game as any).__ww2TrySkillAudioImpl === "function") {
			return (game as any).__ww2TrySkillAudioImpl.apply(this, args);
		}
	};
}
