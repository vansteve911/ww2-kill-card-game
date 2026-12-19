/**
 * 多人联机聊天按钮与弹框：位于右下角“日志”按钮左侧，样式与“对局日志”保持一致。
 * 复用无名杀原生联机聊天通道（game.send("chat", ...) / player.chat(...) / lib.chatHistory），
 * 记录联机玩家发送的所有消息。
 */
import { lib, game, get, _status } from "noname";
import { stripLogHtml } from "../core/eventLog.js";
import { ensureBottomRightActionDock } from "./eventLogPanel.js";

function mk<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
	const el = document.createElement(tag);
	if (cls) el.className = cls;
	if (text != null) el.textContent = text;
	return el;
}

function isOnlineSession(): boolean {
	return !!((_status as any).connectMode || (game as any).online || (game as any).onlineroom);
}

function isChatVisible(): boolean {
	if (typeof document === "undefined") return false;
	if (document.getElementById("ww2-landing")) return false;
	return isOnlineSession();
}

function resolveSelfPlayer(): any {
	const g: any = game;
	if (g.me) return g.me;
	if (Array.isArray(g.connectPlayers)) {
		if (g.online) {
			return g.connectPlayers.find((p: any) => p && p.playerid == g.onlineID) || null;
		}
		return g.connectPlayers[0] || null;
	}
	return null;
}

function formatSender(raw: unknown): string {
	let s = stripLogHtml(String(raw ?? "")).trim();
	s = s.replace(/\[(?:undefined|null)\]/g, "").trim();
	if (!s || s === "undefined" || s === "null") return "玩家";
	return s;
}

function installStyle(): void {
	if (document.getElementById("ww2-chat-style")) return;
	const style = mk("style");
	style.id = "ww2-chat-style";
	style.textContent = `
		#ww2-chat-btn { position: relative; display: none; align-items: center; justify-content: center; gap: 4px;
			height: 34px; min-width: 64px; padding: 0 14px; border: 1px solid #c9a46a;
			border-radius: 5px; background: #5a3b29; color: #f7e7c2; font-size: 15px; line-height: 32px;
			cursor: pointer; box-shadow: 0 3px 10px #0007, inset 0 0 0 1px #2c1c13;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif; box-sizing: border-box; }
		#ww2-chat-btn.show { display: inline-flex; }
		#ww2-chat-btn:hover { background: #6e4931; }
		#ww2-chat-badge { display: none; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px;
			background: #b8332a; color: #fff6e5; font-size: 11px; line-height: 16px; text-align: center;
			font-family: system-ui, sans-serif; box-sizing: border-box; }
		#ww2-chat-badge.show { display: inline-block; }
		#ww2-chat-panel { position: fixed; right: 12px; bottom: 94px; z-index: 99990;
			width: min(420px, 92vw); height: 260px; display: none; flex-direction: column;
			background: rgba(18,18,18,.94); color: #ddd; border: 1px solid #c9a46a;
			border-radius: 6px; box-shadow: 0 4px 18px #0008; overflow: hidden; box-sizing: border-box; }
		#ww2-chat-panel.hidden { display: none; }
		#ww2-chat-head { position: relative !important; display: flex; align-items: center; gap: 8px; padding: 6px 10px;
			background: #5a3b29; border-bottom: 1px solid #c9a46a; color: #f7e7c2;
			font-size: 14px; font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif;
			z-index: 3; flex: 0 0 auto; height: 34px; box-sizing: border-box; }
		#ww2-chat-head .title { position: static !important; flex: 1; color: #f7e7c2; }
		#ww2-chat-head button { position: static !important; padding: 2px 8px; border: 1px solid #c9a46a; border-radius: 4px;
			background: #462d1f; color: #f7e7c2; font-size: 12px; cursor: pointer; font-family: inherit; }
		#ww2-chat-head button:hover { background: #6e4931; }
		#ww2-chat-list { position: relative !important; flex: 1 1 0; min-height: 0; height: auto; max-height: none;
			overflow-y: scroll; overflow-x: hidden; padding: 6px 8px; font-size: 12px; line-height: 1.5; color: #ddd;
			font-family: ui-monospace, SFMono-Regular, Menlo, monospace; box-sizing: border-box; z-index: 1; }
		#ww2-chat-list .ww2-chat-line { position: static !important; display: block; padding: 2px 0;
			border-bottom: 1px solid #ffffff08; word-break: break-word; color: #e6dfd3; }
		#ww2-chat-list .ww2-chat-time { position: static !important; color: #777; margin-right: 4px; }
		#ww2-chat-list .ww2-chat-sender { position: static !important; color: #e6c27a; font-weight: 600; margin-right: 4px; }
		#ww2-chat-empty { position: static !important; display: block; color: #777; font-size: 12px; padding: 6px 2px; }
		#ww2-chat-form { position: relative !important; display: flex; align-items: center; gap: 6px; padding: 6px 8px;
			border-top: 1px solid #6b5234; background: rgba(28, 22, 17, 0.96); flex: 0 0 auto; box-sizing: border-box; z-index: 2; }
		#ww2-chat-input { position: static !important; flex: 1; min-width: 0; height: 28px; padding: 0 8px; border: 1px solid #8b6b42;
			border-radius: 4px; background: #14110e; color: #f4e6c8; font-size: 13px; outline: none; box-sizing: border-box; }
		#ww2-chat-input:focus { border-color: #d4b072; }
		#ww2-chat-send { position: static !important; height: 28px; padding: 0 12px; border: 1px solid #c9a46a; border-radius: 4px;
			background: #5a3b29; color: #f7e7c2; font-size: 13px; cursor: pointer;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif; box-sizing: border-box; }
		#ww2-chat-send:hover { background: #6e4931; }
		@media (max-width: 700px) {
			#ww2-chat-btn { height: 28px; min-width: 50px; padding: 0 8px; font-size: 12px; line-height: 26px; }
			#ww2-chat-panel { bottom: 78px !important; }
		}
	`;
	document.head.appendChild(style);
}

export function installChatPanel(): void {
	if (typeof document === "undefined" || document.getElementById("ww2-chat-btn")) return;
	installStyle();

	const btn = mk("button") as HTMLButtonElement;
	btn.id = "ww2-chat-btn";
	btn.type = "button";
	btn.title = "显示 / 隐藏联机聊天";
	const btnLabel = mk("span", "", "聊天");
	const badge = mk("span", "", "");
	badge.id = "ww2-chat-badge";
	btn.append(btnLabel, badge);

	const panel = mk("div", "hidden");
	panel.id = "ww2-chat-panel";
	panel.style.cssText =
		"position:fixed;right:12px;bottom:94px;z-index:99990;width:min(420px,92vw);height:260px;" +
		"display:none;flex-direction:column;overflow:hidden;box-sizing:border-box;" +
		"background:rgba(18,18,18,.94);color:#ddd;border:1px solid #c9a46a;border-radius:6px;" +
		"box-shadow:0 4px 18px #0008;";

	const head = mk("div");
	head.id = "ww2-chat-head";
	head.style.cssText =
		"display:flex;align-items:center;gap:8px;padding:6px 10px;background:#5a3b29;" +
		"border-bottom:1px solid #c9a46a;color:#f7e7c2;font-size:14px;position:relative;z-index:3;flex:0 0 auto;height:34px;box-sizing:border-box;";
	const title = mk("span", "title", "联机聊天");
	const clearBtn = mk("button", "", "清空") as HTMLButtonElement;
	clearBtn.type = "button";
	const closeBtn = mk("button", "", "关闭") as HTMLButtonElement;
	closeBtn.type = "button";
	head.append(title, clearBtn, closeBtn);

	const list = mk("div");
	list.id = "ww2-chat-list";
	const empty = mk("div", "", "暂无聊天记录");
	empty.id = "ww2-chat-empty";
	list.appendChild(empty);

	const form = mk("form") as HTMLFormElement;
	form.id = "ww2-chat-form";
	const input = mk("input") as HTMLInputElement;
	input.id = "ww2-chat-input";
	input.type = "text";
	input.maxLength = 200;
	input.placeholder = "输入聊天内容，按回车发送…";
	input.autocomplete = "off";
	const sendBtn = mk("button", "", "发送") as HTMLButtonElement;
	sendBtn.id = "ww2-chat-send";
	sendBtn.type = "submit";
	form.append(input, sendBtn);

	panel.append(head, list, form);

	// 阻断输入/点击冒泡，避免聊天打字触发无名杀快捷键或牌桌点击。
	for (const evt of ["click", "mousedown", "pointerdown", "keydown", "keypress", "keyup"] as const) {
		panel.addEventListener(evt, e => e.stopPropagation());
	}

	let open = false;
	let unread = 0;
	let renderedCount = 0;

	const updateBadge = () => {
		if (unread > 0 && !open) {
			badge.textContent = unread > 99 ? "99+" : String(unread);
			badge.classList.add("show");
		} else {
			badge.textContent = "";
			badge.classList.remove("show");
		}
	};

	const appendEntry = (info: [unknown, unknown], countAsUnread: boolean) => {
		const sender = formatSender(info?.[0]);
		const message = stripLogHtml(String(info?.[1] ?? "")).trim();
		if (!message) return;
		if (empty.parentNode) empty.remove();
		const line = mk("div", "ww2-chat-line");
		const timeEl = mk("span", "ww2-chat-time", new Date().toLocaleTimeString());
		const senderEl = mk("span", "ww2-chat-sender", `${sender}:`);
		line.append(timeEl, senderEl, document.createTextNode(message));
		list.appendChild(line);
		while (list.childElementCount > 300) list.firstElementChild?.remove();
		if (open) {
			list.scrollTop = list.scrollHeight;
		} else if (countAsUnread) {
			unread++;
			updateBadge();
		}
	};

	const syncFromHistory = (countAsUnread = true) => {
		const history = Array.isArray((lib as any).chatHistory) ? (lib as any).chatHistory : [];
		if (renderedCount > history.length) renderedCount = history.length;
		while (renderedCount < history.length) {
			appendEntry(history[renderedCount], countAsUnread);
			renderedCount++;
		}
	};

	const registerHook = () => {
		const hook: any = () => syncFromHistory(true);
		hook._origin = panel;
		(_status as any).addChatEntry = hook;
	};

	const setOpen = (v: boolean) => {
		open = v;
		panel.classList.toggle("hidden", !open);
		panel.style.display = open ? "flex" : "none";
		btnLabel.textContent = open ? "收起聊天" : "聊天";
		if (open) {
			unread = 0;
			updateBadge();
			syncFromHistory(false);
			list.scrollTop = list.scrollHeight;
			window.dispatchEvent(new CustomEvent("ww2-bottom-panel-open", { detail: { panel: "chat" } }));
			window.setTimeout(() => input.focus(), 0);
		}
	};

	window.addEventListener("ww2-bottom-panel-open", (e: Event) => {
		const detail = (e as CustomEvent)?.detail;
		if (detail?.panel && detail.panel !== "chat" && open) setOpen(false);
	});

	btn.onclick = e => {
		e.stopPropagation();
		setOpen(!open);
	};
	closeBtn.onclick = e => {
		e.stopPropagation();
		setOpen(false);
	};
	clearBtn.onclick = e => {
		e.stopPropagation();
		list.textContent = "";
		list.appendChild(empty);
	};

	const sendMessage = () => {
		const text = input.value.trim();
		if (!text) return;
		const player = resolveSelfPlayer();
		if (!player) return;
		if ((get as any).is?.banWords?.(text)) {
			if (typeof player.say === "function") player.say(text);
		} else if ((game as any).online) {
			const senderId = (game as any).onlineID || player.playerid;
			(game as any).send("chat", senderId, text);
		} else if (typeof player.chat === "function") {
			player.chat(text);
		} else if (typeof player.say === "function") {
			player.say(text);
		}
		input.value = "";
		syncFromHistory(false);
		input.focus();
	};

	form.onsubmit = e => {
		e.preventDefault();
		e.stopPropagation();
		sendMessage();
	};

	const dock = ensureBottomRightActionDock();
	const logBtn = document.getElementById("ww2-log-btn");
	if (logBtn && logBtn.parentNode === dock) {
		dock.insertBefore(btn, logBtn);
	} else {
		dock.prepend(btn);
	}
	document.body.appendChild(panel);

	registerHook();
	syncFromHistory(false);

	const refresh = () => {
		const visible = isChatVisible();
		btn.classList.toggle("show", visible);
		if (!visible && open) setOpen(false);
		if (visible) {
			if (!(_status as any).addChatEntry || (_status as any).addChatEntry._origin !== panel) {
				registerHook();
			}
			syncFromHistory(true);
		}
	};
	refresh();
	window.setInterval(refresh, 500);
}
