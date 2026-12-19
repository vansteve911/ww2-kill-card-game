/**
 * 二战杀加载界面（两阶段）：
 * 1. 首屏加载：打开网页时显示，主要流式预加载主屏 BGM 与首屏核心界面图；
 * 2. 进入游戏加载：进入单机/联机对局时显示，预加载角色小图、卡牌小图、语音素材与本局第一首 BGM。
 */
import { lib, game } from "noname";
import charactersData from "../data/characters.json";
import skillVoicesData from "../data/skillVoices.json";
import {
	getMenuBgmUrl,
	setPreloadedMenuBgmUrl,
	prepareFirstGameTrack,
	setPreloadedGameBgmUrl,
	syncBgmNow,
} from "./bgm.js";
import { isMobileLiteMode } from "./mobile.js";

const STYLE_ID = "ww2-loading-screen-style";
const OVERLAY_ID = "ww2-loading-screen";

const FIRST_SCREEN_IMAGES = [
	"extension/ww2kill/image/landing/title.png",
	"extension/ww2kill/image/landing/northafrica.jpg",
	"extension/ww2kill/image/landing/normandy.jpg",
	"extension/ww2kill/image/ui/main-panel-v4.png",
	"extension/ww2kill/image/ui/auth-panel-v2.png",
	"extension/ww2kill/image/ui/plaque-dark.png",
	"extension/ww2kill/image/ui/plaque-gold.png",
	"extension/ww2kill/image/ui/icon-sound.png",
	"extension/ww2kill/image/ui/icon-muted.png",
];

const CHARACTER_UI_IMAGES = [
	"extension/ww2kill/image/character-ui/frame.png",
	"extension/ww2kill/image/character-ui/role-frame.jpg",
	"extension/ww2kill/image/character-ui/detail-frame.jpg",
	"extension/ww2kill/image/character-ui/star-band.png",
	"extension/ww2kill/image/character-ui/star-bright.png",
	"extension/ww2kill/image/character-ui/star-dim.png",
];

const CARD_SMALL_FILES = [
	"back.jpg",
	"ww2_bagua.jpg",
	"ww2_baiyin.jpg",
	"ww2_bingliang.jpg",
	"ww2_chitu.jpg",
	"ww2_cixiong.jpg",
	"ww2_dawan.jpg",
	"ww2_dilu.jpg",
	"ww2_fangtian.jpg",
	"ww2_guanshi.jpg",
	"ww2_guding.jpg",
	"ww2_guohe.jpg",
	"ww2_hanbing.jpg",
	"ww2_huailiu.jpg",
	"ww2_huogong.jpg",
	"ww2_jiedao.jpg",
	"ww2_jiu.jpg",
	"ww2_juedou.jpg",
	"ww2_jueying.jpg",
	"ww2_lebu.jpg",
	"ww2_nanman.jpg",
	"ww2_qilin.jpg",
	"ww2_qinggang.jpg",
	"ww2_qinglong.jpg",
	"ww2_renwang.jpg",
	"ww2_sha.jpg",
	"ww2_shan.jpg",
	"ww2_shandian.jpg",
	"ww2_shunshou.jpg",
	"ww2_tao.jpg",
	"ww2_taoyuan.jpg",
	"ww2_tengjia.jpg",
	"ww2_wanjian.jpg",
	"ww2_wugu.jpg",
	"ww2_wuxie.jpg",
	"ww2_wuzhong.jpg",
	"ww2_zhangba.jpg",
	"ww2_zhuahuangfeidian.jpg",
	"ww2_zhuge.jpg",
	"ww2_zhuque.jpg",
	"ww2_zixing.jpg",
];

const CARD_VOICE_FILES = [
	"sha.mp3",
	"shan.mp3",
	"tao.mp3",
	"jiu.mp3",
	"juedou.mp3",
	"guohe.mp3",
	"shunshou.mp3",
	"wuzhong.mp3",
	"wuxie.mp3",
	"nanman.mp3",
	"wanjian.mp3",
	"taoyuan.mp3",
	"wugu.mp3",
	"jiedao.mp3",
	"lebu.mp3",
	"bingliang.mp3",
	"shandian.mp3",
	"huogong.mp3",
];

const GAME_SFX_FILES = [
	"damage_explosion.mp3",
	"equip_armor.mp3",
	"equip_vehicle.mp3",
	"equip_weapon.mp3",
	"sfx_aircraft.mp3",
	"sfx_fire.mp3",
	"sfx_gunbolt.mp3",
	"sfx_motorcycle.mp3",
	"sfx_radar.mp3",
	"sfx_submarine.mp3",
	"sfx_tracks.mp3",
	"sfx_truck_engine.mp3",
	"sfx_waves.mp3",
];

let activeLoading = false;
let firstScreenPromise: Promise<void> | null = null;
let inGamePromise: Promise<void> | null = null;
let inGameLoaded = false;

function assetBase(): string {
	return typeof (lib as any).assetURL === "string" ? (lib as any).assetURL : "";
}

function resolveUrl(rel: string): string {
	return encodeURI(`${assetBase()}${rel}`);
}

function isTestModeUrl(): boolean {
	try {
		return new URLSearchParams(location.search).has("ww2test");
	} catch {
		return false;
	}
}

export function isLoadingScreenActive(): boolean {
	if (activeLoading) return true;
	if (typeof document === "undefined") return false;
	const el = document.getElementById(OVERLAY_ID);
	return Boolean(el && !el.classList.contains("ww2-loading-hide"));
}

export function dismissBootLoadingImmediately(): void {
	activeLoading = false;
	if (typeof document === "undefined") return;
	document.getElementById(OVERLAY_ID)?.remove();
}

function ensureStyle(): void {
	if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
	const style = document.createElement("style");
	style.id = STYLE_ID;
	style.textContent = `
		#${OVERLAY_ID} {
			position: fixed !important;
			inset: 0 !important;
			z-index: 200000 !important;
			display: flex !important;
			align-items: center !important;
			justify-content: center !important;
			padding: 20px !important;
			box-sizing: border-box !important;
			background:
				radial-gradient(ellipse at 50% 35%, rgba(92, 66, 34, 0.34) 0%, rgba(16, 12, 9, 0.94) 68%, rgba(8, 6, 4, 0.98) 100%),
				#0d0a07 !important;
			color: #f3e4c3 !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", Georgia, serif !important;
			opacity: 1;
			transition: opacity 0.32s ease;
			user-select: none;
			-webkit-user-select: none;
		}
		#${OVERLAY_ID} * {
			position: relative !important;
			box-sizing: border-box !important;
		}
		#${OVERLAY_ID}.ww2-loading-hide {
			opacity: 0 !important;
			pointer-events: none !important;
		}
		#${OVERLAY_ID} .ww2-ld-card {
			width: min(540px, 90vw);
			padding: clamp(22px, 4vh, 34px) clamp(20px, 4vw, 36px);
			border-radius: 12px;
			background: linear-gradient(180deg, rgba(31, 24, 18, 0.94), rgba(18, 14, 10, 0.96));
			border: 1.5px solid rgba(196, 156, 88, 0.55);
			box-shadow:
				0 24px 64px rgba(0, 0, 0, 0.78),
				inset 0 1px 0 rgba(255, 224, 156, 0.16);
			display: flex;
			flex-direction: column;
			align-items: center;
			gap: 14px;
			text-align: center;
			box-sizing: border-box;
		}
		#${OVERLAY_ID} .ww2-ld-logo-wrap {
			display: flex;
			align-items: center;
			justify-content: center;
			min-height: clamp(54px, 10vh, 96px);
		}
		#${OVERLAY_ID} .ww2-ld-logo {
			max-height: clamp(56px, 11vh, 102px);
			max-width: min(320px, 72vw);
			object-fit: contain;
			filter: drop-shadow(0 4px 16px rgba(0, 0, 0, 0.75));
		}
		#${OVERLAY_ID} .ww2-ld-logo-fallback {
			font-size: clamp(28px, 5vw, 42px);
			font-weight: 800;
			letter-spacing: 0.22em;
			color: #f3d286;
			text-shadow: 0 3px 14px rgba(0, 0, 0, 0.85);
		}
		#${OVERLAY_ID} .ww2-ld-title {
			font-size: clamp(16px, 2.2vw, 20px);
			font-weight: 700;
			letter-spacing: 0.08em;
			color: #f4d996;
		}
		#${OVERLAY_ID} .ww2-ld-bar-wrap {
			width: 100%;
			display: flex;
			flex-direction: column;
			gap: 8px;
		}
		#${OVERLAY_ID} .ww2-ld-track {
			position: relative !important;
			display: block !important;
			text-align: left !important;
			width: 100%;
			height: 12px;
			border-radius: 999px;
			background: rgba(8, 6, 4, 0.88);
			border: 1px solid rgba(196, 156, 88, 0.45);
			overflow: hidden;
			box-shadow: inset 0 2px 6px rgba(0, 0, 0, 0.75);
		}
		#${OVERLAY_ID} .ww2-ld-fill {
			display: block !important;
			margin: 0 !important;
			height: 100%;
			width: 0%;
			border-radius: 999px;
			background: linear-gradient(90deg, #9b6c22 0%, #dfb456 58%, #f8df9c 100%);
			box-shadow: 0 0 12px rgba(241, 199, 91, 0.45);
			transition: width 0.16s ease-out;
		}
		#${OVERLAY_ID} .ww2-ld-meta {
			display: flex;
			justify-content: space-between;
			align-items: center;
			gap: 12px;
			font-size: clamp(12px, 1.5vw, 14px);
			color: rgba(235, 217, 180, 0.88);
			font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
		}
		#${OVERLAY_ID} .ww2-ld-status {
			text-align: left;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
		#${OVERLAY_ID} .ww2-ld-pct {
			flex-shrink: 0;
			font-weight: 700;
			font-variant-numeric: tabular-nums;
			color: #f4d37e;
		}
		#${OVERLAY_ID} .ww2-ld-pills {
			width: 100%;
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 8px;
			margin-top: 2px;
		}
		#${OVERLAY_ID} .ww2-ld-pill {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 6px;
			padding: 6px 10px;
			border-radius: 6px;
			background: rgba(12, 9, 6, 0.65);
			border: 1px solid rgba(186, 148, 86, 0.25);
			font-size: 12px;
			font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
			color: rgba(226, 208, 172, 0.84);
		}
		#${OVERLAY_ID} .ww2-ld-pill.done {
			border-color: rgba(130, 196, 118, 0.55);
			color: #d7f2cc;
		}
		#${OVERLAY_ID} .ww2-ld-pill-val {
			font-variant-numeric: tabular-nums;
			color: #f1c75b;
		}
		#${OVERLAY_ID} .ww2-ld-pill.done .ww2-ld-pill-val {
			color: #9de68a;
		}
	`;
	document.head.appendChild(style);
}

type LoadingUI = {
	root: HTMLElement;
	title: HTMLElement;
	fill: HTMLElement;
	status: HTMLElement;
	pct: HTMLElement;
	pills: HTMLElement;
	setProgress: (ratio: number, statusText?: string) => void;
	setPills: (items: Array<{ label: string; value: string; done?: boolean }>) => void;
	close: () => Promise<void>;
};

function mountLoadingUI(titleText: string, initialStatus: string): LoadingUI {
	ensureStyle();
	let root = document.getElementById(OVERLAY_ID);
	if (!root) {
		root = document.createElement("div");
		root.id = OVERLAY_ID;
		document.body.appendChild(root);
	}
	root.classList.remove("ww2-loading-hide");
	root.textContent = "";

	const card = document.createElement("div");
	card.className = "ww2-ld-card";

	const logoWrap = document.createElement("div");
	logoWrap.className = "ww2-ld-logo-wrap";
	const fallback = document.createElement("div");
	fallback.className = "ww2-ld-logo-fallback";
	fallback.textContent = "二战杀";
	const logo = document.createElement("img");
	logo.className = "ww2-ld-logo";
	logo.alt = "二战杀";
	logo.style.display = "none";
	logo.onload = () => {
		logo.style.display = "block";
		fallback.style.display = "none";
	};
	logo.src = resolveUrl("extension/ww2kill/image/landing/title.png");
	logoWrap.append(logo, fallback);

	const title = document.createElement("div");
	title.className = "ww2-ld-title";
	title.textContent = titleText;

	const barWrap = document.createElement("div");
	barWrap.className = "ww2-ld-bar-wrap";

	const track = document.createElement("div");
	track.className = "ww2-ld-track";
	const fill = document.createElement("div");
	fill.className = "ww2-ld-fill";
	track.appendChild(fill);

	const meta = document.createElement("div");
	meta.className = "ww2-ld-meta";
	const status = document.createElement("div");
	status.className = "ww2-ld-status";
	status.textContent = initialStatus;
	const pct = document.createElement("div");
	pct.className = "ww2-ld-pct";
	pct.textContent = "0%";
	meta.append(status, pct);

	barWrap.append(track, meta);

	const pills = document.createElement("div");
	pills.className = "ww2-ld-pills";
	pills.style.display = "none";

	card.append(logoWrap, title, barWrap, pills);
	root.appendChild(card);

	let maxRatio = 0;

	return {
		root,
		title,
		fill,
		status,
		pct,
		pills,
		setProgress(ratio: number, statusText?: string) {
			const clamped = Math.max(maxRatio, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
			maxRatio = clamped;
			const p = Math.round(clamped * 100);
			fill.style.width = `${p}%`;
			pct.textContent = `${p}%`;
			if (statusText != null) status.textContent = statusText;
		},
		setPills(items) {
			pills.style.display = items.length ? "grid" : "none";
			pills.textContent = "";
			for (const item of items) {
				const pill = document.createElement("div");
				pill.className = `ww2-ld-pill${item.done ? " done" : ""}`;
				const labelEl = document.createElement("span");
				labelEl.textContent = item.label;
				const valEl = document.createElement("span");
				valEl.className = "ww2-ld-pill-val";
				valEl.textContent = item.value;
				pill.append(labelEl, valEl);
				pills.appendChild(pill);
			}
		},
		async close() {
			this.setProgress(1, "加载完成");
			await new Promise(resolve => setTimeout(resolve, 140));
			root!.classList.add("ww2-loading-hide");
			await new Promise(resolve => setTimeout(resolve, 340));
			if (root && root.isConnected) root.remove();
		},
	};
}

function preloadImage(url: string, timeoutMs = 10000): Promise<void> {
	return new Promise(resolve => {
		let settled = false;
		const finish = () => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			resolve();
		};
		const timer = setTimeout(finish, timeoutMs);
		const img = new Image();
		img.onload = finish;
		img.onerror = finish;
		img.src = url;
	});
}

async function preloadFetch(url: string, timeoutMs = 10000): Promise<void> {
	const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
	const timer = setTimeout(() => controller?.abort(), timeoutMs);
	try {
		const res = await fetch(url, {
			cache: "force-cache",
			signal: controller?.signal,
		});
		if (res.ok) {
			await res.arrayBuffer();
		}
	} catch {
		// 单文件超时或失败不阻塞进入
	} finally {
		clearTimeout(timer);
	}
}

async function preloadAudioBlob(
	url: string,
	onProgress: (ratio: number, loadedBytes: number, totalBytes: number) => void,
	timeoutMs = 20000,
): Promise<string | null> {
	const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
	const timer = setTimeout(() => controller?.abort(), timeoutMs);
	try {
		const res = await fetch(url, {
			cache: "force-cache",
			signal: controller?.signal,
		});
		if (!res.ok) {
			onProgress(1, 0, 0);
			return null;
		}
		const total = Number(res.headers.get("content-length") || 0);
		if (!res.body || typeof res.body.getReader !== "function") {
			const blob = await res.blob();
			onProgress(1, blob.size, blob.size);
			return URL.createObjectURL(blob);
		}
		const reader = res.body.getReader();
		const chunks: Uint8Array[] = [];
		let loaded = 0;
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			if (value) {
				chunks.push(value);
				loaded += value.byteLength;
				const ratio = total > 0 ? Math.min(0.99, loaded / total) : Math.min(0.9, loaded / (6 * 1024 * 1024));
				onProgress(ratio, loaded, total);
			}
		}
		const contentType = res.headers.get("content-type") || "audio/mp4";
		const blob = new Blob(chunks, { type: contentType });
		onProgress(1, loaded, total || loaded);
		return URL.createObjectURL(blob);
	} catch {
		onProgress(1, 0, 0);
		return null;
	} finally {
		clearTimeout(timer);
	}
}

async function runPool<T>(
	items: T[],
	concurrency: number,
	worker: (item: T) => Promise<void>,
	onEachDone: (doneCount: number, total: number) => void,
): Promise<void> {
	if (!items.length) {
		onEachDone(0, 0);
		return;
	}
	let cursor = 0;
	let completed = 0;
	const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
		while (cursor < items.length) {
			const idx = cursor++;
			try {
				await worker(items[idx]);
			} catch {}
			completed += 1;
			onEachDone(completed, items.length);
		}
	});
	await Promise.all(runners);
}

function formatMB(bytes: number): string {
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * 阶段 1：首屏加载界面（主要加载主屏 BGM + 首屏关键 UI 图）。
 */
export function runFirstScreenLoading(): Promise<void> {
	if (typeof document === "undefined" || isTestModeUrl()) {
		dismissBootLoadingImmediately();
		return Promise.resolve();
	}
	if (firstScreenPromise) return firstScreenPromise;

	firstScreenPromise = (async () => {
		activeLoading = true;
		const ui = mountLoadingUI("正在加载主屏资源", "正在加载主屏背景音乐…");

		let bgmRatio = 0;
		let imgRatio = 0;
		let bgmDetail = "主屏背景音乐加载中…";

		const update = () => {
			// 引擎加载阶段已推进到 ~34%，此处从 34% 平滑衔接至 100%，避免进度条回跳。
			const subRatio = bgmRatio * 0.78 + imgRatio * 0.22;
			const totalRatio = 0.34 + subRatio * 0.66;
			ui.setProgress(totalRatio, bgmRatio < 1 ? bgmDetail : "正在准备主屏界面…");
		};
		update();

		const bgmTask = preloadAudioBlob(
			getMenuBgmUrl(),
			(ratio, loaded, total) => {
				bgmRatio = ratio * 0.94;
				if (total > 0) {
					bgmDetail = `正在加载主屏背景音乐（${formatMB(loaded)} / ${formatMB(total)}）`;
				} else if (loaded > 0) {
					bgmDetail = `正在加载主屏背景音乐（${formatMB(loaded)}）`;
				}
				update();
			},
			22000,
		).then(async blobUrl => {
			if (blobUrl) {
				bgmDetail = "正在解码主屏背景音乐…";
				update();
				await setPreloadedMenuBgmUrl(blobUrl);
			}
			bgmRatio = 1;
			update();
		});

		const imgUrls = FIRST_SCREEN_IMAGES.map(resolveUrl);
		const imgTask = runPool(
			imgUrls,
			6,
			url => preloadImage(url, 8000),
			(done, total) => {
				imgRatio = total > 0 ? done / total : 1;
				update();
			},
		);

		await Promise.race([
			Promise.all([bgmTask, imgTask]),
			new Promise(resolve => setTimeout(resolve, 25000)),
		]);

		activeLoading = false;
		syncBgmNow();
		await ui.close();
	})();

	return firstScreenPromise;
}

function collectCharacterSmallUrls(): string[] {
	const chars = (charactersData as any)?.character || {};
	const photoUrls = Object.keys(chars).map(id => resolveUrl(`extension/ww2kill/image/character-photo/${id}.jpg`));
	const uiUrls = CHARACTER_UI_IMAGES.map(resolveUrl);
	return [...photoUrls, ...uiUrls];
}

function collectCardSmallUrls(): string[] {
	return CARD_SMALL_FILES.map(file => resolveUrl(`extension/ww2kill/image/card/${file}`));
}

function collectCardAndSfxUrls(): string[] {
	const urls: string[] = [];
	for (const cardFile of CARD_VOICE_FILES) {
		urls.push(resolveUrl(`audio/card/male/${cardFile}`));
	}
	for (const sfx of GAME_SFX_FILES) {
		urls.push(resolveUrl(`extension/ww2kill/audio/${sfx}`));
	}
	return urls;
}

function collectVoiceUrls(includeSkillVoices: boolean): string[] {
	const urls = collectCardAndSfxUrls();
	if (!includeSkillVoices) return urls;
	const voices = (skillVoicesData as Record<string, string[]>) || {};
	for (const [skillId, lines] of Object.entries(voices)) {
		if (!Array.isArray(lines)) continue;
		for (let i = 0; i < lines.length; i++) {
			urls.push(resolveUrl(`extension/ww2kill/audio/skill/${skillId}${i + 1}.mp3`));
		}
	}
	return urls;
}

/**
 * 阶段 2：进入游戏加载界面（角色小图、卡牌小图、语音素材、第一首 BGM）。
 */
export function runInGameLoading(): Promise<void> {
	if (typeof document === "undefined" || isTestModeUrl()) {
		dismissBootLoadingImmediately();
		return Promise.resolve();
	}
	if (inGameLoaded) {
		dismissBootLoadingImmediately();
		return Promise.resolve();
	}
	if (inGamePromise) return inGamePromise;

	inGamePromise = (async () => {
		activeLoading = true;
		const ui = mountLoadingUI("正在部署战场资源", "正在加载角色、卡牌、语音与战场配乐…");

		const charUrls = collectCharacterSmallUrls();
		const cardUrls = collectCardSmallUrls();
		// 移动端始终预加载高频卡牌语音 + 音效（合计 < 0.9MB），仅武将技能语音按需加载；PC 端预加载全量语音。
		const isMobileLite = isMobileLiteMode();
		const voiceUrls = collectVoiceUrls(!isMobileLite);
		const firstTrack = prepareFirstGameTrack();

		let charDone = 0;
		let cardDone = 0;
		let voiceDone = 0;
		let bgmRatio = firstTrack ? 0 : 1;

		const renderState = (activeHint?: string) => {
			const cRatio = charUrls.length ? charDone / charUrls.length : 1;
			const kRatio = cardUrls.length ? cardDone / cardUrls.length : 1;
			const vRatio = voiceUrls.length ? voiceDone / voiceUrls.length : 1;
			const total = isMobileLite
				? cRatio * 0.28 + kRatio * 0.24 + vRatio * 0.16 + bgmRatio * 0.32
				: cRatio * 0.24 + kRatio * 0.20 + vRatio * 0.31 + bgmRatio * 0.25;

			const hint =
				activeHint ||
				(bgmRatio < 1
					? "正在加载战场首曲 BGM 与对局素材…"
					: cRatio < 1
						? "正在加载角色素材（小图）…"
						: kRatio < 1
							? "正在加载卡牌素材（小图）…"
							: vRatio < 1
								? "正在加载卡牌与语音素材…"
								: "正在进入战场…");

			ui.setProgress(total, hint);
			const pills: Array<{ label: string; value: string; done?: boolean }> = [
				{
					label: "角色素材",
					value: charDone >= charUrls.length ? "✓" : `${charDone}/${charUrls.length}`,
					done: charDone >= charUrls.length,
				},
				{
					label: "卡牌素材",
					value: cardDone >= cardUrls.length ? "✓" : `${cardDone}/${cardUrls.length}`,
					done: cardDone >= cardUrls.length,
				},
				{
					label: "语音素材",
					value: voiceDone >= voiceUrls.length ? "✓" : `${voiceDone}/${voiceUrls.length}`,
					done: voiceDone >= voiceUrls.length,
				},
				{
					label: "首曲 BGM",
					value: bgmRatio >= 1 ? "✓" : `${Math.round(bgmRatio * 100)}%`,
					done: bgmRatio >= 1,
				},
			];
			ui.setPills(pills);
		};

		renderState();

		const bgmTask = firstTrack
			? preloadAudioBlob(
					firstTrack.url,
					(ratio, loaded, total) => {
						bgmRatio = ratio;
						const label = total > 0 ? `正在加载战场首曲 BGM（${formatMB(loaded)} / ${formatMB(total)}）` : undefined;
						renderState(label);
					},
					22000,
				).then(blobUrl => {
					if (blobUrl) setPreloadedGameBgmUrl(firstTrack.file, blobUrl);
					bgmRatio = 1;
					renderState();
				})
			: Promise.resolve();

		const charTask = runPool(
			charUrls,
			8,
			url => preloadImage(url, 8000),
			done => {
				charDone = done;
				renderState();
			},
		);

		const cardTask = runPool(
			cardUrls,
			8,
			url => preloadImage(url, 8000),
			done => {
				cardDone = done;
				renderState();
			},
		);

		const voiceTask = runPool(
			voiceUrls,
			8,
			url => preloadFetch(url, 8000),
			done => {
				voiceDone = done;
				renderState();
			},
		);

		await Promise.race([
			Promise.all([bgmTask, charTask, cardTask, voiceTask]),
			new Promise(resolve => setTimeout(resolve, 35000)),
		]);

		// 单机直入模式下，如果牌桌座位还在创建中，短暂等待座位出现后再揭幕（最多 3 秒）。
		const waitStart = Date.now();
		while (
			!(game as any).ws &&
			!(game as any).onlineroom &&
			!(game as any).online &&
			!(game.players && game.players.length) &&
			!document.getElementById("ww2-landing") &&
			Date.now() - waitStart < 3000
		) {
			await new Promise(resolve => setTimeout(resolve, 80));
		}

		inGameLoaded = true;
		activeLoading = false;
		syncBgmNow();
		await ui.close();
	})();

	return inGamePromise;
}
