/**
 * 二战杀 BGM：菜单曲 + 游戏内阵营交错歌单。
 * 不依赖无名杀原生 background_music，音量独立于音效。
 */
import { lib, game, ui, _status } from "noname";

const BGM_ROOT = () => `${(lib as any).assetURL || ""}extension/ww2kill/audio/bgm/`;
const MENU_FILE = "menu/天启-二战启示录-原声.m4a";
// 原声前 1.0 秒为近静音（-57 dBFS），预热时直接定位到起声点，确保加载完成瞬间即可听到音乐。
const MENU_LEAD_IN_SEC = 0.95;

const ALLIES = [
	"中国-在太行山上.m4a",
	"中国-保卫黄河.m4a",
	"美国-共和国战歌.m4a",
	"美国-起锚歌.m4a",
	"英国-陆军海军与空军.m4a",
	"苏联-神圣的战争.m4a",
	"苏联-共青团员之歌.m4a",
	"法国-第2装甲师进行曲.m4a",
];
const AXIS = [
	"德国-装甲兵进行曲.m4a",
	"德国-装甲掷弹兵之歌.m4a",
	"德国-SS在敌境前进.m4a",
	"日本-同期之樱.m4a",
	"意大利-青年(萨洛共和国国歌).m4a",
];

function mk<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
	const el = document.createElement(tag);
	if (cls) el.className = cls;
	if (text != null) el.textContent = text;
	return el;
}
function clamp(v: number, min: number, max: number) { return Math.min(max, Math.max(min, v)); }
function fileUrl(file: string) { return encodeURI(BGM_ROOT() + file); }
function trackName(file: string) { return file.split("/").pop()!.replace(/\.m4a$/i, ""); }
function displayTrackName(name: string): string {
	if (!name) return "无";
	const countries: Record<string, string> = { 中国: "中国", 美国: "美国", 英国: "英国", 苏联: "苏联", 德国: "德国", 日本: "日本", 意大利: "意大利" };
	const dash = name.indexOf("-");
	if (dash > 0) {
		const country = name.slice(0, dash);
		const rest = name.slice(dash + 1);
		if (countries[country]) {
			if (country === "中国" && rest === "在太行山上") return "太行山上（中国）";
			return `${rest}（${countries[country]}）`;
		}
	}
	if (name.startsWith("天启")) return name.replaceAll("-", "·");
	return name;
}
function shuffle<T>(a: T[]): T[] { const x = a.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; }

type Track = { file: string; faction: "allies" | "axis" };

/**
 * 生成一轮：所有歌曲各出现一次；
 * - 第一首、最后一首必须是同盟国；
 * - 轴心国之间不能相邻。
 * 做法：先 同盟→轴心 交替，用剩下的同盟国填后半段（同盟国相邻不受限）。
 */
function makeRound(): Track[] {
	const allies = shuffle(ALLIES);
	const axis = shuffle(AXIS);
	if (allies.length < axis.length + 1) {
		// 兜底：数量不满足约束时退化为纯随机（理论上不会发生）
		return shuffle([...allies.map(file => ({ file, faction: "allies" as const })), ...axis.map(file => ({ file, faction: "axis" as const }))]);
	}
	const out: Track[] = [];
	let ai = 0;
	let xi = 0;
	out.push({ file: allies[ai++], faction: "allies" }); // 第一首同盟
	const total = allies.length + axis.length;
	while (out.length < total - 1) {
		const last = out[out.length - 1].faction;
		const axisLeft = axis.length - xi;
		const allyLeft = allies.length - ai;
		// 轴心：上一首不是轴心，且至少留一首同盟给结尾
		if (last !== "axis" && axisLeft > 0 && allyLeft >= 1) {
			out.push({ file: axis[xi++], faction: "axis" });
		} else {
			out.push({ file: allies[ai++], faction: "allies" });
		}
	}
	out.push({ file: allies[ai++], faction: "allies" }); // 最后一首同盟
	return out;
}

/** 每次进入游戏生成两轮，之后循环这两轮 */
function makePlaylist(): Track[] {
	return [...makeRound(), ...makeRound()];
}

let menuAudio: HTMLAudioElement | null = null;
let gameAudio: HTMLAudioElement | null = null;
let playlist: Array<{ file: string; faction: "allies" | "axis" }> = [];
let index = 0;
let mode: "menu" | "game" | "none" = "none";
let currentName = "";
let menuMuteButton: HTMLButtonElement | null = null;
let preloadedMenuBgmUrl: string | null = null;
let preloadedGameBgm: { file: string; url: string } | null = null;

export function getMenuBgmUrl(): string {
	return fileUrl(MENU_FILE);
}

export function setPreloadedMenuBgmUrl(blobUrl: string): Promise<void> {
	if (!blobUrl) return Promise.resolve();
	preloadedMenuBgmUrl = blobUrl;
	if (!menuAudio) {
		menuAudio = new Audio();
		menuAudio.dataset.ww2bgm = "1";
		menuAudio.loop = true;
		menuAudio.preload = "auto";
	}
	const audio = menuAudio;
	const wasPlaying = !audio.paused;
	if (audio.src !== blobUrl) {
		audio.src = blobUrl;
		try { audio.load(); } catch {}
	}
	return new Promise<void>(resolve => {
		let settled = false;
		const finish = () => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			audio.removeEventListener("canplay", onReady);
			audio.removeEventListener("loadeddata", onReady);
			audio.removeEventListener("error", onReady);
			try {
				if (audio.paused && audio.currentTime < MENU_LEAD_IN_SEC && audio.readyState >= 1) {
					audio.currentTime = MENU_LEAD_IN_SEC;
				}
			} catch {}
			if (wasPlaying && mode === "menu") playSafely(audio);
			resolve();
		};
		const onReady = () => finish();
		const timer = setTimeout(finish, 1500);
		if (audio.readyState >= 2) {
			finish();
			return;
		}
		audio.addEventListener("canplay", onReady, { once: true });
		audio.addEventListener("loadeddata", onReady, { once: true });
		audio.addEventListener("error", onReady, { once: true });
	});
}

export function prepareFirstGameTrack(): { file: string; url: string } | null {
	if (!playlist.length) {
		playlist = makePlaylist();
		index = 0;
	}
	const item = playlist[index] || playlist[0];
	if (!item) return null;
	return { file: item.file, url: fileUrl("playtime/" + item.file) };
}

export function setPreloadedGameBgmUrl(file: string, blobUrl: string): void {
	if (!file || !blobUrl) return;
	preloadedGameBgm = { file, url: blobUrl };
}

function isLoadingOverlayVisible(): boolean {
	if (typeof document === "undefined") return false;
	const el = document.getElementById("ww2-loading-screen");
	return Boolean(el && !el.classList.contains("ww2-loading-hide"));
}

function menuMuted(): boolean {
	const cfg = (lib.config as any).ww2kill_menu_muted;
	if (typeof cfg === "boolean") return cfg;
	try { return localStorage.getItem("ww2kill_muted") === "1"; } catch { return false; }
}
export function isSoundMuted(): boolean {
	return menuMuted();
}
export function setMenuMuted(m: boolean): void {
	(lib.config as any).ww2kill_menu_muted = m;
	(window as any).__ww2Muted = m;
	try { localStorage.setItem("ww2kill_muted", m ? "1" : "0"); } catch {}
	saveConfig("ww2kill_menu_muted", m);
	applyMenuMute();
}
function applyMenuMute(): void {
	const muted = menuMuted();
	(window as any).__ww2Muted = muted;
	if (menuAudio) menuAudio.muted = muted;
	if (gameAudio) gameAudio.muted = muted;
	if (!muted) {
		const active = mode === "game" ? gameAudio : menuAudio;
		if (active && active.paused) active.play().catch(() => {});
	}
	if (!menuMuteButton) return;
	menuMuteButton.textContent = muted ? "🔇" : "🔊";
	menuMuteButton.title = muted ? "声音已关闭" : "声音已开启";
	menuMuteButton.setAttribute("aria-label", menuMuteButton.title);
}
function installMenuMuteButton(): void {
	if (menuMuteButton && document.body.contains(menuMuteButton)) return;
	menuMuteButton = mk("button", "", "🔊") as HTMLButtonElement;
	menuMuteButton.id = "ww2-menu-mute";
	menuMuteButton.style.cssText = "position:fixed;top:10px;right:12px;z-index:100001;width:38px;height:34px;padding:0;border:1px solid #6d5634;border-radius:6px;background:#241b16cc;color:#f1c75b;font-size:17px;line-height:1;cursor:pointer;box-shadow:0 4px 14px #0008;";
	menuMuteButton.onclick = e => {
		e.stopPropagation();
		(lib.config as any).ww2kill_menu_muted = !menuMuted();
		saveConfig("ww2kill_menu_muted", menuMuted());
		applyMenuMute();
	};
	document.body.appendChild(menuMuteButton);
	applyMenuMute();
}
function syncMenuMuteButton(): void {
	const landing = !!document.getElementById("ww2-landing") && !document.querySelector("#ww2-landing .landing-account");
	if (landing) {
		if (menuMuteButton) menuMuteButton.style.display = "none";
	} else if (menuMuteButton) {
		menuMuteButton.style.display = "none";
	}
	applyMenuMute();
}

export function bgmVolume(): number { return clamp(Number((lib.config as any).ww2kill_bgm_volume ?? 1), 0, 1); }
export function effectVolume(): number { return clamp(Number((lib.config as any).volumn_audio ?? 4) / 8, 0, 1); }
export function currentBgmLabel(): string { return displayTrackName(currentName); }
export function setBgmVolume(value: number): void {
	const volume = clamp(Number(value) || 0, 0, 1);
	(lib.config as any).ww2kill_bgm_volume = volume;
	(lib.config as any).volumn_background = Math.round(volume * 8);
	saveConfig("ww2kill_bgm_volume", volume);
	saveConfig("volumn_background", Math.round(volume * 8));
	if (menuAudio) menuAudio.volume = volume;
	if (gameAudio) gameAudio.volume = volume;
}
export function setEffectVolume(value: number): void {
	const volume = clamp(Number(value) || 0, 0, 1);
	const dots = Math.round(volume * 8);
	(lib.config as any).volumn_audio = dots;
	saveConfig("volumn_audio", dots);
}

function setCurrent(name: string) {
	currentName = name;
}

let gestureUnlockAttached = false;
const GESTURE_EVENTS = ["pointerdown", "touchstart", "click", "keydown"] as const;

function attachGestureUnlock(): void {
	if (gestureUnlockAttached || typeof document === "undefined") return;
	gestureUnlockAttached = true;
	const onGesture = () => {
		const active = mode === "game" ? gameAudio : menuAudio;
		if (!active) return;
		if (menuMuted()) {
			detachGestureUnlock();
			return;
		}
		active.volume = bgmVolume();
		active.muted = false;
		const p = active.play();
		if (p && typeof p.then === "function") {
			p.then(() => detachGestureUnlock()).catch(() => {});
		} else {
			detachGestureUnlock();
		}
	};
	const detachGestureUnlock = () => {
		if (!gestureUnlockAttached) return;
		gestureUnlockAttached = false;
		for (const ev of GESTURE_EVENTS) {
			document.removeEventListener(ev, onGesture, true);
		}
	};
	for (const ev of GESTURE_EVENTS) {
		document.addEventListener(ev, onGesture, { capture: true, passive: true });
	}
}

function playSafely(audio: HTMLAudioElement | null) {
	if (!audio) return;
	audio.volume = bgmVolume();
	audio.muted = menuMuted();
	if (audio.muted) return;
	const p = audio.play();
	if (p && typeof p.catch === "function") {
		p.catch(() => {
			attachGestureUnlock();
		});
	}
}

function stop(audio: HTMLAudioElement | null) {
	if (!audio) return;
	try { audio.pause(); audio.currentTime = 0; } catch {}
}

function startMenu() {
	const alreadyMenu = mode === "menu";
	mode = "menu";
	stop(gameAudio);
	if (!menuAudio) {
		menuAudio = new Audio(preloadedMenuBgmUrl || fileUrl(MENU_FILE));
		menuAudio.dataset.ww2bgm = "1";
		menuAudio.loop = true;
		menuAudio.preload = "auto";
	} else if (preloadedMenuBgmUrl && menuAudio.src !== preloadedMenuBgmUrl) {
		menuAudio.src = preloadedMenuBgmUrl;
	}
	try {
		if (menuAudio.paused && menuAudio.currentTime < MENU_LEAD_IN_SEC && menuAudio.readyState >= 1) {
			menuAudio.currentTime = MENU_LEAD_IN_SEC;
		}
	} catch {}
	setCurrent(trackName(MENU_FILE));
	applyMenuMute();
	if (!alreadyMenu || menuAudio.paused) {
		playSafely(menuAudio);
	}
}

function playGameTrack() {
	if (!gameAudio) { gameAudio = new Audio(); gameAudio.dataset.ww2bgm = "1"; }
	const item = playlist[index];
	if (!item) return;
	const src = preloadedGameBgm && preloadedGameBgm.file === item.file
		? preloadedGameBgm.url
		: fileUrl("playtime/" + item.file);
	gameAudio.src = src;
	gameAudio.loop = false;
	setCurrent(trackName(item.file));
	gameAudio.onended = () => {
		index = (index + 1) % playlist.length;
		playGameTrack();
	};
	playSafely(gameAudio);
	// 房主切歌时同步曲目给所有客机。
	if ((game as any).onlineroom && !(game as any).online && Array.isArray((lib as any).node?.clients)) {
		for (const client of (lib as any).node.clients) {
			try { client.send("ww2_bgm", { file: item.file }); } catch {}
		}
	}
}

function playSyncedTrack(file: string) {
	if (!file) return;
	mode = "game";
	stop(menuAudio);
	if (!gameAudio) { gameAudio = new Audio(); gameAudio.dataset.ww2bgm = "1"; }
	const src = preloadedGameBgm && preloadedGameBgm.file === file
		? preloadedGameBgm.url
		: fileUrl("playtime/" + file);
	gameAudio.src = src;
	gameAudio.loop = true;
	setCurrent(trackName(file));
	playSafely(gameAudio);
}

function startGame() {
	if (mode === "game") return;
	mode = "game";
	stop(menuAudio);
	if (!playlist.length) {
		playlist = makePlaylist();
		index = 0;
	}
	playGameTrack();
}

function syncMode() {
	if (isLoadingOverlayVisible()) return;
	const landing = document.getElementById("ww2-landing");
	const inGame = !landing && !!(game.players && game.players.length) && !(_status as any).over;
	if (inGame) startGame();
	else startMenu();
}

export function syncBgmNow(): void {
	const landing = document.getElementById("ww2-landing");
	const inGame = !landing && !!(game.players && game.players.length) && !(_status as any).over;
	if (inGame) startGame();
	else startMenu();
}

function saveConfig(key: string, value: any) {
	try { void game.promises.saveConfig(key, value); } catch {}
}



export function installBgm(): void {
	if (typeof document === "undefined" || (window as any).__ww2BgmInstalled) return;
	(window as any).__ww2BgmInstalled = true;
	(window as any).__ww2ApplySyncedBgm = (payload: any) => {
		if (payload && typeof payload.file === "string") playSyncedTrack(payload.file);
	};
	// 旧版本可能留下额外 🎵，移除。
	document.getElementById("ww2-bgm-btn")?.remove();
	// 关闭无名杀原生 BGM，避免和自定义曲目叠加。
	try {
		(lib.config as any).background_music = "music_off";
		if (ui.backgroundMusic) { ui.backgroundMusic.pause(); ui.backgroundMusic.remove(); }
	} catch {}
	syncMenuMuteButton();
	syncMode();
	setInterval(() => { syncMode(); syncMenuMuteButton(); }, 600);
	// 浏览器自动播放限制：首次任意交互后恢复当前曲目（未真正播放成功前不撤销监听）。
	attachGestureUnlock();
	window.addEventListener("beforeunload", () => { stop(menuAudio); stop(gameAudio); });
}
