/**
 * 事件日志：把引擎动作转成 `[EVT]` 文本输出，供测试与后续 AI 训练采集。
 *
 * 开关：扩展配置 eventlog（lib.config.ww2kill_eventlog，默认关，改后需刷新）。
 * 输出：console.log("[EVT] …")；测试模式下同时写入 window.__ww2Events。
 */
import { lib, game, get } from "noname";

export interface Ww2EventRecord {
	time: number;
	text: string;
}

declare global {
	interface Window {
		__ww2Events?: Ww2EventRecord[];
		__ww2Record?: {
			start: () => void;
			stop: () => void;
			clear: () => void;
			export: () => Ww2EventRecord[];
		};
	}
}

const enabled = () => !!(lib.config as any).ww2kill_eventlog;

/** 界面滚动日志：即使 eventlog 配置关闭也维护最近事件。 */
const uiEvents: Ww2EventRecord[] = [];
const uiListeners = new Set<(record: Ww2EventRecord) => void>();
const MAX_UI_EVENTS = 500;

export function getUiEventLog(): Ww2EventRecord[] {
	return uiEvents.slice(-MAX_UI_EVENTS);
}

export function subscribeEventLog(listener: (record: Ww2EventRecord) => void): () => void {
	uiListeners.add(listener);
	for (const record of getUiEventLog()) {
		try { listener(record); } catch (e) {}
	}
	return () => uiListeners.delete(listener);
}

function pushUi(text: string): void {
	const record = { time: Date.now(), text };
	uiEvents.push(record);
	if (uiEvents.length > MAX_UI_EVENTS) uiEvents.splice(0, uiEvents.length - MAX_UI_EVENTS);
	for (const listener of uiListeners) {
		try { listener(record); } catch (e) {}
	}
}

function sink(text: string): void {
	try {
		console.log(`[EVT] ${text}`);
	} catch (e) {}
	try {
		if (typeof window !== "undefined" && Array.isArray(window.__ww2Events)) {
			window.__ww2Events.push({ time: Date.now(), text });
		}
	} catch (e) {}
}

/** 去除无名杀日志与翻译中夹带的 HTML 标签（如 <span ...>）并还原实体 */
export function stripLogHtml(text: string): string {
	if (!text) return "";
	if (!/<[a-z/!][^>]*>/i.test(text) && !/&[a-z#0-9]+;/i.test(text)) return text;
	try {
		if (typeof DOMParser !== "undefined") {
			const doc = new DOMParser().parseFromString(text, "text/html");
			return (doc.body?.textContent ?? text).replace(/\u00a0/g, " ");
		}
	} catch (e) {}
	return text.replace(/<[^>]*>/g, "");
}

/** 把任意参数转成可读纯文本 */
function toText(arg: any): string {
	if (arg == null) return "";
	if (typeof arg === "string") {
		const raw = /^#[rygb]/.test(arg) ? (get.translation(arg.slice(2)) || arg.slice(2)) : arg;
		return stripLogHtml(raw);
	}
	if (typeof arg === "number" || typeof arg === "boolean") return String(arg);
	if (typeof arg === "object" && typeof arg.nodeType === "number") {
		// 无名杀中 player / card 对象本身就是 HTMLDivElement（nodeType === 1），不能当普通 DOM 丢弃。
		const itemType = typeof (get as any)?.itemtype === "function" ? (get as any).itemtype(arg) : "";
		if (itemType === "player" || itemType === "card") {
			try {
				return stripLogHtml(get.translation(arg) || "");
			} catch (e) {
				return "";
			}
		}
		return "";
	}
	try {
		return stripLogHtml(get.translation(arg) || String(arg));
	} catch (e) {
		return stripLogHtml(String(arg));
	}
}

export function logEvent(...args: any[]): void {
	if (!enabled()) return;
	const text = args.map(toText).filter(Boolean).join(" ");
	if (text) sink(text);
}

let installed = false;

/**
 * 包装 game.log。某些启动顺序下 content 阶段 game.log 还没有挂上，
 * 因此除了 install 时立即尝试，还会定时补挂。
 */
function wrapGameLog(): void {
	if (typeof game === "undefined" || !game) return;
	const orig = (game as any).log;
	if (typeof orig !== "function" || orig.__ww2Wrapped) return;
	const wrapped = function (this: any, ...args: any[]) {
		try {
			const text = args.map(toText).filter(Boolean).join(" ");
			if (text) {
				pushUi(text);
				if (enabled()) sink(text);
			}
		} catch (e) {}
		return orig.apply(this, args);
	};
	wrapped.__ww2Wrapped = true;
	(game as any).log = wrapped;
}

export function installEventLog(): void {
	if (installed || typeof window === "undefined") return;
	installed = true;

	// 录制 API
	window.__ww2Events = [];
	window.__ww2Record = {
		start() {
			window.__ww2Events = [];
			console.log("[EVT] record start");
		},
		stop() {
			console.log(`[EVT] record stop, ${window.__ww2Events?.length ?? 0} events`);
		},
		clear() {
			window.__ww2Events = [];
		},
		export() {
			return window.__ww2Events ?? [];
		},
	};

	// 包装 game.log：界面日志始终采集；控制台 [EVT] 仍受 eventlog 开关控制。
	wrapGameLog();
	// 某些加载顺序下 game.log 稍后才存在；定时补挂，已挂载时立即返回。
	try {
		if (!(window as any).__ww2LogWrapTimer) {
			(window as any).__ww2LogWrapTimer = setInterval(wrapGameLog, 1000);
		}
	} catch (e) {}
	if (enabled()) console.log("[EVT] 事件日志已启用");
}
