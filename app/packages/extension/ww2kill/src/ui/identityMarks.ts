/**
 * 身份局辅助：点击角色卡上的身份牌弹出气泡，手动标记其他角色身份（仅本地显示，不改变真实身份）。
 */

export const IDENTITY_MARK_OPTIONS = [
	{ value: "fan", label: "反贼" },
	{ value: "zhong", label: "忠臣" },
	{ value: "nei", label: "内奸" },
	{ value: "", label: "？" },
] as const;

const POPOVER_ID = "ww2-id-mark-popover";
const STYLE_ID = "ww2-id-mark-popover-style";

let activePlayer: any = null;

function mk<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
	const el = document.createElement(tag);
	if (cls) el.className = cls;
	if (text != null) el.textContent = text;
	return el;
}

function ensureStyleAndListeners(): void {
	if (typeof document === "undefined") return;
	if (!document.getElementById(STYLE_ID)) {
		const style = mk("style");
		style.id = STYLE_ID;
		style.textContent = `
			#${POPOVER_ID} {
				position: fixed !important;
				z-index: 100060 !important;
				transition: none !important;
				display: flex !important;
				align-items: center !important;
				gap: 4px !important;
				padding: 5px 6px !important;
				box-sizing: border-box !important;
				background: rgba(26, 23, 19, .98) !important;
				border: 1px solid #b9945b !important;
				border-radius: 5px !important;
				box-shadow: 0 6px 20px #000c, inset 0 0 0 1px rgba(112, 86, 54, .85) !important;
				font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
				pointer-events: auto !important;
			}
			#${POPOVER_ID} .ww2-id-mark-opt {
				min-width: 38px !important;
				height: 28px !important;
				padding: 0 8px !important;
				margin: 0 !important;
				box-sizing: border-box !important;
				display: inline-flex !important;
				align-items: center !important;
				justify-content: center !important;
				background: rgba(45, 36, 28, .92) !important;
				border: 1px solid rgba(185, 148, 91, .6) !important;
				border-radius: 3px !important;
				color: #e8ecf2 !important;
				font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
				font-size: 13px !important;
				font-weight: 700 !important;
				line-height: 1 !important;
				white-space: nowrap !important;
				cursor: pointer !important;
				text-shadow: none !important;
			}
			#${POPOVER_ID} .ww2-id-mark-opt:hover {
				background: #5a3b29 !important;
				border-color: #f0ca7d !important;
				color: #fff4cf !important;
			}
			#${POPOVER_ID} .ww2-id-mark-opt.active {
				background: #6c4728 !important;
				border-color: #f5dba4 !important;
				color: #f5dba4 !important;
				box-shadow: 0 0 6px rgba(245, 219, 164, .35) !important;
			}
		`;
		document.head.appendChild(style);
	}
	if (!(window as any).__ww2IdMarkDismissInstalled) {
		(window as any).__ww2IdMarkDismissInstalled = true;
		document.addEventListener(
			"pointerdown",
			event => {
				const target = event.target as HTMLElement | null;
				if (target?.closest?.(`#${POPOVER_ID}, .ww2-role-identity.markable`)) return;
				closeIdentityMarkPopover();
			},
			true
		);
		document.addEventListener("keydown", event => {
			if (event.key === "Escape") closeIdentityMarkPopover();
		});
	}
}

export function closeIdentityMarkPopover(): void {
	if (typeof document === "undefined") return;
	document.getElementById(POPOVER_ID)?.remove();
	activePlayer = null;
}

export function openIdentityMarkPopover(anchor: HTMLElement, player: any, onSelect?: () => void): void {
	if (typeof document === "undefined" || !anchor || !player) return;
	ensureStyleAndListeners();
	if (activePlayer === player && document.getElementById(POPOVER_ID)) {
		closeIdentityMarkPopover();
		return;
	}
	closeIdentityMarkPopover();
	activePlayer = player;

	const current = String(player?.storage?.ww2IdentityNote || "");
	const pop = mk("div");
	pop.id = POPOVER_ID;
	pop.setAttribute("role", "menu");
	pop.addEventListener("pointerdown", e => e.stopPropagation());
	pop.addEventListener("click", e => e.stopPropagation());

	for (const opt of IDENTITY_MARK_OPTIONS) {
		const btn = mk("button", "ww2-id-mark-opt", opt.label);
		btn.type = "button";
		btn.dataset.value = opt.value;
		if (current === opt.value || (!current && opt.value === "")) {
			btn.classList.add("active");
		}
		btn.addEventListener("click", event => {
			event.preventDefault();
			event.stopPropagation();
			if (!player.storage) player.storage = {};
			if (opt.value) player.storage.ww2IdentityNote = opt.value;
			else delete player.storage.ww2IdentityNote;
			onSelect?.();
			closeIdentityMarkPopover();
		});
		pop.appendChild(btn);
	}

	pop.style.left = "0px";
	pop.style.top = "0px";
	document.body.appendChild(pop);
	const r = anchor.getBoundingClientRect();
	const pr = pop.getBoundingClientRect();
	let left = r.right + 8;
	if (left + pr.width > window.innerWidth - 8) {
		left = Math.max(8, r.left - pr.width - 8);
	}
	let top = r.top + (r.height - pr.height) / 2;
	if (top + pr.height > window.innerHeight - 8) top = window.innerHeight - pr.height - 8;
	if (top < 8) top = 8;
	const body = document.body;
	const bodyRect = body.getBoundingClientRect();
	const hasTransform = getComputedStyle(body).transform !== "none";
	if (hasTransform && body.offsetWidth > 0 && body.offsetHeight > 0) {
		const scaleX = bodyRect.width / body.offsetWidth;
		const scaleY = bodyRect.height / body.offsetHeight;
		pop.style.left = `${Math.round((left - bodyRect.left) / scaleX)}px`;
		pop.style.top = `${Math.round((top - bodyRect.top) / scaleY)}px`;
	} else {
		pop.style.left = `${Math.round(left)}px`;
		pop.style.top = `${Math.round(top)}px`;
	}
}


