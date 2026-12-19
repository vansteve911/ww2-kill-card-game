/**
 * 联机等待房顶部控制条：展示房间码、邀请链接、当前人数，以及房主的「开始游戏 / 解散房间」按钮。
 */
import { lib, game, ui, _status } from "noname";

const BAR_ID = "ww2-waiting-room-bar";
const STYLE_ID = "ww2-waiting-room-style";
let refreshTimer: number | null = null;

function ensureStyle(): void {
	if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
	const style = document.createElement("style");
	style.id = STYLE_ID;
	style.textContent = `
		#${BAR_ID} {
			position: fixed; top: 12px; left: 50%; transform: translateX(-50%);
			z-index: 100020; display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
			background: rgba(24, 19, 14, 0.94); color: #f4e6c8;
			border: 1px solid #8a6c3e; border-radius: 10px;
			padding: 8px 14px; font-size: 14px; box-shadow: 0 6px 20px rgba(0, 0, 0, 0.55);
			max-width: 94vw; box-sizing: border-box;
		}
		#${BAR_ID} * { position: static !important; box-sizing: border-box; }
		#${BAR_ID} .ww2-wr-code {
			font-weight: 700; color: #ffd670; letter-spacing: 0.08em;
			background: rgba(255, 214, 112, 0.12); padding: 2px 8px; border-radius: 5px;
		}
		#${BAR_ID} .ww2-wr-count { color: #d5c5a7; font-size: 13px; }
		#${BAR_ID} button {
			padding: 5px 12px; border-radius: 6px; border: 1px solid #7c633b;
			background: #2f2419; color: #f6e7c8; cursor: pointer; font-size: 13px; font-weight: 600;
		}
		#${BAR_ID} button.primary { background: #8a2f27; border-color: #c75b4e; color: #fff6e5; }
		#${BAR_ID} button:hover { filter: brightness(1.12); }
	`;
	document.head.appendChild(style);
}

export function unmountWaitingRoomBar(): void {
	if (refreshTimer !== null) {
		clearInterval(refreshTimer);
		refreshTimer = null;
	}
	if (typeof document !== "undefined") {
		document.getElementById(BAR_ID)?.remove();
	}
	try {
		for (const key of ["connectStartButton", "connectStartBar", "connectShareButton"]) {
			const el = (ui as any)[key];
			if (!el) continue;
			if (typeof el.delete === "function") el.delete();
			else if (typeof el.remove === "function") el.remove();
			delete (ui as any)[key];
		}
	} catch {}
}

export function mountWaitingRoomBar(opts: { roomId?: string; isHost: boolean; modeLabel?: string }): void {
	if (typeof document === "undefined") return;
	ensureStyle();
	unmountWaitingRoomBar();

	const roomId = opts.roomId || String((game as any).roomId || "");
	const bar = document.createElement("div");
	bar.id = BAR_ID;

	const title = document.createElement("span");
	title.textContent = opts.modeLabel ? `联机等待房 · ${opts.modeLabel}` : "联机等待房";
	bar.appendChild(title);

	if (roomId) {
		const code = document.createElement("span");
		code.className = "ww2-wr-code";
		code.textContent = roomId;
		bar.appendChild(code);
	}

	const countEl = document.createElement("span");
	countEl.className = "ww2-wr-count";
	bar.appendChild(countEl);

	const updateCount = () => {
		const total = Number((lib as any).configOL?.number || 6);
		if (opts.isHost) {
			const clients = Array.isArray((lib as any).node?.clients) ? (lib as any).node.clients : [];
			const humans = 1 + clients.length;
			countEl.textContent = `人类 ${humans}/${total}（空位由 AI 补足）`;
		} else {
			const cps = Array.isArray((game as any).connectPlayers) ? (game as any).connectPlayers : [];
			const joined = cps.filter((p: any) => p && p.playerid).length;
			countEl.textContent = joined > 0 ? `已入座 ${joined}/${total}，等待房主开始…` : "等待房主开始游戏…";
		}
	};
	updateCount();
	refreshTimer = window.setInterval(() => {
		if (!document.getElementById(BAR_ID)) {
			unmountWaitingRoomBar();
			return;
		}
		if (opts.isHost && !(_status as any).waitingForPlayer) {
			unmountWaitingRoomBar();
			return;
		}
		updateCount();
	}, 400);

	if (roomId) {
		const copyBtn = document.createElement("button");
		copyBtn.type = "button";
		copyBtn.textContent = "复制邀请链接";
		copyBtn.onclick = async () => {
			const url = `${location.origin}${location.pathname}?room=${encodeURIComponent(roomId)}`;
			try {
				await navigator.clipboard.writeText(url);
				copyBtn.textContent = "已复制";
				setTimeout(() => (copyBtn.textContent = "复制邀请链接"), 1500);
			} catch {
				copyBtn.textContent = roomId;
			}
		};
		bar.appendChild(copyBtn);
	}

	if (opts.isHost) {
		const startBtn = document.createElement("button");
		startBtn.type = "button";
		startBtn.className = "primary";
		startBtn.id = "ww2-wr-start";
		startBtn.textContent = "开始游戏";
		startBtn.onclick = () => {
			if (!(_status as any).waitingForPlayer) return;
			startBtn.disabled = true;
			startBtn.textContent = "正在开局…";
			unmountWaitingRoomBar();
			try {
				game.resume();
			} catch (e) {
				console.error("[二战杀] 房主开局失败", e);
			}
		};
		bar.appendChild(startBtn);

		const closeBtn = document.createElement("button");
		closeBtn.type = "button";
		closeBtn.textContent = "解散房间";
		closeBtn.onclick = () => {
			unmountWaitingRoomBar();
			try {
				(_status as any).reloading = true;
				window.onbeforeunload = null;
				(game as any).send("server", "closeRoom");
			} catch {}
			try {
				(game as any).ws?.close?.();
			} catch {}
			location.href = `${location.origin}${location.pathname}`;
		};
		bar.appendChild(closeBtn);
	} else {
		const leaveBtn = document.createElement("button");
		leaveBtn.type = "button";
		leaveBtn.textContent = "离开房间";
		leaveBtn.onclick = () => {
			unmountWaitingRoomBar();
			try {
				(_status as any).reloading = true;
				window.onbeforeunload = null;
				(game as any).ws?.close?.();
			} catch {}
			location.href = `${location.origin}${location.pathname}`;
		};
		bar.appendChild(leaveBtn);
	}

	document.body.appendChild(bar);
}
