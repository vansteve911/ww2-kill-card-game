/**
 * 二战杀运行时验证（两阶段，独立浏览器进程共享 profile）。
 *
 * phase1：启动 → 关闭 GPLv3 弹窗 → 写入扩展配置（extensions + enable）
 * phase2：用同一 profile 重新启动 → 等待启动 → 检查武将/技能/模式是否落地
 *
 * 运行：cd app && node scripts/ww2-verify.mjs
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

const require = createRequire(path.join(process.cwd(), "apps/core/package.json"));
const WebSocket = require("ws");

const HS =
	process.env.WW2_HEADLESS_SHELL ||
	path.join(os.homedir(), "Library/Caches/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell-mac-arm64/chrome-headless-shell");
const GAME_URL = process.env.WW2_URL || "http://127.0.0.1:8081/";
const EXT = process.env.WW2_EXT || "ww2kill";
const MODE = process.env.WW2_MODE || (EXT === "ww2kill" ? "axisallies" : "identity");
const PROFILE = process.env.WW2_PROFILE || `/tmp/ww2-profile-${Date.now()}`;

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function waitJson(url, tries = 80) {
	for (let i = 0; i < tries; i++) {
		try {
			const r = await fetch(url);
			if (r.ok) return await r.json();
		} catch {}
		await sleep(200);
	}
	throw new Error(`timeout ${url}`);
}

async function withBrowser(fn) {
	const port = 9400 + Math.floor(Math.random() * 400);
	const chrome = spawn(
		HS,
		["--no-sandbox", "--disable-gpu", "--disable-crash-reporter", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", `--remote-debugging-port=${port}`, `--user-data-dir=${PROFILE}`, "about:blank"],
		{ stdio: ["ignore", "ignore", "pipe"] }
	);
	chrome.stderr.on("data", () => {});

	let ws;
	let idc = 0;
	const pending = new Map();
	const logs = [];

	const send = (method, params = {}) =>
		new Promise((resolve, reject) => {
			const id = ++idc;
			pending.set(id, { resolve, reject });
			ws.send(JSON.stringify({ id, method, params }));
		});

	try {
		await waitJson(`http://127.0.0.1:${port}/json/version`);
		const list = await waitJson(`http://127.0.0.1:${port}/json/list`);
		const target = list.find(t => t.type === "page");
		ws = new WebSocket(target.webSocketDebuggerUrl, { perMessageDeflate: false });
		await new Promise((res, rej) => {
			ws.on("open", res);
			ws.on("error", rej);
		});
		ws.on("message", raw => {
			let m;
			try {
				m = JSON.parse(raw.toString());
			} catch {
				return;
			}
			if (m.id && pending.has(m.id)) {
				const { resolve, reject } = pending.get(m.id);
				pending.delete(m.id);
				m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
				return;
			}
			if (m.method === "Page.javascriptDialogOpening") {
				logs.push(`[dialog:${m.params.type}] ${String(m.params.message).slice(0, 120)}`);
				send("Page.handleJavaScriptDialog", { accept: true }).catch(() => {});
			}
			if (m.method === "Runtime.exceptionThrown") {
				logs.push(`[exception] ${m.params?.exceptionDetails?.exception?.description || m.params?.exceptionDetails?.text}`);
			}
			if (m.method === "Runtime.consoleAPICalled") {
				const text = (m.params.args || []).map(a => a.value ?? a.description ?? "").join(" ").slice(0, 300);
				logs.push(`[${m.params.type}] ${text}`);
			}
		});
		await send("Page.enable");
		await send("Runtime.enable");

		const evaluate = async expression => {
			const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
			if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 500));
			return r.result?.value;
		};

		return await fn({ send, evaluate, logs });
	} finally {
		try {
			ws?.close();
		} catch {}
		chrome.kill("SIGKILL");
		await sleep(600);
	}
}

const CHAR_COUNT_EXPR = `(async () => {
  const m = await import("/noname.js");
  return {
    chars: Object.keys(m.lib.character || {}).length,
    ww2Chars: Object.keys(m.lib.character || {}).filter(k => k.startsWith("ww2_")).length,
    ww2Skills: Object.keys(m.lib.skill || {}).filter(k => k.startsWith("ww2_")).length,
    hasAxis: !!m.lib.mode.axisallies,
    modes: Object.keys(m.lib.mode || {}),
    extLoaded: !!(m.lib.extensionPack && m.lib.extensionPack.ww2kill),
    extCode: !!(m.lib.extensionPack && m.lib.extensionPack.ww2kill && m.lib.extensionPack.ww2kill.code),
    contentRan: !!window.__ww2Content,
    preRan: !!window.__ww2Pre,
    groups: Object.keys(m.lib.groupnature || {}).filter(g => ["germany","italy","japan","usa","uk","ussr","china","neutral"].includes(g)),
    seatOrder: (m.game.players || []).map(p => p.name + ":" + ((p.storage && p.storage.ww2Faction) || "?")),
    seatVisual: (m.game.players || []).map(p => (p.name || "?") + "@" + (p.dataset && p.dataset.position)),
    hands: (m.game.players || []).map(p => (p.name || "?") + ":" + (p.getCards ? p.getCards("h").map((c) => c.name).join(",") : "")),
    meName: m.game.me && m.game.me.name,
    mePos: m.game.me && m.game.me.dataset && m.game.me.dataset.position,
    cardListLen: (m.lib.card.list || []).length,
    hasTiesuo: (m.lib.card.list || []).some(c => c[2] === "tiesuo"),
    juedouName: m.lib.translate && m.lib.translate.juedou,
    konevSkill: !!(m.lib.skill.ww2_konev_sk1 && m.lib.skill.ww2_konev_sk1.mod),
    qingyeSkill: !!(m.lib.skill.ww2_konev_sk2 && m.lib.skill.ww2_konev_sk2.trigger),
    exts: m.lib.config.extensions,
    enabled: m.lib.config.extension_ww2kill_enable,
    extLoading: m._status.extensionLoading ? m._status.extensionLoading.length : null,
    onprepare: (m.lib.onprepare || []).length,
    onload: (m.lib.onload || []).length,
    extLoadedList: m._status.extensionLoaded,
    charType: typeof m.lib.character,
    charPackCount: Object.keys(m.lib.characterPack || {}).length,
    importedChar: Object.keys((m.lib.imported && m.lib.imported.character) || {}).length,
    splash: m.lib.config.show_splash,
    hasArena: !!window.ui && !!window.ui.arena,
    players: (m.game.players || []).map(p => ({ name: p.name, side: p.side, zhu: !!p.isZhu, hp: p.hp, maxHp: p.maxHp })),
    over: m._status.over,
    gameMode: m.lib.config.mode,
  };
})()`;

async function main() {
	console.log("PROFILE", PROFILE);

	// phase 1: 写配置
	if (process.env.WW2_SKIP_PHASE1 !== "1") {
	await withBrowser(async ({ send, evaluate }) => {
		await send("Page.navigate", { url: GAME_URL });
		await sleep(10000);
		const extJson = JSON.stringify(EXT);
		await evaluate(`(async () => {
			const m = await import("/noname.js");
			const EXT = ${extJson};
			const exts = new Set(m.lib.config.extensions || []);
			exts.add(EXT);
			await m.game.promises.saveConfig("extensions", [...exts]);
			await m.game.promises.saveConfig("extension_" + EXT + "_enable", true);
			await m.game.promises.saveConfig("show_splash", "off");
			await m.game.promises.saveConfig("ww2kill_hotseat", ${JSON.stringify(process.env.WW2_HOTSEAT === "1")});
			await m.game.promises.saveConfig("mode", ${JSON.stringify(MODE)});
			if (${JSON.stringify(process.env.WW2_TEST === "1")}) {
				await m.game.promises.saveConfig("ww2kill_testmode", true);
				await m.game.promises.saveConfig("ww2kill_test", {
					seats: [
						{ char: "ww2_stalin", hand: ["nanman", "sha"] },
						{ char: "ww2_jiangjieshi", hand: ["sha"] },
						{ char: "ww2_churchill", hand: ["huogong"] },
						{ char: "ww2_hitler", hand: ["shandian"] },
						{ char: "ww2_roosevelt", hand: ["sha"] },
						{ char: "ww2_hirohito", hand: ["shan"] }
					]
				});
			}
			if (${JSON.stringify(process.env.WW2_TEST !== "1")}) {
				await m.game.promises.saveConfig("ww2kill_testmode", false);
			}
			localStorage.setItem("gplv3_noname_alerted", "true");
			if (!${JSON.stringify(process.env.WW2_SPLASH === "1")}) localStorage.setItem(m.lib.configprefix + "directstart", "1");
			return { exts: [...exts] };
		})()`);
		console.log("phase1: config written");
		await sleep(1500);
	});
	}

	// phase 2: 全新进程，读配置并检查
	const result = await withBrowser(async ({ send, evaluate, logs }) => {
		await send("Page.navigate", { url: GAME_URL });
		// 选将会等待人类输入：装一个自动应答器，避免开局卡住
		await sleep(2000);
		try {
			await evaluate(`(async () => {
				const m = await import("/noname.js");
				m.game.notMe = true;
				m._status.auto = true;
				if (!window.__autoResponder) {
					window.__autoResponder = setInterval(() => {
						try {
							if (m._status.imchoosing && m._status.event) {
								m.game.uncheck();
								m._status.event.redo();
								m.game.resume();
							}
						} catch (e) {}
					}, 600);
				}
				return true;
			})()`);
		} catch {}
		if (process.env.WW2_SPLASH === "1") {
			await sleep(20000);
			if (process.env.WW2_JS) {
				await evaluate(process.env.WW2_JS);
				await sleep(700);
			}
			if (process.env.WW2_HIDE_CARD) {
				await evaluate(`(() => { const c = document.querySelector(".ww2-auth-card"); if (c) c.style.display = "none"; const b = document.querySelector(".landing-box"); if (b) b.style.background = "transparent"; })()`);
				await sleep(300);
			}
			if (process.env.WW2_SHOT) {
				const shot = await send("Page.captureScreenshot", { format: "png" });
				fs.writeFileSync(process.env.WW2_SHOT, Buffer.from(shot.data, "base64"));
				console.log("SHOT:", process.env.WW2_SHOT);
				if (process.env.WW2_RECTS) {
					const rects = await evaluate(`[...document.querySelectorAll("#ww2-landing .asset-form .ww2-field")].map(el => ({ cls: el.className, y: Math.round(el.getBoundingClientRect().top), h: Math.round(el.getBoundingClientRect().height) }))`);
					console.log("RECTS_LOGIN:", JSON.stringify(rects));
					await evaluate(`[...document.querySelectorAll("#ww2-landing .ww2-auth-tabs button")].find(b => b.textContent === "注册")?.click()`);
					await sleep(600);
					const rects2 = await evaluate(`[...document.querySelectorAll("#ww2-landing .asset-form .ww2-field")].map(el => ({ cls: el.className, y: Math.round(el.getBoundingClientRect().top), h: Math.round(el.getBoundingClientRect().height) }))`);
					console.log("RECTS_REG:", JSON.stringify(rects2));
				}
				if (process.env.WW2_SHOT2) {
					await evaluate(`[...document.querySelectorAll("#ww2-landing .ww2-auth-tabs button")].find(b => b.textContent === "注册")?.click()`);
					await sleep(800);
					const shot2 = await send("Page.captureScreenshot", { format: "png" });
					fs.writeFileSync(process.env.WW2_SHOT2, Buffer.from(shot2.data, "base64"));
					console.log("SHOT2:", process.env.WW2_SHOT2);
				}
				if (process.env.WW2_SHOT_MAIN) {
					await evaluate(`(() => {
						const root = document.getElementById("ww2-landing");
						if (!root) return;
						root.classList.remove("auth-mode");
						root.innerHTML = '<div class="landing-bg on" style="background-image:url(extension/ww2kill/image/landing/normandy.jpg)"></div>'
							+ '<div class="landing-box"><div class="landing-head"><img class="brand-logo" src="extension/ww2kill/image/landing/title.png"></div>'
							+ '<div class="landing-panel main-panel"><div class="menu-btns"><button class="primary">轴心国 vs 同盟国</button><button>身份局</button><button>角色介绍</button><button>卡牌介绍</button><button>帮助</button><button>关于</button></div></div></div>'
							+ '<button class="multi-entry">多人联机</button><div class="landing-account"><span>test@example.com</span><button class="ww2-icon-btn" style="background-image:url(extension/ww2kill/image/ui/icon-manage.png)"></button><button class="ww2-icon-btn" style="background-image:url(extension/ww2kill/image/ui/icon-exit.png)"></button><button class="ww2-icon-btn ww2-sound-btn" style="background-image:url(extension/ww2kill/image/ui/icon-sound.png)"></button></div>';
					})()`);
					await sleep(600);
					const shot3 = await send("Page.captureScreenshot", { format: "png" });
					fs.writeFileSync(process.env.WW2_SHOT_MAIN, Buffer.from(shot3.data, "base64"));
					console.log("SHOT_MAIN:", process.env.WW2_SHOT_MAIN);
				}
			}
			const probe = await evaluate(`(async () => {
				const m = await import("/noname.js");
				return {
					eventlog: m.lib.config.ww2kill_eventlog,
					equipSfx: !!m.lib.element.player.__ww2EquipSfx,
					authGeom: (() => {
						const h = document.querySelector("#ww2-landing .landing-head");
						const c = document.querySelector("#ww2-landing .ww2-auth-card");
						const inp = document.querySelector("#ww2-landing .ww2-field input");
						const sub = document.querySelector("#ww2-landing .ww2-auth-submit");
						const tabs = [...document.querySelectorAll("#ww2-landing .ww2-auth-tabs button")].map(b => Math.round(b.getBoundingClientRect().width));
						if (!h || !c) return null;
						return {
							header: Math.round(h.getBoundingClientRect().top),
							card: Math.round(c.getBoundingClientRect().top),
							cardW: Math.round(c.getBoundingClientRect().width),
							panelH: Math.round(c.getBoundingClientRect().height),
							formStyle: (() => { const f = document.querySelector(".asset-form"); if (!f) return null; const cs = getComputedStyle(f); const r = f.getBoundingClientRect(); return { pos: cs.position, top: cs.top, w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.top) }; })(),
							fieldStyle: (() => { const el = document.querySelector(".asset-form .ww2-field"); if (!el) return null; const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return { pos: cs.position, top: cs.top, w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.top) }; })(),
							inputW: inp ? Math.round(inp.getBoundingClientRect().width) : 0,
							submitW: sub ? Math.round(sub.getBoundingClientRect().width) : 0,
							tabs,
							vw: window.innerWidth,
							shellW: Math.round((document.querySelector("#ww2-landing .ww2-auth-shell")?.getBoundingClientRect().width) || 0),
							formW: Math.round((document.querySelector("#ww2-landing .ww2-auth-form")?.getBoundingClientRect().width) || 0),
							fieldW: Math.round((document.querySelector("#ww2-landing .ww2-field")?.getBoundingClientRect().width) || 0),
							cardDisplay: (() => { const c = document.querySelector("#ww2-landing .ww2-auth-card"); return c ? getComputedStyle(c).display : ""; })(),
							hazeProbe: (() => [[400,185],[400,300],[180,300]].map(([x,y]) => { const e = document.elementFromPoint(x,y); if (!e) return null; const cs = getComputedStyle(e); return { cls: String(e.className), bg: cs.background.slice(0,90), shadow: cs.boxShadow.slice(0,70), op: cs.opacity }; }))(),
							hitChain: (() => { const e = document.elementFromPoint(400, 185); const out = []; let n = e; for (let i = 0; i < 5 && n; i++) { out.push(n.tagName + "." + (n.className || "")); n = n.parentElement; } return out.join(" < "); })(),
							soundState: (() => { const auds = [...document.querySelectorAll("audio")]; return { muted: !!(window).__ww2Muted, audios: auds.length, mutedAudios: auds.filter(a => a.muted).length }; })(),
							infoW: (() => { const b = document.getElementById("ww2-info-box"); if (!b) return ""; const cs = getComputedStyle(b); return [cs.width, cs.height, cs.aspectRatio, Math.round(b.getBoundingClientRect().width), Math.round(b.getBoundingClientRect().height)].join("|"); })(),
							cardBg: (() => { const c = document.querySelector("#ww2-landing .ww2-auth-card"); if (!c) return ""; const cs = getComputedStyle(c); return [cs.backgroundImage.slice(0,80), cs.backgroundColor, cs.borderTopWidth, cs.borderTopColor, cs.boxShadow].join(" | "); })(),
							bodyW: Math.round((document.querySelector("#ww2-landing .ww2-auth-card > div:nth-child(3)")?.getBoundingClientRect().width) || 0),
							cardPad: (() => { const c = document.querySelector("#ww2-landing .ww2-auth-card"); return c ? getComputedStyle(c).padding : ""; })(),
							bodyPos: (() => { const b = document.querySelector("#ww2-landing .ww2-auth-card > div:nth-child(3)"); return b ? getComputedStyle(b).position : ""; })(),
							shellDisplay: (() => { const s = document.querySelector("#ww2-landing .ww2-auth-shell"); return s ? getComputedStyle(s).display : ""; })(),
							tabStyle: (() => { const b = document.querySelector("#ww2-landing .ww2-auth-tabs button"); if (!b) return null; const cs = getComputedStyle(b); return { display: cs.display, h: Math.round(b.getBoundingClientRect().height), w: Math.round(b.getBoundingClientRect().width), align: cs.alignItems, justify: cs.justifyContent }; })(),
							submitStyle: (() => { const b = document.querySelector("#ww2-landing .ww2-auth-submit"); if (!b) return null; const cs = getComputedStyle(b); return { display: cs.display, h: Math.round(b.getBoundingClientRect().height), w: Math.round(b.getBoundingClientRect().width) }; })(),
							authGeomReg: (() => {
								const reg = [...document.querySelectorAll("#ww2-landing .ww2-auth-tabs button")].find(b => b.textContent === "注册");
								reg?.click();
								const h = document.querySelector("#ww2-landing .landing-head");
								const c = document.querySelector("#ww2-landing .ww2-auth-card");
								return h && c ? { header: Math.round(h.getBoundingClientRect().top), card: Math.round(c.getBoundingClientRect().top) } : null;
							})()
						};
					})(),
					introCount: Object.keys(m.lib.characterIntro || {}).length,
					introHitler: String(m.get.characterIntro("ww2_hitler") || "").slice(0, 20),
					testmodeCfg: m.lib.config.ww2kill_testmode,
					exts: m.lib.config.extensions,
					extPacks: Object.keys(m.lib.extensionPack || {}),
					extLoaded: m._status && m._status.extensionLoaded,
					hasAxis: !!(m.lib.mode && m.lib.mode.axisallies),
					nameTrans: m.get.translation ? m.get.translation("ww2_hirohito") : null,
					translateHas: !!(m.lib.translate && m.lib.translate.ww2_hirohito),
					testBtn: !!document.getElementById("ww2-test-btn"),
					testModal: (() => { const b = document.getElementById("ww2-test-btn"); if (b) b.click(); return !!document.getElementById("ww2-test-modal"); })(),
					testChars: document.querySelectorAll("#ww2-chars option").length,
					testActionsGap: (() => { const b = document.querySelector("#ww2-test-modal .box"); const a = document.querySelector("#ww2-test-modal .actions"); if (!b || !a) return "none"; return Math.round(b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom); })(),
					testRows: document.querySelectorAll("#ww2-test-modal .row").length,
					testFormRows: document.querySelectorAll("#ww2-test-modal .form .row").length,
					testBoxH: (() => { const b = document.querySelector("#ww2-test-modal .box"); return b ? getComputedStyle(b).height + "/" + b.offsetHeight : "none"; })(),
					testFormH: (() => { const f = document.querySelector("#ww2-test-modal .form"); return f ? getComputedStyle(f).height + "/" + f.offsetHeight : "none"; })(),
					testModalHTML: (() => { const m = document.getElementById("ww2-test-modal"); return m ? m.innerHTML.replace(/\s+/g, " ").slice(0, 700) : "none"; })(),
					testRowStyle: (() => { const r = document.querySelector("#ww2-test-modal .row"); if (!r) return "none"; const cs = getComputedStyle(r); return [cs.display, cs.position, cs.height].join("|"); })(),
					testRowH: (() => { const r = document.querySelector("#ww2-test-modal .row"); return r ? r.offsetHeight : "none"; })(),
					testInputH: (() => { const i = document.querySelector("#ww2-test-modal input"); return i ? getComputedStyle(i).height + "/" + i.offsetHeight : "none"; })(),
					testFormScroll: (() => { const f = document.querySelector("#ww2-test-modal .form"); return f ? f.scrollHeight : "none"; })(),
					testFormStyle: (() => { const f = document.querySelector("#ww2-test-modal .form"); if (!f) return "none"; const cs = getComputedStyle(f); return [cs.display, cs.flex, cs.height, cs.minHeight, cs.overflow].join("|"); })(),
					testBoxStyle: (() => { const b = document.querySelector("#ww2-test-modal .box"); if (!b) return "none"; const cs = getComputedStyle(b); return [cs.display, cs.flexDirection, cs.height, cs.overflow].join("|"); })(),
					testCards: document.querySelectorAll("#ww2-cards option").length,
					bodyText: (document.body.innerText || "").slice(0, 600),
				};
			})()`);
			console.log("SPLASH PROBE:", JSON.stringify(probe));
			return probe;
		}
		// 轮询直到角色加载或超时
		let state = null;
		for (let i = 0; i < 40; i++) {
			await sleep(1000);
			try {
				state = await evaluate(CHAR_COUNT_EXPR);
				if (state && state.chars > 0 && state.players && state.players.length === 6 && state.players.every(p => p.name)) break;
			} catch {}
		}
		return { state, logs };
	});

	// phase3: 开托管，验证行动循环
	const loop = await withBrowser(async ({ send, evaluate, logs }) => {
		await send("Page.navigate", { url: GAME_URL });
		await sleep(14000);
		await evaluate(`(async () => {
			const m = await import("/noname.js");
			m.lib.config.game_speed = "vvfast";
			await m.game.promises.saveConfig("game_speed", "vvfast");
			m.game.notMe = true;
			m._status.auto = true;
			// 页面内自动应答器：每当有人类选择待处理，就用 AI 重做该事件
			window.__autoResponder = setInterval(() => {
				try {
					if (m._status.imchoosing && m._status.event) {
						m.game.uncheck();
						m._status.event.redo();
						m.game.resume();
					}
				} catch (e) {}
			}, 700);
			return true;
		})()`);
		await sleep(60000);
		const state = await evaluate(`(async () => {
			const m = await import("/noname.js");
			return {
				over: m._status.over,
				round: m._status.round,
				auto: m._status.auto,
				players: (m.game.players || []).map(p => ({ name: p.name, hp: p.hp, acted: !!p.storage.ww2Acted })),
				dead: (m.game.dead || []).map(p => p.name),
				imchoosing: m._status.imchoosing,
				paused: m._status.paused,
				eventName: m._status.event && m._status.event.name,
				eventPlayer: m._status.event && m._status.event.player && m._status.event.player.name,
				firstFaction: m._status.ww2 && m._status.ww2.firstFaction,
				round: m._status.round,
				phase: m._status.phase,
				arenalog: (m.ui && m.ui.arenalog && m.ui.arenalog.innerText || "").slice(-400),
				paused2: m._status.paused2,
				stackNames: (m._status.eventManager.eventStack || []).map(e => e.name),
				tempEvent: m._status.eventManager.tempEvent && m._status.eventManager.tempEvent.name,
				eventNextNames: (m._status.event && m._status.event.next || []).map(e => e.name),
				timerOk: await new Promise(r => setTimeout(() => r(true), 200)),
				__end: true,
				pauseMgr: m._status.pauseManager && {
					pause: m._status.pauseManager.pause.isStarted,
					pause2: m._status.pauseManager.pause2.isStarted,
					pause3: m._status.pauseManager.pause3.isStarted,
					delay: m._status.pauseManager.delay.isStarted,
				},
				history: (m._status.globalHistory || []).length,
				hands: (m.game.players || []).map(p => (p.name || "?") + ":" + p.getCards("h").map(c => c.name).join(",")),
				stack: (m._status.event && m._status.event.stack ? m._status.event.stack : []).map(e => e.name),
				discard: m.ui && m.ui.discardPile ? m.ui.discardPile.childElementCount : -1,
				card: m._status.event && m._status.event.card && (m._status.event.card.name || (m._status.event.card.cards && m._status.event.card.cards[0] && m._status.event.card.cards[0].name)),
				nextLen: m._status.event && m._status.event.next && m._status.event.next.length,
				step: m._status.event && m._status.event.step,
				phase: m._status.phase,
				arenalog: (m.ui && m.ui.arenalog && m.ui.arenalog.innerText || "").slice(-400),
				paused2: m._status.paused2,
				stackNames: (m._status.eventManager.eventStack || []).map(e => e.name),
				tempEvent: m._status.eventManager.tempEvent && m._status.eventManager.tempEvent.name,
				eventNextNames: (m._status.event && m._status.event.next || []).map(e => e.name),
				timerOk: await new Promise(r => setTimeout(() => r(true), 200)),
				__end: true,
				pauseMgr: m._status.pauseManager && {
					pause: m._status.pauseManager.pause.isStarted,
					pause2: m._status.pauseManager.pause2.isStarted,
					pause3: m._status.pauseManager.pause3.isStarted,
					delay: m._status.pauseManager.delay.isStarted,
				},
			};
		})()`);
		return { state, logs };
	});
	console.log("phase3 loop:", JSON.stringify(loop.state));
	console.log("phase3 logs:", JSON.stringify((loop.logs || []).slice(-30)));

		console.log("phase2 state:", JSON.stringify(result.state));
	console.log("phase2 logs:", JSON.stringify(result.logs.slice(0, 15)));

	const s = result.state || {};
	const ok =
		!s ? false : EXT === "ww2kill"
			? s.chars > 0 && s.ww2Chars === 37 && s.ww2Skills >= 70 && s.hasAxis && s.contentRan && s.players && s.players.length === 6 && s.players.some(p => p.zhu)
			: s.chars > 0;
	console.log(ok ? "RESULT: OK" : "RESULT: FAIL");
	process.exitCode = ok ? 0 : 1;
}

main().catch(e => {
	console.error("FATAL", e);
	process.exit(1);
});
