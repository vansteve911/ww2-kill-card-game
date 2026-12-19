/**
 * 替换装备/掉血音效，并提供基于 Web Audio API 的移动端可靠播音层。
 *
 * 无名杀原生 game.playAudio 每次动态新建 <audio> 并在异步 oncanplay 里 play()，
 * 在 iOS Safari / 微信 / 部分移动端浏览器下非同步手势（如 AI 出牌、网络返回后）极易被拦截或丢失；
 * 并且默认 repeat_audio=false 会吞掉 1 秒内连续打出的同类卡牌语音（如会战/游击战/炮火覆盖）。
 * 这里在首次用户交互时解锁共享 AudioContext，使用 AudioBuffer 缓存 + GainNode 播放，
 * 并在不支持或未解锁时无缝回退到原生 <audio>。
 */
import { game, lib, _status } from "noname";

const EQUIP_AUDIO: Record<string, string> = {
	"effect/equip1": "equip_weapon.mp3",
	"effect/equip2": "equip_armor.mp3",
	"effect/equip3": "equip_vehicle.mp3",
	"effect/equip4": "equip_vehicle.mp3",
	"effect/equip6": "equip_vehicle.mp3",
};

/** 具体装备牌 → 装备时音效 */
export const CARD_SFX: Record<string, string> = {
	zhuge: "sfx_truck_engine.mp3", // 火箭炮（重型卡车引擎，素材来自 Wikimedia Commons）
	cixiong: "sfx_motorcycle.mp3",  // 摩托化步兵
	qinggang: "sfx_aircraft.mp3",   // 空降兵
	zhangba: "equip_armor.mp3",     // 高平两用炮（同防具）
	guanshi: "equip_armor.mp3",     // 徐进弹幕（同防具）
	qinglong: "sfx_tracks.mp3",     // 装甲兵团
	fangtian: "sfx_waves.mp3",      // 战列巡洋舰
	qilin: "sfx_waves.mp3",         // 航母作战群
	hanbing: "sfx_submarine.mp3",   // 潜艇袭击（二战美军潜艇下潜警报，PD）
	guding: "sfx_fire.mp3",         // 火焰喷射器
	zhuque: "sfx_aircraft.mp3",     // 远程轰炸机
};

let equipGuardAt = 0;

/* ---------------- Web Audio 引擎（解锁 + 解码缓存 + 兼容句柄） ---------------- */

const MAX_BUFFER_CACHE = 160;
const bufferCache = new Map<string, Promise<AudioBuffer | null>>();
let sharedCtx: AudioContext | null = null;
let unlockInstalled = false;

function getAudioContext(): AudioContext | null {
	if (typeof window === "undefined") return null;
	if (sharedCtx) return sharedCtx;
	const Ctor = (window as any).AudioContext || (window as any).webkitAudioContext;
	if (!Ctor) return null;
	try {
		sharedCtx = new Ctor();
		return sharedCtx;
	} catch {
		return null;
	}
}

function unlockAudioContext(): void {
	const ctx = getAudioContext();
	if (!ctx) return;
	if (ctx.state === "running") return;
	try {
		const p = ctx.resume();
		if (p && typeof p.catch === "function") p.catch(() => {});
		// iOS Safari 需要一次极短静音 buffer 触发硬件音频通路彻底解锁。
		const buf = ctx.createBuffer(1, 1, 22050);
		const src = ctx.createBufferSource();
		src.buffer = buf;
		src.connect(ctx.destination);
		src.start(0);
	} catch {}
}

function installAudioUnlockListeners(): void {
	if (typeof window === "undefined" || unlockInstalled) return;
	unlockInstalled = true;
	const onGesture = () => unlockAudioContext();
	for (const evt of ["pointerdown", "touchstart", "click", "keydown"] as const) {
		window.addEventListener(evt, onGesture, { capture: true, passive: true });
	}
	document.addEventListener("visibilitychange", () => {
		if (!document.hidden && sharedCtx && sharedCtx.state !== "running") {
			sharedCtx.resume().catch(() => {});
		}
	});
}

function resolveAudioUrl(path: string): string | null {
	if (!path || path.startsWith("db:") || path.startsWith("blob:") || path.startsWith("data:")) {
		return null;
	}
	let parsedPath = "";
	if (path.startsWith("ext:")) {
		parsedPath = path.replace(/^ext:/, "extension/");
	} else {
		parsedPath = `audio/${path}`;
	}
	const base = typeof (lib as any).assetURL === "string" ? (lib as any).assetURL : "";
	if (/\.[a-z0-9]{2,5}$/i.test(parsedPath)) {
		return encodeURI(`${base}${parsedPath}`);
	}
	if (/^https?:\/\//i.test(path)) {
		return path;
	}
	return encodeURI(`${base}${parsedPath}.mp3`);
}

function loadAudioBuffer(ctx: AudioContext, url: string): Promise<AudioBuffer | null> {
	const existing = bufferCache.get(url);
	if (existing) return existing;
	const task = fetch(url, { cache: "force-cache" })
		.then(res => (res.ok ? res.arrayBuffer() : null))
		.then(arr => (arr ? ctx.decodeAudioData(arr.slice(0)) : null))
		.catch(() => null)
		.then(buf => {
			if (!buf) bufferCache.delete(url);
			return buf;
		});
	if (bufferCache.size >= MAX_BUFFER_CACHE) {
		const oldest = bufferCache.keys().next().value;
		if (oldest) bufferCache.delete(oldest);
	}
	bufferCache.set(url, task);
	return task;
}

class WebAudioHandle extends EventTarget {
	paused = true;
	ended = false;
	currentTime = 0;
}

function playViaWebAudio(
	path: string,
	options: {
		addVideo?: boolean;
		onCanPlay?: (ev: any) => void;
		onPlay?: (ev: any) => void;
		onEnded?: (ev: any) => void;
		onError?: (ev: any) => void;
	},
	fallback: () => any,
): any {
	const ctx = getAudioContext();
	const url = resolveAudioUrl(path);
	if (!ctx || !url) return fallback();

	if (ctx.state !== "running") {
		try {
			ctx.resume().catch(() => {});
		} catch {}
	}
	// 若上下文尚未在用户手势中解锁（首次页面加载），仍走原生 <audio> 兜底。
	if (ctx.state === "closed") return fallback();

	const handle = new WebAudioHandle();
	const volRaw = Number((lib.config as any).volumn_audio ?? 4) / 8;
	const volume = Math.max(0, Math.min(1, Number.isFinite(volRaw) ? volRaw : 0.5));
	const isCardAudio = /^card\//.test(path);
	const parsedKey = path.startsWith("ext:") ? path.replace(/^ext:/, "extension/") : `audio/${path}`;

	if (!isCardAudio && !(lib.config as any).repeat_audio && Array.isArray((_status as any).skillaudio) && (_status as any).skillaudio.includes(parsedKey)) {
		return undefined;
	}

	void loadAudioBuffer(ctx, url).then(async buffer => {
		if (!buffer) {
			handle.ended = true;
			handle.dispatchEvent(new Event("error"));
			if (!_status.video && !(game as any).online) options.onError?.(new Event("error"));
			return;
		}
		if (ctx.state !== "running") {
			try {
				await ctx.resume();
			} catch {}
		}
		if (ctx.state !== "running") {
			// 解锁失败时退回原生 <audio> 尝试播放
			try {
				const fb = fallback();
				if (fb && typeof fb.addEventListener === "function") {
					fb.addEventListener("playing", () => {
						handle.paused = false;
						handle.dispatchEvent(new Event("playing"));
					}, { once: true });
					fb.addEventListener("ended", () => {
						handle.paused = true;
						handle.ended = true;
						handle.dispatchEvent(new Event("ended"));
					}, { once: true });
					fb.addEventListener("error", () => {
						handle.ended = true;
						handle.dispatchEvent(new Event("error"));
					}, { once: true });
					return;
				}
			} catch {}
			handle.ended = true;
			handle.dispatchEvent(new Event("error"));
			return;
		}

		try {
			const src = ctx.createBufferSource();
			src.buffer = buffer;
			const gain = ctx.createGain();
			gain.gain.value = (window as any).__ww2Muted ? 0 : volume;
			src.connect(gain);
			gain.connect(ctx.destination);

			if (!isCardAudio && Array.isArray((_status as any).skillaudio)) {
				(_status as any).skillaudio.add?.(parsedKey);
				setTimeout(() => (_status as any).skillaudio.remove?.(parsedKey), 1000);
			}
			if (options.addVideo !== false) {
				try { (game as any).addVideo?.("playAudio", null, path); } catch {}
			}

			handle.paused = false;
			handle.currentTime = 0.01;
			src.onended = () => {
				handle.paused = true;
				handle.ended = true;
				handle.dispatchEvent(new Event("ended"));
				if (!_status.video && !(game as any).online) options.onEnded?.(new Event("ended"));
			};
			src.start(0);
			handle.dispatchEvent(new Event("playing"));
			if (!_status.video && !(game as any).online) {
				options.onCanPlay?.(new Event("canplay"));
				options.onPlay?.(new Event("play"));
			}
		} catch (e) {
			handle.ended = true;
			handle.dispatchEvent(new Event("error"));
			if (!_status.video && !(game as any).online) options.onError?.(e);
		}
	});

	return handle;
}

function pathOf(args: any[]): string {
	if (args.length === 1 && args[0] && typeof args[0] === "object" && typeof args[0].path === "string") {
		return args[0].path;
	}
	return args
		.filter(a => typeof a === "string" || typeof a === "number")
		.map(String)
		.join("/");
}

function extAudio(path: string): string {
	return path.startsWith("ext:") ? path : `ext:ww2kill/audio/${path}`;
}

export function installAudioOverrides(): void {
	if (typeof window === "undefined") return;
	installAudioUnlockListeners();
	const g = game as any;
	if (g.__ww2AudioOverrides) return;
	g.__ww2AudioOverrides = true;
	const original = g.playAudio;
	if (typeof original !== "function") return;

	// 真正逻辑挂在 game.__ww2PlayAudioImpl 上，外层 game.playAudio 不引用闭包变量，
	// 防止无名杀核心 game.broadcastAll(game.playAudio, ...) 序列化到客机 eval 时报 ReferenceError。
	g.__ww2PlayAudioImpl = function (...args: any[]) {
		try {
			if ((window as any).__ww2Muted) return;
			// 落地页/登录页：不播放游戏内音效，避免后台游戏持续出声
			if (typeof document !== "undefined" && document.getElementById("ww2-landing")) return;

			const isObj = args.length === 1 && args[0] && typeof args[0] === "object";
			const opts = isObj ? args[0] : {};
			if (_status.video && !opts.video) return;

			const path = pathOf(args).replace(/^audio\//, "");
			let replacement: string | undefined;

			// 具体装备牌已有专属音效时，跳过引擎默认装备音
			if (Date.now() - equipGuardAt < 900 && /^effect\/equip/.test(path)) {
				return;
			}

			const equipPath = path.replace(/\.mp3$/i, "");
			if (EQUIP_AUDIO[equipPath]) {
				replacement = EQUIP_AUDIO[equipPath];
			} else if (
				/^effect\/(hujia_)?damage(?:\d+)?(?:[._]|$)/i.test(path) ||
				/^effect\/loseHp(?:\d+)?(?:[._]|$)/i.test(path)
			) {
				replacement = "damage_explosion.mp3";
			}

			const targetPath = replacement ? extAudio(replacement) : path;
			const fallback = () => {
				if (replacement) {
					if (isObj) return original.call(g, { ...opts, path: targetPath });
					return original.call(g, targetPath);
				}
				return original.apply(g, args);
			};

			return playViaWebAudio(targetPath, opts, fallback);
		} catch (e) {
			console.warn("[二战杀] 音效替换失败，使用原音效", e);
		}
		return original.apply(g, args);
	};

	g.playAudio = function (...args: any[]) {
		if (typeof (game as any).__ww2PlayAudioImpl === "function") {
			return (game as any).__ww2PlayAudioImpl.apply(this, args);
		}
	};
}

/** 给具体装备牌换上专属音效（火箭炮/空降兵/战列巡洋舰等） */
export function installEquipSfx(): void {
	if (typeof window === "undefined") return;
	const proto = (lib as any).element?.player;
	if (!proto || proto.__ww2EquipSfx) return;
	const orig = proto.equip;
	if (typeof orig !== "function") return;
	proto.__ww2EquipSfx = true;
	proto.equip = function (card: any, ...rest: any[]) {
		const file = CARD_SFX[card?.name];
		if (file) equipGuardAt = Date.now();
		const result = orig.apply(this, [card, ...rest]);
		if (file) {
			try {
				game.playAudio(`ext:ww2kill/audio/${file}`);
			} catch (e) {
				console.warn("[二战杀] 装备音效播放失败", e);
			}
		}
		return result;
	};
}
