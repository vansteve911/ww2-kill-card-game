/**
 * 开局身份提示横幅：在游戏开始时向当前玩家醒目展示所属阵营/身份与先手信息。
 */
const BANNER_ID = "ww2-role-banner";
const STYLE_ID = "ww2-role-banner-style";
let hideTimer: number | null = null;

function ensureStyle(): void {
	if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
	const style = document.createElement("style");
	style.id = STYLE_ID;
	style.textContent = `
		#${BANNER_ID} {
			position: fixed;
			top: max(12px, env(safe-area-inset-top));
			left: 50%;
			transform: translateX(-50%) translateY(-8px);
			z-index: 100030;
			max-width: min(88vw, 680px);
			padding: 12px 24px;
			border-radius: 10px;
			border: 1.5px solid #c99b4b;
			background: linear-gradient(180deg, rgba(36, 27, 19, 0.96), rgba(20, 15, 11, 0.96));
			color: #f8e7c2;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif;
			font-size: clamp(16px, 2.3vh, 22px);
			font-weight: 700;
			letter-spacing: 0.06em;
			line-height: 1.5;
			text-align: center;
			box-shadow: 0 12px 36px rgba(0, 0, 0, 0.65), inset 0 0 18px rgba(201, 155, 75, 0.16);
			cursor: pointer;
			opacity: 0;
			transition: opacity 0.25s ease, transform 0.25s ease;
		}
		#${BANNER_ID}.show {
			opacity: 1;
			transform: translateX(-50%) translateY(0);
		}
	`;
	document.head.appendChild(style);
}

export function showRoleBanner(text: string, durationMs = 4800): void {
	if (typeof document === "undefined" || !text) return;
	if (new URLSearchParams(location.search).has("ww2test")) return;
	ensureStyle();
	if (hideTimer !== null) {
		clearTimeout(hideTimer);
		hideTimer = null;
	}
	document.getElementById(BANNER_ID)?.remove();

	const el = document.createElement("div");
	el.id = BANNER_ID;
	el.textContent = text;
	el.title = "点击关闭";
	const dismiss = () => {
		if (hideTimer !== null) {
			clearTimeout(hideTimer);
			hideTimer = null;
		}
		el.classList.remove("show");
		setTimeout(() => el.remove(), 260);
	};
	el.onclick = dismiss;
	document.body.appendChild(el);
	requestAnimationFrame(() => el.classList.add("show"));
	hideTimer = window.setTimeout(dismiss, durationMs);
}
