/**
 * 安卓浏览器「下载安卓客户端 (APK)」推荐页：
 * - 当安卓浏览器（非 WW2KillApp 套壳客户端、非 PWA 独立模式）打开页面时自动弹出；
 * - 推荐下载 APK（含下载图标按钮），同时提供「继续在网页端游玩」跳过入口（本会话内不再重复弹出）；
 * - 支持 URL 参数 ?apk=1 强制预览/访问下载页，?apk=0 强制跳过。
 */
import { isAndroidWrapperApp, isPwaStandalone } from "./mobile.js";

const OVERLAY_ID = "ww2-android-download";
const STYLE_ID = "ww2-android-download-style";
const SKIP_KEY = "ww2kill_skip_apk_prompt";
const APK_URL = "/downloads/ww2kill-android.apk";

function isAndroidBrowser(): boolean {
	if (typeof navigator === "undefined") return false;
	return /Android/i.test(navigator.userAgent || "");
}

function shouldShowAndroidDownloadPrompt(): boolean {
	if (typeof window === "undefined") return false;
	try {
		const param = new URLSearchParams(location.search).get("apk");
		if (param === "1") return true;
		if (param === "0") return false;
		if (sessionStorage.getItem(SKIP_KEY) === "1") return false;
	} catch {}
	if (isAndroidWrapperApp() || isPwaStandalone()) return false;
	return isAndroidBrowser();
}

function installStyle(): void {
	if (document.getElementById(STYLE_ID)) return;
	const s = document.createElement("style");
	s.id = STYLE_ID;
	s.textContent = `
		#${OVERLAY_ID} {
			position: fixed !important;
			inset: 0 !important;
			z-index: 100095 !important;
			background: radial-gradient(circle at 50% 25%, rgba(44, 35, 24, 0.96) 0%, rgba(14, 12, 10, 0.98) 75%) !important;
			display: flex !important;
			align-items: center !important;
			justify-content: center !important;
			padding: max(14px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(14px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)) !important;
			box-sizing: border-box !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			color: #f2e6d2 !important;
			overflow-y: auto !important;
			transition: none !important;
			pointer-events: auto !important;
		}
		#${OVERLAY_ID} * {
			position: relative !important;
			box-sizing: border-box !important;
			transition: none !important;
		}
		#${OVERLAY_ID} .ww2-apk-card {
			width: min(460px, 100%) !important;
			max-height: 94vh !important;
			overflow-y: auto !important;
			background: linear-gradient(180deg, rgba(35, 30, 24, 0.96) 0%, rgba(20, 17, 14, 0.98) 100%) !important;
			border: 1.5px solid rgba(209, 170, 99, 0.65) !important;
			border-radius: 14px !important;
			padding: 24px 22px 20px !important;
			box-shadow: 0 22px 60px rgba(0, 0, 0, 0.82), inset 0 0 0 1px rgba(255, 224, 160, 0.1) !important;
			display: flex !important;
			flex-direction: column !important;
			align-items: center !important;
			text-align: center !important;
			gap: 14px !important;
		}
		#${OVERLAY_ID} .ww2-apk-emblem {
			width: 72px !important;
			height: 72px !important;
			border-radius: 16px !important;
			background: linear-gradient(180deg, #2b231b 0%, #110d0a 100%) !important;
			border: 2px solid #c99a44 !important;
			box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55), inset 0 0 0 1px rgba(247, 223, 157, 0.28) !important;
			display: flex !important;
			align-items: center !important;
			justify-content: center !important;
			flex-shrink: 0 !important;
		}
		#${OVERLAY_ID} .ww2-apk-emblem svg {
			width: 58px !important;
			height: 58px !important;
		}
		#${OVERLAY_ID} .ww2-apk-badge {
			display: inline-flex !important;
			align-items: center !important;
			gap: 5px !important;
			padding: 3px 10px !important;
			border-radius: 999px !important;
			background: rgba(168, 128, 56, 0.18) !important;
			border: 1px solid rgba(212, 174, 102, 0.45) !important;
			color: #f0cf85 !important;
			font-size: 12px !important;
			letter-spacing: 0.08em !important;
		}
		#${OVERLAY_ID} .ww2-apk-title {
			margin: 0 !important;
			font-size: 24px !important;
			font-weight: 700 !important;
			letter-spacing: 0.1em !important;
			color: #f6dc9c !important;
			text-shadow: 0 2px 10px rgba(0, 0, 0, 0.7) !important;
		}
		#${OVERLAY_ID} .ww2-apk-sub {
			margin: 0 !important;
			font-size: 14px !important;
			line-height: 1.6 !important;
			color: #d6c8ad !important;
		}
		#${OVERLAY_ID} .ww2-apk-features {
			width: 100% !important;
			display: grid !important;
			grid-template-columns: repeat(3, 1fr) !important;
			gap: 8px !important;
			margin: 2px 0 !important;
		}
		#${OVERLAY_ID} .ww2-apk-feat {
			background: rgba(255, 240, 200, 0.04) !important;
			border: 1px solid rgba(201, 164, 106, 0.24) !important;
			border-radius: 8px !important;
			padding: 9px 6px !important;
			display: flex !important;
			flex-direction: column !important;
			align-items: center !important;
			gap: 4px !important;
			font-size: 12px !important;
			color: #e6d6b8 !important;
		}
		#${OVERLAY_ID} .ww2-apk-feat svg {
			width: 18px !important;
			height: 18px !important;
			color: #e4ba67 !important;
		}
		#${OVERLAY_ID} .ww2-apk-actions {
			width: 100% !important;
			display: flex !important;
			flex-direction: column !important;
			gap: 10px !important;
			margin-top: 4px !important;
		}
		#${OVERLAY_ID} .ww2-apk-btn-primary {
			width: 100% !important;
			min-height: 50px !important;
			padding: 12px 18px !important;
			border-radius: 10px !important;
			border: 1.5px solid #f0c975 !important;
			background: linear-gradient(180deg, #b68334 0%, #86591d 100%) !important;
			color: #fff8e6 !important;
			font-family: inherit !important;
			font-size: 17px !important;
			font-weight: 700 !important;
			letter-spacing: 0.06em !important;
			text-decoration: none !important;
			display: inline-flex !important;
			align-items: center !important;
			justify-content: center !important;
			gap: 10px !important;
			box-shadow: 0 8px 22px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 240, 195, 0.45) !important;
			cursor: pointer !important;
		}
		#${OVERLAY_ID} .ww2-apk-btn-primary:active {
			filter: brightness(0.94) !important;
			transform: scale(0.99) !important;
		}
		#${OVERLAY_ID} .ww2-apk-btn-primary svg {
			width: 22px !important;
			height: 22px !important;
			flex-shrink: 0 !important;
		}
		#${OVERLAY_ID} .ww2-apk-btn-web {
			width: 100% !important;
			min-height: 44px !important;
			padding: 10px 16px !important;
			border-radius: 10px !important;
			border: 1px solid rgba(206, 170, 104, 0.42) !important;
			background: rgba(255, 255, 255, 0.04) !important;
			color: #dfd0b4 !important;
			font-family: inherit !important;
			font-size: 14px !important;
			letter-spacing: 0.04em !important;
			cursor: pointer !important;
		}
		#${OVERLAY_ID} .ww2-apk-btn-web:active {
			background: rgba(206, 170, 104, 0.14) !important;
		}
		#${OVERLAY_ID} .ww2-apk-tip {
			margin: 0 !important;
			font-size: 11.5px !important;
			line-height: 1.5 !important;
			color: rgba(214, 200, 173, 0.72) !important;
		}
		@media (orientation: landscape) and (max-height: 480px) {
			#${OVERLAY_ID} .ww2-apk-card {
				width: min(680px, 96vw) !important;
				padding: 14px 18px 12px !important;
				gap: 8px !important;
			}
			#${OVERLAY_ID} .ww2-apk-head-row {
				display: flex !important;
				align-items: center !important;
				gap: 14px !important;
				text-align: left !important;
				width: 100% !important;
			}
			#${OVERLAY_ID} .ww2-apk-emblem {
				width: 54px !important;
				height: 54px !important;
				border-radius: 12px !important;
			}
			#${OVERLAY_ID} .ww2-apk-emblem svg {
				width: 44px !important;
				height: 44px !important;
			}
			#${OVERLAY_ID} .ww2-apk-title {
				font-size: 19px !important;
			}
			#${OVERLAY_ID} .ww2-apk-sub {
				font-size: 12.5px !important;
			}
			#${OVERLAY_ID} .ww2-apk-feat {
				padding: 6px 4px !important;
				font-size: 11px !important;
			}
			#${OVERLAY_ID} .ww2-apk-actions {
				flex-direction: row !important;
			}
			#${OVERLAY_ID} .ww2-apk-btn-primary {
				flex: 1.35 !important;
				min-height: 44px !important;
				font-size: 15px !important;
			}
			#${OVERLAY_ID} .ww2-apk-btn-web {
				flex: 1 !important;
				min-height: 44px !important;
				font-size: 13px !important;
			}
			#${OVERLAY_ID} .ww2-apk-tip {
				font-size: 11px !important;
			}
		}
	`;
	document.head.appendChild(s);
}

export function showAndroidDownloadPrompt(): void {
	if (typeof document === "undefined") return;
	if (document.getElementById(OVERLAY_ID)) return;
	installStyle();

	const overlay = document.createElement("div");
	overlay.id = OVERLAY_ID;
	overlay.setAttribute("role", "dialog");
	overlay.setAttribute("aria-modal", "true");
	overlay.setAttribute("aria-label", "二战杀安卓客户端下载");
	overlay.innerHTML = `
		<div class="ww2-apk-card">
			<div class="ww2-apk-head-row" style="display:flex;flex-direction:column;align-items:center;gap:8px;width:100%;">
				<div class="ww2-apk-emblem" aria-hidden="true">
					<svg viewBox="0 0 128 128" xmlns="http://www.w3.org/2000/svg">
						<polygon points="64,14 67.8,25.5 79.8,25.5 70.1,32.6 73.8,44.1 64,37 54.2,44.1 57.9,32.6 48.2,25.5 60.2,25.5" fill="#c9362b" stroke="#f5d484" stroke-width="1.5"/>
						<text x="64" y="92" text-anchor="middle" font-family="'Arial Black','Impact',sans-serif" font-weight="900" font-size="40" fill="#f3ca6b">WW2</text>
						<line x1="30" y1="106" x2="98" y2="106" stroke="#c99a44" stroke-width="3.5" stroke-linecap="round"/>
					</svg>
				</div>
				<div style="display:flex;flex-direction:column;align-items:inherit;gap:4px;">
					<span class="ww2-apk-badge">Android 专属客户端 · 推荐</span>
					<h2 class="ww2-apk-title">二战杀 · 安卓版</h2>
					<p class="ww2-apk-sub">推荐使用安卓客户端游玩，打开即自动横屏全屏，无浏览器地址栏遮挡，登录状态持久保存。</p>
				</div>
			</div>
			<div class="ww2-apk-features">
				<div class="ww2-apk-feat">
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M8 9l-2 3 2 3"/><path d="M16 9l2 3-2 3"/></svg>
					<span>原生横屏全屏</span>
				</div>
				<div class="ww2-apk-feat">
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>
					<span>记住登录状态</span>
				</div>
				<div class="ww2-apk-feat">
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
					<span>桌面一键开战</span>
				</div>
			</div>
			<div class="ww2-apk-actions">
				<a class="ww2-apk-btn-primary" href="${APK_URL}" download="ww2kill-android.apk">
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
						<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
						<polyline points="7 10 12 15 17 10"/>
						<line x1="12" y1="15" x2="12" y2="3"/>
					</svg>
					<span>下载安卓 APK 客户端</span>
				</a>
				<button type="button" class="ww2-apk-btn-web">暂不下载，继续在网页端游玩</button>
			</div>
			<p class="ww2-apk-tip">下载完成后点击安装包即可安装；若系统提示「允许安装未知来源应用」，请勾选允许。若在微信内打开无法下载，请点右上角「···」选择「在浏览器中打开」。</p>
		</div>
	`;

	const webBtn = overlay.querySelector(".ww2-apk-btn-web") as HTMLButtonElement | null;
	if (webBtn) {
		webBtn.addEventListener("click", e => {
			e.stopPropagation();
			try {
				sessionStorage.setItem(SKIP_KEY, "1");
			} catch {}
			overlay.remove();
		});
	}

	document.documentElement.appendChild(overlay);
}

export function installAndroidDownloadPrompt(): void {
	if (!shouldShowAndroidDownloadPrompt()) return;
	showAndroidDownloadPrompt();
}
