/**
 * 移动端适配：
 * - 模式识别：html.ww2-mobile + ?mobile=1/0 调试开关 + 省流模式开关；
 * - 触控与可读性：手牌/弹窗字号优化、独立按钮 ≥44px、安全区与 100dvh/--ww2-vh；
 * - 交互与横屏：竖屏提示、防滚动穿透、横屏全屏切换按钮。
 */
import { lib, game, _status } from "noname";

const STYLE_ID = "ww2-mobile-style";
const FULLSCREEN_BTN_ID = "ww2-mobile-fullscreen";
const GAME_FULLSCREEN_BTN_ID = "ww2-game-fullscreen-btn";
const ANDROID_EXIT_BTN_ID = "ww2-android-exit-btn";
const WANT_FULLSCREEN_KEY = "ww2kill_want_fullscreen";

let orientationTried = false;

function disableInGameSwipe(): void {
	try {
		const cfg: any = lib.config;
		if (cfg) {
			cfg.swipe = false;
			cfg.swipe_up = "none";
			cfg.swipe_down = "none";
			cfg.swipe_left = "none";
			cfg.swipe_right = "none";
		}
		if (typeof (game as any)?.saveConfig === "function") {
			(game as any).saveConfig("swipe", false);
			(game as any).saveConfig("swipe_up", "none");
			(game as any).saveConfig("swipe_down", "none");
			(game as any).saveConfig("swipe_left", "none");
			(game as any).saveConfig("swipe_right", "none");
		}
	} catch {}
	try { delete (_status as any)._swipeorigin; } catch {}
}

function wantsFullscreen(): boolean {
	try { return localStorage.getItem(WANT_FULLSCREEN_KEY) === "1"; } catch { return false; }
}

function setWantsFullscreen(want: boolean): void {
	try {
		if (want) localStorage.setItem(WANT_FULLSCREEN_KEY, "1");
		else localStorage.removeItem(WANT_FULLSCREEN_KEY);
	} catch {}
}

function tryEnterFullscreen(): void {
	try {
		if (document.fullscreenElement) return;
		const el: any = document.documentElement;
		const fn = el.requestFullscreen || el.webkitRequestFullscreen;
		if (typeof fn === "function") {
			const res = fn.call(el);
			if (res && typeof res.catch === "function") res.catch(() => {});
		}
	} catch {}
}

export function isMobileLiteMode(): boolean {
	if (typeof window === "undefined") return false;
	try {
		const param = new URLSearchParams(location.search).get("mobile");
		if (param === "1") return true;
		if (param === "0") return false;
		if (localStorage.getItem("ww2kill_mobile_lite") === "1") return true;
	} catch {}
	const coarse = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
	const shortLandscape =
		typeof window.matchMedia === "function" &&
		window.matchMedia("(orientation: landscape)").matches &&
		window.innerHeight <= 620;
	return coarse || shortLandscape;
}

export function isAndroidWrapperApp(): boolean {
	if (typeof navigator === "undefined") return false;
	return /WW2KillApp/i.test(navigator.userAgent || "");
}

function syncMobileClass(): void {
	if (typeof document === "undefined") return;
	const active = isMobileLiteMode() || isAndroidWrapperApp();
	document.documentElement.classList.toggle("ww2-mobile", active);
	document.documentElement.classList.toggle("ww2-android-app", isAndroidWrapperApp());
	document.documentElement.style.setProperty("--ww2-vh", `${window.innerHeight * 0.01}px`);
	syncFullscreenButton();
}

export function isPwaStandalone(): boolean {
	if (typeof window === "undefined") return false;
	if (isAndroidWrapperApp()) return true;
	const nav: any = navigator;
	if (nav?.standalone === true) return true;
	try {
		if (
			window.matchMedia?.("(display-mode: standalone)")?.matches ||
			window.matchMedia?.("(display-mode: fullscreen)")?.matches
		) {
			return true;
		}
	} catch {}
	return false;
}

function isIosDevice(): boolean {
	if (typeof navigator === "undefined") return false;
	const ua = navigator.userAgent || "";
	if (/iPhone|iPad|iPod/i.test(ua)) return true;
	if (navigator.platform === "MacIntel" && (navigator.maxTouchPoints || 0) > 1) return true;
	return false;
}

function supportsNativeFullscreen(): boolean {
	if (typeof document === "undefined") return false;
	const doc: any = document;
	const el: any = document.documentElement;
	const enabled = doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled ?? true;
	const reqFn = el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen;
	return Boolean(enabled && typeof reqFn === "function");
}

const IOS_GUIDE_ID = "ww2-ios-fs-guide";
const IOS_GUIDE_STYLE_ID = "ww2-ios-fs-guide-style";

export function showIosFullscreenGuide(): void {
	if (typeof document === "undefined") return;
	document.getElementById(IOS_GUIDE_ID)?.remove();

	if (!document.getElementById(IOS_GUIDE_STYLE_ID)) {
		const s = document.createElement("style");
		s.id = IOS_GUIDE_STYLE_ID;
		s.textContent = `
			#${IOS_GUIDE_ID} {
				position: fixed !important;
				inset: 0 !important;
				z-index: 100080 !important;
				background: rgba(8, 10, 9, 0.78) !important;
				display: flex !important;
				align-items: center !important;
				justify-content: center !important;
				padding: max(12px, env(safe-area-inset-top)) max(14px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(14px, env(safe-area-inset-left)) !important;
				box-sizing: border-box !important;
				font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
				transition: none !important;
				pointer-events: auto !important;
			}
			#${IOS_GUIDE_ID} * {
				position: relative !important;
				box-sizing: border-box !important;
				transition: none !important;
			}
			#${IOS_GUIDE_ID} .ww2-ig-card {
				width: min(680px, 100%) !important;
				max-height: 92vh !important;
				overflow-y: auto !important;
				background: linear-gradient(180deg, #1d211d 0%, #151815 100%) !important;
				border: 1.5px solid rgba(201, 164, 106, 0.58) !important;
				border-radius: 12px !important;
				padding: 16px 18px 14px !important;
				color: #eee2c8 !important;
				box-shadow: 0 18px 50px rgba(0, 0, 0, 0.85), inset 0 0 0 1px rgba(255, 224, 160, 0.08) !important;
				display: flex !important;
				flex-direction: column !important;
				gap: 12px !important;
			}
			#${IOS_GUIDE_ID} .ww2-ig-head {
				display: flex !important;
				align-items: center !important;
				gap: 10px !important;
				padding-right: 36px !important;
				flex-wrap: wrap !important;
			}
			#${IOS_GUIDE_ID} .ww2-ig-badge {
				display: inline-flex !important;
				align-items: center !important;
				padding: 3px 9px !important;
				border-radius: 4px !important;
				background: rgba(39, 76, 114, 0.55) !important;
				border: 1px solid rgba(105, 163, 218, 0.55) !important;
				color: #9ecbff !important;
				font-size: 12px !important;
				font-weight: 700 !important;
				line-height: 1.2 !important;
				white-space: nowrap !important;
			}
			#${IOS_GUIDE_ID} .ww2-ig-title {
				font-size: 17px !important;
				font-weight: 700 !important;
				color: #f6e7c4 !important;
				line-height: 1.25 !important;
			}
			#${IOS_GUIDE_ID} .ww2-ig-sub {
				margin-left: auto !important;
				font-size: 12px !important;
				color: #a99d85 !important;
				line-height: 1.3 !important;
			}
			#${IOS_GUIDE_ID} .ww2-ig-close {
				position: absolute !important;
				top: 10px !important;
				right: 10px !important;
				width: 30px !important;
				height: 30px !important;
				padding: 0 !important;
				margin: 0 !important;
				border: 0 !important;
				border-radius: 50% !important;
				background: url("extension/ww2kill/image/ui/btn-close.png") center / 100% 100% no-repeat !important;
				cursor: pointer !important;
			}
			#${IOS_GUIDE_ID} .ww2-ig-steps {
				display: grid !important;
				grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
				gap: 10px !important;
				width: 100% !important;
			}
			#${IOS_GUIDE_ID} .ww2-ig-step {
				background: rgba(16, 19, 17, 0.78) !important;
				border: 1px solid rgba(182, 152, 102, 0.28) !important;
				border-radius: 8px !important;
				padding: 10px 10px 11px !important;
				display: flex !important;
				flex-direction: column !important;
				gap: 8px !important;
			}
			#${IOS_GUIDE_ID} .ww2-ig-step-head {
				display: flex !important;
				align-items: center !important;
				gap: 6px !important;
				font-size: 13px !important;
				font-weight: 700 !important;
				color: #f3e4c3 !important;
				line-height: 1.25 !important;
			}
			#${IOS_GUIDE_ID} .ww2-ig-num {
				width: 18px !important;
				height: 18px !important;
				border-radius: 50% !important;
				background: rgba(212, 169, 86, 0.22) !important;
				border: 1px solid #d4a956 !important;
				color: #f2cf7e !important;
				font-size: 11px !important;
				font-weight: 700 !important;
				display: inline-flex !important;
				align-items: center !important;
				justify-content: center !important;
				flex-shrink: 0 !important;
			}
			#${IOS_GUIDE_ID} .ww2-ig-pill {
				display: flex !important;
				align-items: center !important;
				justify-content: center !important;
				gap: 6px !important;
				padding: 6px 8px !important;
				border-radius: 6px !important;
				background: rgba(34, 40, 36, 0.85) !important;
				border: 1px dashed rgba(212, 179, 118, 0.42) !important;
				color: #f0d79e !important;
				font-size: 12px !important;
				font-weight: 700 !important;
				white-space: nowrap !important;
			}
			#${IOS_GUIDE_ID} .ww2-ig-pill svg {
				width: 15px !important;
				height: 15px !important;
				flex-shrink: 0 !important;
			}
			#${IOS_GUIDE_ID} .ww2-ig-desc {
				font-size: 12px !important;
				line-height: 1.5 !important;
				color: #c9bfa9 !important;
			}
			#${IOS_GUIDE_ID} .ww2-ig-note {
				background: rgba(33, 30, 22, 0.85) !important;
				border: 1px solid rgba(196, 162, 102, 0.28) !important;
				border-left: 3px solid #d4a956 !important;
				border-radius: 6px !important;
				padding: 8px 11px !important;
				font-size: 12px !important;
				line-height: 1.5 !important;
				color: #d8caa8 !important;
			}
			@media (max-width: 560px) {
				#${IOS_GUIDE_ID} .ww2-ig-steps {
					grid-template-columns: 1fr !important;
				}
				#${IOS_GUIDE_ID} .ww2-ig-sub {
					margin-left: 0 !important;
				}
			}
			@media (orientation: landscape) and (max-height: 430px) {
				#${IOS_GUIDE_ID} .ww2-ig-card {
					padding: 11px 14px 10px !important;
					gap: 8px !important;
				}
				#${IOS_GUIDE_ID} .ww2-ig-title { font-size: 15px !important; }
				#${IOS_GUIDE_ID} .ww2-ig-step { padding: 8px !important; gap: 6px !important; }
				#${IOS_GUIDE_ID} .ww2-ig-desc, #${IOS_GUIDE_ID} .ww2-ig-note { font-size: 11px !important; line-height: 1.4 !important; }
			}
		`;
		document.head.appendChild(s);
	}

	const modal = document.createElement("div");
	modal.id = IOS_GUIDE_ID;
	modal.innerHTML = `
		<div class="ww2-ig-card" role="dialog" aria-modal="true" aria-label="iOS 添加到主屏幕全屏指引">
			<button type="button" class="ww2-ig-close" aria-label="关闭" title="关闭"></button>
			<div class="ww2-ig-head">
				<span class="ww2-ig-badge">iOS / iPhone</span>
				<span class="ww2-ig-title">Safari 添加到主屏幕（推荐）</span>
				<span class="ww2-ig-sub">绕过 Safari 限制，彻底去除地址栏</span>
			</div>
			<div class="ww2-ig-steps">
				<div class="ww2-ig-step">
					<div class="ww2-ig-step-head"><span class="ww2-ig-num">1</span><span>点底部「分享」</span></div>
					<div class="ww2-ig-pill">
						<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 8 5-5 5 5"/><path d="M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg>
						<span>Safari 分享图标</span>
					</div>
					<div class="ww2-ig-desc">用系统自带 Safari 打开游戏页面，点击底部工具栏中间的「分享」图标。</div>
				</div>
				<div class="ww2-ig-step">
					<div class="ww2-ig-step-head"><span class="ww2-ig-num">2</span><span>添加到主屏幕</span></div>
					<div class="ww2-ig-pill">
						<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M12 8v8"/><path d="M8 12h8"/></svg>
						<span>添加到主屏幕</span>
					</div>
					<div class="ww2-ig-desc">在弹出菜单中上滑，选择「添加到主屏幕」，再点右上角「添加」。</div>
				</div>
				<div class="ww2-ig-step">
					<div class="ww2-ig-step-head"><span class="ww2-ig-num">3</span><span>桌面图标启动</span></div>
					<div class="ww2-ig-pill">
						<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 4 20 12 6 20 6 4"/></svg>
						<span>无地址栏真全屏</span>
					</div>
					<div class="ww2-ig-desc">从手机桌面点击「二战杀」图标启动，横屏即享原生 App 级满屏体验。</div>
				</div>
			</div>
			<div class="ww2-ig-note">原因说明：苹果 iOS 限制网页直接调用全屏 API，通过「添加到主屏幕」以独立全屏窗口打开，体验最佳且下次一键直达。</div>
		</div>
	`;
	const close = () => modal.remove();
	modal.addEventListener("click", e => {
		if (e.target === modal) close();
	});
	modal.querySelector(".ww2-ig-close")?.addEventListener("click", e => {
		e.stopPropagation();
		close();
	});
	document.documentElement.appendChild(modal);
}

export function isFullscreenActive(): boolean {
	if (typeof document === "undefined") return false;
	const doc: any = document;
	if (doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement || doc.msFullscreenElement) {
		return true;
	}
	return isPwaStandalone();
}

export function toggleFullscreen(): void {
	if (typeof document === "undefined") return;
	if (isPwaStandalone()) return;
	if (isIosDevice() || !supportsNativeFullscreen()) {
		showIosFullscreenGuide();
		return;
	}
	try {
		if (isFullscreenActive()) {
			setWantsFullscreen(false);
			const doc: any = document;
			const exitFn: any = doc.exitFullscreen || doc.webkitExitFullscreen || doc.mozCancelFullScreen || doc.msExitFullscreen;
			if (typeof exitFn === "function") {
				const res = exitFn.call(doc);
				if (res && typeof res.finally === "function") res.finally(syncFullscreenButton);
			}
		} else {
			setWantsFullscreen(true);
			const el: any = document.documentElement;
			const reqFn = el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen;
			if (typeof reqFn === "function") {
				const res = reqFn.call(el);
				if (res && typeof res.finally === "function") res.finally(syncFullscreenButton);
			}
		}
	} catch {}
	syncFullscreenButton();
}

export function syncFullscreenButton(): void {
	if (typeof document === "undefined") return;
	const pwa = isPwaStandalone();
	const fsActive = isFullscreenActive();
	const label = fsActive ? "退出全屏" : "全屏";

	const gameFsBtn = document.getElementById(GAME_FULLSCREEN_BTN_ID) as HTMLButtonElement | null;
	if (gameFsBtn) {
		if (pwa) {
			gameFsBtn.style.setProperty("display", "none", "important");
		} else {
			gameFsBtn.style.removeProperty("display");
			gameFsBtn.textContent = label;
			gameFsBtn.title = label;
			gameFsBtn.setAttribute("aria-label", label);
		}
	}

	const active = document.documentElement.classList.contains("ww2-mobile");
	const onLanding = Boolean(document.getElementById("ww2-landing"));
	const loading = Boolean(document.getElementById("ww2-loading-screen"));

	// 安卓客户端主界面左上角（钢铁框外）：提供「退出游戏」按钮。
	const showAndroidExit = isAndroidWrapperApp() && onLanding && !loading;
	let exitBtn = document.getElementById(ANDROID_EXIT_BTN_ID) as HTMLButtonElement | null;
	if (!showAndroidExit) {
		exitBtn?.remove();
	} else {
		if (!exitBtn) {
			exitBtn = document.createElement("button");
			exitBtn.id = ANDROID_EXIT_BTN_ID;
			exitBtn.type = "button";
			exitBtn.textContent = "退出游戏";
			exitBtn.title = "退出游戏";
			exitBtn.setAttribute("aria-label", "退出游戏");
			exitBtn.onclick = e => {
				e.stopPropagation();
				const bridge: any = (window as any).WW2KillAndroid;
				if (bridge && typeof bridge.exitApp === "function") {
					bridge.exitApp();
				} else {
					try { window.close(); } catch {}
				}
			};
			document.body.appendChild(exitBtn);
		}
	}

	// 浮动全屏按钮仅在非 PWA 的主菜单左上角展示；对局内已放置在左上角「🎵」按钮右侧。
	const show = active && !pwa && !loading && onLanding;
	let btn = document.getElementById(FULLSCREEN_BTN_ID) as HTMLButtonElement | null;
	if (!show) {
		btn?.remove();
		return;
	}
	if (!btn) {
		btn = document.createElement("button");
		btn.id = FULLSCREEN_BTN_ID;
		btn.type = "button";
		btn.onclick = e => {
			e.stopPropagation();
			toggleFullscreen();
		};
		document.body.appendChild(btn);
	}
	btn.classList.toggle("on-landing", onLanding);
	btn.textContent = label;
	btn.title = label;
	btn.setAttribute("aria-label", label);
}

function installMobileListeners(): void {
	if (typeof document === "undefined" || (document as any).__ww2MobileListeners) return;
	(document as any).__ww2MobileListeners = true;

	// 首次触摸尝试锁定横屏；若用户此前开启了全屏，因页面 reload 被浏览器退出后，在首次交互时自动恢复全屏。
	const onUserGesture = (e: Event) => {
		const target = e.target as HTMLElement | null;
		if (target && target.closest && target.closest(`#${FULLSCREEN_BTN_ID}, #${GAME_FULLSCREEN_BTN_ID}`)) return;
		if (document.documentElement.classList.contains("ww2-mobile")) {
			if (!orientationTried) {
				orientationTried = true;
				try {
					void (screen as any).orientation?.lock?.("landscape")?.catch?.(() => {});
				} catch {}
			}
			if (wantsFullscreen() && !document.fullscreenElement) {
				tryEnterFullscreen();
			}
		}
	};
	document.addEventListener("pointerdown", onUserGesture, { capture: true, passive: true });
	document.addEventListener("click", onUserGesture, { capture: true, passive: true });

	// 若上次记录了全屏偏好，先尝试静默恢复一次（部分移动端 WebView 支持）。
	if (wantsFullscreen() && !document.fullscreenElement) {
		tryEnterFullscreen();
	}

	// 禁用无名杀内置四向滑动手势，防止移动端对局中上下/左右滑动误触发 pause/menu/shortcut 导致牌桌元素消失。
	disableInGameSwipe();
	const clearSwipeOrigin = () => {
		try {
			if ((_status as any)._swipeorigin) delete (_status as any)._swipeorigin;
			if ((lib.config as any)?.swipe) (lib.config as any).swipe = false;
		} catch {}
	};
	document.addEventListener("touchstart", clearSwipeOrigin, { capture: true, passive: true });
	document.addEventListener("touchmove", clearSwipeOrigin, { capture: true, passive: true });
	document.addEventListener("touchend", clearSwipeOrigin, { capture: true, passive: true });

	window.addEventListener("resize", syncMobileClass, { passive: true });
	window.addEventListener("orientationchange", syncMobileClass, { passive: true });
	document.addEventListener("fullscreenchange", syncFullscreenButton);
	document.addEventListener("webkitfullscreenchange", syncFullscreenButton);
	setInterval(syncFullscreenButton, 700);
}

export function installMobileLayout(): void {
	if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
	const style = document.createElement("style");
	style.id = STYLE_ID;
	style.textContent = `
		/* L4：安全区、视口高度、防滚动穿透与误缩放 */
		html.ww2-mobile,
		html.ww2-mobile body {
			overscroll-behavior: none !important;
			touch-action: manipulation;
			-webkit-text-size-adjust: 100%;
			text-size-adjust: 100%;
			height: 100dvh;
			height: calc(var(--ww2-vh, 1vh) * 100);
		}

		/* 手机端核心字号与触控区 */
		html.ww2-mobile #arena .player > .name { font-size: 20px !important; }
		html.ww2-mobile #control {
			gap: 8px !important;
			transform: translateY(-16px) !important;
		}
		html.ww2-mobile #control > .control {
			gap: 8px !important;
		}
		html.ww2-mobile #control > .control > div {
			min-width: 56px !important;
			height: 36px !important;
			font-size: 16px !important;
			line-height: 1 !important;
			padding: 0 13px !important;
		}
		html.ww2-mobile #window .dialog { font-size: 15px !important; }

		/* 手牌区：卡牌名/类型保持 ≥12px（不覆盖无名杀原生的选中 transform 位移动效） */
		html.ww2-mobile #me .card.ww2-hand-card > .name,
		html.ww2-mobile #me .card.ww2-hand-card > .ww2-type {
			font-size: 12px !important;
			line-height: 1.25 !important;
		}

		/* 按钮触控区 ≥44px，避开安全区 */
		html.ww2-mobile #ww2-log-toggle,
		html.ww2-mobile #ww2-chat-toggle {
			min-width: 44px !important;
			min-height: 44px !important;
			display: inline-flex !important;
			align-items: center !important;
			justify-content: center !important;
		}
		html.ww2-mobile #arena .player .ww2-skill-btn {
			font-size: 13px !important;
			line-height: 18px !important;
			padding: 2px 7px !important;
			left: 3px !important;
			bottom: 3px !important;
		}

		/* 横屏全屏按钮 / 安卓端主界面退出游戏按钮（主菜单左上角，钢铁框外） */
		#${FULLSCREEN_BTN_ID},
		#${ANDROID_EXIT_BTN_ID} {
			position: fixed !important;
			top: max(6px, env(safe-area-inset-top)) !important;
			left: max(8px, env(safe-area-inset-left)) !important;
			right: auto !important;
			z-index: 100060 !important;
			height: 30px !important;
			min-width: 50px !important;
			padding: 0 10px !important;
			border-radius: 5px !important;
			border: 1px solid #c9a46a !important;
			background: #5a3b29 !important;
			color: #f7e7c2 !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: 12px !important;
			line-height: 28px !important;
			font-weight: 600 !important;
			cursor: pointer !important;
			box-shadow: 0 3px 10px #0007, inset 0 0 0 1px #2c1c13 !important;
		}
		#${FULLSCREEN_BTN_ID}:hover,
		#${FULLSCREEN_BTN_ID}:active,
		#${ANDROID_EXIT_BTN_ID}:hover,
		#${ANDROID_EXIT_BTN_ID}:active {
			background: #6e4931 !important;
		}
		html.ww2-android-app #${FULLSCREEN_BTN_ID},
		html.ww2-android-app #${GAME_FULLSCREEN_BTN_ID} {
			display: none !important;
		}

		/* 日志/聊天折叠抽屉：不遮挡操作区 */
		html.ww2-mobile #ww2-log-panel,
		html.ww2-mobile #ww2-chat-panel {
			width: min(500px, calc(100vw - 24px - env(safe-area-inset-left) - env(safe-area-inset-right))) !important;
			height: min(44vh, 260px) !important;
			bottom: calc(96px + env(safe-area-inset-bottom)) !important;
			font-size: 13px !important;
		}
		html.ww2-mobile #ww2-log-list,
		html.ww2-mobile #ww2-chat-list {
			font-size: 13px !important;
			line-height: 1.5 !important;
		}

		/* 技能弹窗：全屏化，避免文字过小 */
		html.ww2-mobile #ww2-skill-modal {
			padding: max(8px, env(safe-area-inset-top)) max(8px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left)) !important;
		}
		html.ww2-mobile #ww2-skill-modal .ww2-sk-box {
			width: min(760px, 97vw) !important;
			max-height: 92dvh !important;
			padding: 12px 14px !important;
			font-size: 14px !important;
		}
		html.ww2-mobile #ww2-skill-modal h3 { font-size: 17px !important; }
		html.ww2-mobile #ww2-skill-modal .ww2-sk-name { font-size: 15px !important; }
		html.ww2-mobile #ww2-skill-modal .ww2-sk-desc { font-size: 14px !important; line-height: 1.5 !important; }

		/* 竖屏：保留提示，不尝试在竖屏塞下牌桌 */
		@media (orientation: portrait) and (max-width: 900px) {
			body::after {
				content: "二战杀 · 请将设备横屏游玩";
				position: fixed; inset: 0; z-index: 200000;
				display: flex; align-items: center; justify-content: center;
				background: rgba(0,0,0,0.92); color: #f3d792;
				font-size: 20px; letter-spacing: 2px;
			}
		}
	`;
	document.head.appendChild(style);
	syncMobileClass();
	installMobileListeners();
}

