/**
 * 卡牌详情图 overlay。
 *
 * 详情图是 assets/cards/detail/ 的 1086×1448 PNG，
 * 构建时由 viteStaticCopy 复制到 image/card-detail/。
 * 旧的文字 modal 保留作为图片加载失败时的回退。
 */
import { lib, get } from "noname";

const DETAIL_FILES: Record<string, string> = {
	sha: "basic_sha.png",
	shan: "basic_shan.png",
	tao: "basic_tao.png",
	jiu: "basic_jiu.png",

	juedou: "trick_juedou.png",
	shunshou: "trick_shunshou.png",
	huogong: "trick_huogong.png",
	taoyuan: "trick_taoyuan.png",
	nanman: "trick_nanman.png",
	wanjian: "trick_wanjian.png",
	lebu: "delay_lebu.png",
	guohe: "trick_guohe.png",
	wuzhong: "trick_wuzhong.png",
	wuxie: "trick_wuxie.png",
	wugu: "trick_wugu.png",
	bingliang: "delay_bingliang.png",
	shandian: "trick_shandian.png",
	jiedao: "trick_jiedao.png",

	bagua: "equip_bagua.png",
	baiyin: "equip_baiyin.png",
	chitu: "equip_chitu.png",
	cixiong: "equip_cixiong.png",
	dawan: "equip_dawan.png",
	dilu: "equip_dilu.png",
	fangtian: "equip_fangtian.png",
	guanshi: "equip_guanshi.png",
	guding: "equip_guding.png",
	hanbing: "equip_hanbing.png",
	hualiu: "equip_huailiu.png",
	huailiu: "equip_huailiu.png",
	jueying: "equip_jueying.png",
	qilin: "equip_qilin.png",
	qinggang: "equip_qinggang.png",
	qinglong: "equip_qinglong.png",
	renwang: "equip_renwang.png",
	tengjia: "equip_tengjia.png",
	zhangba: "equip_zhangba.png",
	zhuahuang: "equip_zhuahuangfeidian.png",
	zhuahuangfeidian: "equip_zhuahuangfeidian.png",
	zhuge: "equip_zhuge.png",
	zhuque: "equip_zhuque.png",
	zixin: "equip_zixing.png",
	zixing: "equip_zixing.png",
};

let installed = false;

function detailUrl(id: string): string | null {
	const file = DETAIL_FILES[id];
	if (!file) return null;
	const base = typeof (lib as any).assetURL === "string" ? (lib as any).assetURL : "";
	return `${base}extension/ww2kill/image/card-detail/${file}`;
}

function detailWebpUrl(pngUrl: string): string {
	return pngUrl.replace(/\.png$/i, ".webp");
}

function assetUrl(path: string): string {
	const base = typeof (lib as any).assetURL === "string" ? (lib as any).assetURL : "";
	return `${base}${path}`;
}

function installStyle(): void {
	if (document.getElementById("ww2-detail-style")) return;
	const style = document.createElement("style");
	style.id = "ww2-detail-style";
	style.textContent = `
		#ww2-detail-modal {
			position: fixed;
			inset: 0;
			z-index: 100010;
			display: flex;
			align-items: center;
			justify-content: center;
			padding: 14px;
			box-sizing: border-box;
			background: rgba(0, 0, 0, .76);
			-webkit-tap-highlight-color: transparent;
		}
		#ww2-detail-modal.is-zoomed {
			display: block;
			overflow: auto;
			-webkit-overflow-scrolling: touch;
			overscroll-behavior: contain;
			text-align: center;
		}
		#ww2-detail-modal img {
			display: block;
			width: auto;
			height: auto;
			max-width: min(720px, 94vw);
			max-height: 88vh;
			object-fit: contain;
			border: 2px solid #8d7448;
			box-shadow: 0 10px 40px rgba(0, 0, 0, .7);
			background: #171914;
			cursor: zoom-in;
		}
		#ww2-detail-modal.is-zoomed img {
			display: inline-block;
			max-width: none !important;
			max-height: none !important;
			width: auto !important;
			height: calc((100vh - 8px) * 2) !important;
			margin: 4px auto;
			cursor: zoom-out;
		}
		/* 与档案馆关闭按钮（btn-close.png）样式完全一致 */
		#ww2-detail-modal .ww2-detail-close {
			position: fixed !important;
			top: max(14px, env(safe-area-inset-top)) !important;
			right: max(16px, env(safe-area-inset-right)) !important;
			z-index: 100011 !important;
			width: clamp(36px, 4.5vh, 46px) !important;
			height: clamp(36px, 4.5vh, 46px) !important;
			padding: 0 !important;
			margin: 0 !important;
			border: 0 !important;
			border-radius: 50% !important;
			background: url("${assetUrl("extension/ww2kill/image/ui/btn-close.png")}") center / 100% 100% no-repeat !important;
			background-color: transparent !important;
			box-shadow: none !important;
			cursor: pointer;
			filter: drop-shadow(0 2px 6px rgba(0, 0, 0, .75));
			transition: filter .15s ease, transform .12s ease;
		}
		#ww2-detail-modal .ww2-detail-close:hover {
			filter: brightness(1.18) drop-shadow(0 0 10px rgba(255, 200, 120, .6));
		}
		#ww2-detail-modal .ww2-detail-close:active {
			transform: scale(.93) !important;
		}
		@media (max-width: 600px) {
			#ww2-detail-modal { padding: 8px; }
			#ww2-detail-modal img { max-width: 96vw; max-height: 86vh; }
		}
		@media (max-width: 1000px), (max-height: 620px) {
			#ww2-detail-modal { padding: 4px; }
			#ww2-detail-modal img { max-width: 100vw; max-height: calc(100vh - 8px); }
		}
	`;
	document.head.appendChild(style);
}

export function closeCardDetail(): void {
	document.getElementById("ww2-detail-modal")?.remove();
}

/**
 * 打开详情图。
 * 返回 true 表示已处理；返回 false 表示没有映射，调用方可以走旧文字 modal。
 * onError 在图片加载失败时调用，用于回退。
 */
export function showCardDetail(id: string, onError?: () => void): boolean {
	if (typeof document === "undefined") return false;
	const url = detailUrl(id);
	if (!url) return false;

	installStyle();
	closeCardDetail();

	const modal = document.createElement("div");
	modal.id = "ww2-detail-modal";
	modal.setAttribute("role", "dialog");
	modal.setAttribute("aria-modal", "true");
	modal.setAttribute("aria-label", `${get.translation(id) || id} 卡牌详情`);

	const img = document.createElement("img");
	img.alt = `${get.translation(id) || id} 卡牌详情`;
	img.decoding = "async";
	const webpUrl = detailWebpUrl(url);
	let triedFallback = webpUrl === url;
	img.src = webpUrl;
	img.addEventListener("error", () => {
		if (!triedFallback) {
			triedFallback = true;
			img.src = url;
			return;
		}
		closeCardDetail();
		onError?.();
	});

	img.title = "点击放大 / 缩小";
	img.addEventListener("click", event => {
		event.stopPropagation();
		const zoomed = modal.classList.toggle("is-zoomed");
		if (zoomed) {
			modal.scrollTop = 0;
			modal.scrollLeft = Math.max(0, (modal.scrollWidth - modal.clientWidth) / 2);
		}
	});

	const close = document.createElement("button");
	close.type = "button";
	close.className = "ww2-detail-close";
	close.title = "关闭";
	close.setAttribute("aria-label", "关闭卡牌详情");
	close.addEventListener("click", closeCardDetail);

	modal.appendChild(img);
	modal.appendChild(close);
	modal.addEventListener("click", event => {
		const target = event.target as HTMLElement | null;
		if (!target || !target.closest("img, .ww2-detail-close")) {
			closeCardDetail();
		}
	});
	document.body.appendChild(modal);
	return true;
}

export function installCardDetail(): void {
	if (installed || typeof document === "undefined") return;
	installed = true;
	installStyle();
	document.addEventListener("keydown", event => {
		if (event.key === "Escape") closeCardDetail();
	});
}
