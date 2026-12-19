/**
 * 无头运行时验证脚本（Playwright headless-shell + CDP）。
 *
 * 用途：在无浏览器交互的情况下，验证无名杀能否启动、扩展是否加载、自定义模式是否注册。
 *
 * 运行：cd app && node scripts/ww2-headless-check.mjs
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

const require = createRequire(path.join(process.cwd(), "apps/core/package.json"));
const WebSocket = require("ws");

const HS =
	process.env.WW2_HEADLESS_SHELL ||
	path.join(os.homedir(), "Library/Caches/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell-mac-arm64/chrome-headless-shell");
const GAME_URL = process.env.WW2_URL || "http://127.0.0.1:8081/";
const PORT = 9333 + Math.floor(Math.random() * 500);
const userDataDir = `/tmp/ww2-hs-${Date.now()}`;

const sleep = ms => new Promise(r => setTimeout(r, ms));

function base64obj(s) {
	return Buffer.from(s).toString("base64");
}

async function waitForJson(url, tries = 60) {
	for (let i = 0; i < tries; i++) {
		try {
			const res = await fetch(url);
			if (res.ok) return await res.json();
		} catch {
			/* ignore */
		}
		await sleep(250);
	}
	throw new Error(`timeout waiting for ${url}`);
}

async function main() {
	const chrome = spawn(
		HS,
		["--no-sandbox", "--disable-gpu", "--disable-crash-reporter", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDataDir}`, "about:blank"],
		{ stdio: ["ignore", "ignore", "pipe"] }
	);
	chrome.stderr.on("data", () => {});

	let ws;
	let msgId = 0;
	const pending = new Map();
	const consoleErrors = [];
	const exceptions = [];
	const consoleMsgs = [];

	function send(method, params = {}, sessionId) {
		const id = ++msgId;
		return new Promise((resolve, reject) => {
			pending.set(id, { resolve, reject });
			ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
		});
	}

	try {
		await waitForJson(`http://127.0.0.1:${PORT}/json/version`);

		// 复用启动时的 about:blank 页面目标
		const list = await waitForJson(`http://127.0.0.1:${PORT}/json/list`);
		const target = list.find(t => t.type === "page");
		if (!target) throw new Error("no page target");
		ws = new WebSocket(target.webSocketDebuggerUrl, { perMessageDeflate: false });

		await new Promise((resolve, reject) => {
			ws.on("open", resolve);
			ws.on("error", reject);
		});

		ws.on("message", raw => {
			let msg;
			try {
				msg = JSON.parse(raw.toString());
			} catch {
				return;
			}
			if (msg.id && pending.has(msg.id)) {
				const { resolve, reject } = pending.get(msg.id);
				pending.delete(msg.id);
				if (msg.error) reject(new Error(JSON.stringify(msg.error)));
				else resolve(msg.result);
				return;
			}
			switch (msg.method) {
				case "Page.javascriptDialogOpening":
					consoleMsgs.push(`[dialog:${msg.params.type}] ${String(msg.params.message).slice(0, 200)}`);
					send("Page.handleJavaScriptDialog", { accept: true }).catch(() => {});
					break;
				case "Runtime.exceptionThrown":
					exceptions.push(msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || "unknown exception");
					break;
				case "Runtime.consoleAPICalled": {
					const text = (msg.params.args || []).map(a => a.value ?? a.description ?? "").join(" ");
					consoleMsgs.push(`[${msg.params.type}] ${text}`.slice(0, 400));
					if (msg.params.type === "error") consoleErrors.push(text);
					break;
				}
			}
		});

		await send("Page.enable");
		await send("Runtime.enable");

		console.log("→ navigate", GAME_URL);
		await send("Page.navigate", { url: GAME_URL });
		await sleep(9000);

		async function evaluate(expression) {
			const res = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
			if (res.exceptionDetails) throw new Error(JSON.stringify(res.exceptionDetails));
			return res.result?.value;
		}

		const state1 = await evaluate(`(async () => {
			const m = await import("/noname.js");
			return {
				title: document.title,
				hasGame: !!m.game,
				chars: Object.keys(m.lib.character || {}).length,
				modes: Object.keys(m.lib.mode || {}),
				extEnabled: !!m.lib.config.extension_ww2kill_enable,
				extLoaded: !!(m.lib.extensionPack && m.lib.extensionPack.ww2kill),
			};
		})()`);
		console.log("state1:", JSON.stringify(state1));

		// 控制实验：不做任何配置改动，仅重载，验证 reload 本身是否正常
		await send("Page.navigate", { url: "about:blank" });
		await sleep(800);
		await send("Page.navigate", { url: GAME_URL });
		await sleep(12000);
		const stateReload = await evaluate(`(async () => {
			const m = await import("/noname.js");
			return { chars: Object.keys(m.lib.character || {}).length, ready: document.readyState, hasGame: !!m.game };
		})()`);
		console.log("stateReload:", JSON.stringify(stateReload));

		if (!state1.extEnabled || !state1.modes.includes("axisallies")) {
			console.log("→ 启用扩展并重载");
			await evaluate(`(async () => {
				const m = await import("/noname.js");
				const exts = new Set(m.lib.config.extensions || []);
				exts.add("ww2kill");
				m.lib.config.extensions = [...exts];
				await m.game.promises.saveConfig("extensions", [...exts]);
				await m.game.promises.saveConfig("extension_ww2kill_enable", true);
				localStorage.setItem("gplv3_noname_alerted", "true");
				return true;
			})()`);
			await send("Page.navigate", { url: "about:blank" });
			await sleep(800);
			await send("Page.navigate", { url: GAME_URL });
			// 轮询等待启动完成（角色加载）
			for (let i = 0; i < 90; i++) {
				await sleep(1000);
				try {
					const n = await send("Runtime.evaluate", {
						expression: `(async () => { const m = await import("/noname.js"); return Object.keys(m.lib.character || {}).length; })()`,
						awaitPromise: true,
						returnByValue: true,
					});
					if ((n.result?.value || 0) > 0) break;
				} catch {}
			}
		}

		const state2 = await evaluate(`(async () => {
			const m = await import("/noname.js");
			return {
				title: document.title,
				hasGame: !!m.game,
				chars: Object.keys(m.lib.character || {}).length,
				modes: Object.keys(m.lib.mode || {}),
				hasAxis: !!m.lib.mode.axisallies,
				extLoaded: !!(m.lib.extensionPack && m.lib.extensionPack.ww2kill),
				ww2Chars: Object.keys(m.lib.character || {}).filter(id => id.startsWith("ww2_")).length,
				ww2Skills: Object.keys(m.lib.skill || {}).filter(id => id.startsWith("ww2_")).length,
				groups: Object.keys(m.lib.groupnature || {}),
				allModes: (m.lib.config.all && m.lib.config.all.mode) || [],
				extCode: !!(m.lib.extensionPack.ww2kill && m.lib.extensionPack.ww2kill.code),
				extensionInfoKeys: Object.keys(m.lib.config.extensionInfo || {}),
				mode: m.lib.config.mode,
				pre: !!window.__ww2Pre,
				content: !!window.__ww2Content,
				readyState: document.readyState,
				extLoadedFlag: m._status && m._status.extensionLoaded,
				extensionsQueue: (m.lib.extensions || []).length,
				allChars: (m.lib.config.all && m.lib.config.all.characters || []).length,
				initStart: typeof m.lib.init.start,
				importing: m._status && m._status.importing && Object.keys(m._status.importing),
			};
		})()`);
		console.log("state2:", JSON.stringify(state2));

		console.log("consoleErrors:", JSON.stringify(consoleErrors.slice(0, 10)));
		console.log("consoleMsgs:", JSON.stringify(consoleMsgs.slice(0, 30)));
		console.log("exceptions:", JSON.stringify(exceptions.slice(0, 10)));

		const ok = state2.hasGame && state2.hasAxis && state2.ww2Chars > 0;
		console.log(ok ? "RESULT: OK" : "RESULT: FAIL");
		process.exitCode = ok ? 0 : 1;
	} finally {
		try {
			ws?.close();
		} catch {}
		chrome.kill("SIGKILL");
	}
}

main().catch(e => {
	console.error("FATAL", e);
	process.exit(1);
});
