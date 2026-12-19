/**
 * 移动端（尤其是 iOS，系统未预装宋体）宋体兜底：
 * - 自托管开源思源宋体子集（extension/ww2kill/font/ww2-songti.woff2，覆盖全项目文字 + GB2312 一级常用字）；
 * - 字体栈按 `"Songti SC", "STSong", "SimSun", "WW2Songti", serif` 声明：
 *   macOS / Windows 优先命中系统本地宋体，0 额外下载；
 *   iOS / 无宋体 Android 自动下载并走内容哈希永久缓存。
 */
const STYLE_ID = "ww2-songti-font-style";
const FONT_REL = "extension/ww2kill/font/ww2-songti.woff2";

export function installSongtiFont(): void {
	if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
	const hashMap = (window as any).__WW2_HASH_MAP__ as Record<string, string> | undefined;
	const hash = hashMap?.[FONT_REL];
	const url = hash ? `${FONT_REL}?v=${hash}` : FONT_REL;
	const style = document.createElement("style");
	style.id = STYLE_ID;
	style.textContent = `
		@font-face {
			font-family: "WW2Songti";
			src: url("${url}") format("woff2");
			font-weight: 400;
			font-style: normal;
			font-display: swap;
		}
	`;
	document.head.appendChild(style);
}
