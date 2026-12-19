/**
 * 界面滚动事件日志：显示 game.log 的最近文本，可折叠。
 */
import { subscribeEventLog, getUiEventLog, stripLogHtml } from "../core/eventLog.js";
import { ui } from "noname";

function mk<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
	const el = document.createElement(tag);
	if (cls) el.className = cls;
	if (text != null) el.textContent = text;
	return el;
}

function installStyle(): void {
	if (document.getElementById("ww2-log-style")) return;
	const style = mk("style");
	style.id = "ww2-log-style";
	style.textContent = `
		/* 隐藏无名杀原生牌桌中央滚动日志，统一由右下角「日志」面板查看，避免与提示文字重叠 */
		#arenalog { display: none !important; }
		#ww2-bottom-right-actions { position: fixed; right: 12px; bottom: 52px; z-index: 99990;
			display: flex; align-items: center; gap: 8px; }
		#ww2-log-btn { position: relative;
			height: 34px; min-width: 64px; padding: 0 14px; border: 1px solid #c9a46a;
			border-radius: 5px; background: #5a3b29; color: #f7e7c2; font-size: 15px; line-height: 32px;
			cursor: pointer; box-shadow: 0 3px 10px #0007, inset 0 0 0 1px #2c1c13;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif; box-sizing: border-box; }
		#ww2-log-btn:hover { background: #6e4931; }
		#ww2-log-panel { position: fixed; right: 12px; bottom: 94px; z-index: 99990;
			width: min(420px, 92vw); height: 260px; display: flex; flex-direction: column;
			background: rgba(18,18,18,.94); color: #ddd; border: 1px solid #c9a46a;
			border-radius: 6px; box-shadow: 0 4px 18px #0008; overflow: hidden; box-sizing: border-box; }
		#ww2-log-panel.hidden { display: none; }
		#ww2-log-head { display: flex; align-items: center; gap: 8px; padding: 6px 10px;
			background: #5a3b29; border-bottom: 1px solid #c9a46a; color: #f7e7c2;
			font-size: 14px; font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif;
			position: relative; z-index: 3; flex: 0 0 auto; height: 34px; box-sizing: border-box; }
		#ww2-log-head .title { flex: 1; color: #f7e7c2; }
		#ww2-log-head button { padding: 2px 8px; border: 1px solid #c9a46a; border-radius: 4px;
			background: #462d1f; color: #f7e7c2; font-size: 12px; cursor: pointer; font-family: inherit; }
		#ww2-log-head button:hover { background: #6e4931; }
		#ww2-log-list { flex: 1; overflow-y: auto; padding: 5px 8px; font-size: 12px;
			line-height: 1.45; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
		#ww2-log-list .line { padding: 1px 0; border-bottom: 1px solid #ffffff08; word-break: break-word; }
		#ww2-log-list .time { color: #777; margin-right: 4px; }
		#ww2-log-empty { color: #777; font-size: 12px; padding: 6px 2px; }
		@media (max-width: 700px) {
			#ww2-bottom-right-actions { right: 12px; bottom: 44px; gap: 6px; }
			#ww2-log-btn { height: 28px; min-width: 50px; padding: 0 8px; font-size: 12px; line-height: 26px; }
			#ww2-log-panel { bottom: 78px !important; }
		}
	`;
	document.head.appendChild(style);
}

export function ensureBottomRightActionDock(): HTMLElement {
	let dock = document.getElementById("ww2-bottom-right-actions");
	if (!dock) {
		dock = mk("div");
		dock.id = "ww2-bottom-right-actions";
		document.body.appendChild(dock);
	}
	return dock;
}

export function installEventLogPanel(): void {
	if (typeof document === "undefined" || document.getElementById("ww2-log-btn")) return;
	installStyle();

	const btn = mk("button", "", "日志");
	btn.id = "ww2-log-btn";
	btn.title = "显示 / 隐藏对局日志";

	const panel = mk("div", "hidden");
	panel.id = "ww2-log-panel";
	// 固定高度 + flex 列，否则内容会把面板撑到几千像素，滚动条不会出现。
	panel.style.cssText =
		"position:fixed;right:12px;bottom:94px;z-index:99990;width:min(420px,92vw);height:260px;" +
		"display:none;flex-direction:column;overflow:hidden;box-sizing:border-box;" +
		"background:rgba(18,18,18,.94);color:#ddd;border:1px solid #c9a46a;border-radius:6px;" +
		"box-shadow:0 4px 18px #0008;";
	const head = mk("div");
	head.id = "ww2-log-head";
	head.style.cssText = "display:flex;align-items:center;gap:8px;padding:6px 10px;background:#5a3b29;border-bottom:1px solid #c9a46a;color:#f7e7c2;font-size:14px;position:relative;z-index:3;flex:0 0 auto;height:34px;box-sizing:border-box;";
	const title = mk("span", "title", "对局日志");
	const clear = mk("button", "", "清空");
	const close = mk("button", "", "关闭");
	head.append(title, clear, close);
	const list = mk("div");
	list.id = "ww2-log-list";
	list.style.cssText = "flex:1 1 0;min-height:0;height:auto;max-height:none;overflow-y:scroll;overflow-x:hidden;padding:5px 8px;font-size:12px;line-height:1.45;color:#ddd;position:relative;z-index:1;";
	const empty = mk("div", "ww2-log-empty", "暂无日志");
	empty.id = "ww2-log-empty";
	empty.style.cssText = "display:block;color:#777;font-size:12px;padding:6px 2px;";
	list.appendChild(empty);
	panel.append(head, list);

	let open = false;
	const setOpen = (v: boolean) => {
		open = v;
		panel.classList.toggle("hidden", !open);
		panel.style.display = open ? "flex" : "none";
		btn.textContent = open ? "收起日志" : "日志";
		if (open) {
			window.dispatchEvent(new CustomEvent("ww2-bottom-panel-open", { detail: { panel: "log" } }));
		}
	};
	window.addEventListener("ww2-bottom-panel-open", (e: Event) => {
		const detail = (e as CustomEvent)?.detail;
		if (detail?.panel && detail.panel !== "log" && open) setOpen(false);
	});
	btn.onclick = e => {
		e.stopPropagation();
		setOpen(!open);
	};
	close.onclick = e => {
		e.stopPropagation();
		setOpen(false);
	};
	clear.onclick = e => {
		e.stopPropagation();
		list.textContent = "";
		list.appendChild(empty);
	};

	const append = (record: { time: number; text: string }) => {
		const cleanText = stripLogHtml(record.text).trim();
		if (!cleanText) return;
		if (empty.parentNode) empty.remove();
		const line = mk("div", "ww2-log-line");
		line.style.cssText = "display:block;position:static;padding:1px 0;border-bottom:1px solid #ffffff08;word-break:break-word;color:#ddd;";
		const time = mk("span", "ww2-log-time", new Date(record.time).toLocaleTimeString());
		time.style.cssText = "color:#777;margin-right:4px;";
		line.append(time, document.createTextNode(cleanText));
		list.appendChild(line);
		while (list.childElementCount > 500) list.firstElementChild?.remove();
	};
	subscribeEventLog(append);

	// 双保险：如果 game.log 包装被其他扩展覆盖，直接读取无名杀自己的 #arenalog。
	let fallbackDone = false;
	const fallbackTimer = setInterval(() => {
		if (fallbackDone || getUiEventLog().length > 0) return;
		const arenaLog: any = (ui as any).arenalog || document.getElementById("arenalog");
		if (!arenaLog) return;
		const lines = Array.from(arenaLog.childNodes || [])
			.map((n: any) => (n.textContent || "").trim())
			.filter(Boolean);
		if (!lines.length) return;
		fallbackDone = true;
		clearInterval(fallbackTimer);
		for (const text of lines.slice(-120)) append({ time: Date.now(), text });
	}, 1000);
	window.setTimeout(() => clearInterval(fallbackTimer), 30000);

	const dock = ensureBottomRightActionDock();
	dock.appendChild(btn);
	document.body.appendChild(panel);
}
