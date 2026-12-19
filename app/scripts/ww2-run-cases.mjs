#!/usr/bin/env node
/**
 * 用例执行器（CDP）：读 docs/testdata/测试用例-v2.*.json，逐条在无头浏览器里复现并断言。
 *
 * 用法：
 *   node app/scripts/ww2-run-cases.mjs --p0        # 跑 P0（约 20 条）
 *   node app/scripts/ww2-run-cases.mjs --all       # 全量（70 技能 + 20 卡牌）
 *   node app/scripts/ww2-run-cases.mjs --ids shandong,zhaiquan
 *   node app/scripts/ww2-run-cases.mjs --cards     # 只跑卡牌用例
 *   node app/scripts/ww2-run-cases.mjs --skills    # 只跑技能用例
 *
 * 环境变量：
 *   WW2_URL      游戏地址（默认 http://127.0.0.1:8090/）
 *   WW2_HEADLESS_SHELL   chrome-headless-shell 路径
 *   WW2_PROFILE  用户数据目录（默认 /tmp/ww2-cases-<时间戳>）
 *   WW2_KEEP=1   保留浏览器进程（调试）
 *
 * 退出码：全部 PASS 为 0，否则 1。
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, "..");
const root = path.resolve(appDir, "..");
const require = createRequire(path.join(appDir, "apps/core/package.json"));
const WebSocket = require("ws");

const HS =
	process.env.WW2_HEADLESS_SHELL ||
	path.join(os.homedir(), "Library/Caches/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell-mac-arm64/chrome-headless-shell");
const GAME_URL = process.env.WW2_URL || "http://127.0.0.1:8090/";
const TEST_URL = (() => { const u = new URL(GAME_URL); u.searchParams.set("ww2test", "1"); return u.href; })();
const PROFILE = process.env.WW2_PROFILE || `/tmp/ww2-cases-${Date.now()}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const characters = JSON.parse(fs.readFileSync(path.join(root, "app/packages/extension/ww2kill/src/data/characters.json"), "utf8"));
const charNameToId = new Map();
for (const [id, name] of Object.entries(characters.translate || {})) {
	if (characters.character[id] && name) charNameToId.set(name, id);
}
const charIdToGroup = id => characters.character[id]?.group;
const AXIS_GROUPS = ["germany", "italy", "japan"];
const ALLIES_GROUPS = ["usa", "uk", "ussr", "china"];
const factionOfChar = id => {
	const g = charIdToGroup(id);
	if (AXIS_GROUPS.includes(g)) return "axis";
	if (ALLIES_GROUPS.includes(g)) return "allies";
	return undefined;
};

// 用例里的占位角色（卡牌用例用「甲/乙/丙」）
const ALIAS_CHARS = {
	甲: "ww2_hitler",
	乙: "ww2_roosevelt",
	丙: "ww2_churchill",
};

// 填充座位：尽量选没有全局被动触发、且不与用例角色冲突的武将
const FILLERS = {
	axis: ["ww2_guderian", "ww2_manstein", "ww2_tojo", "ww2_goring", "ww2_himmler", "ww2_donitz"],
	allies: ["ww2_patton", "ww2_macarthur", "ww2_nimitz", "ww2_eisenhower", "ww2_zhukov", "ww2_vasilevsky"],
};

// P0：先覆盖反馈里的关键修复 + 基础牌
const P0_IDS = [
	"shandong",
	"qingxi",
	"hongliu",
	"jiemi",
	"zhaiquan",
	"hetan",
	"yazhi",
	"kuangwang",
	"shandian-hit",
	"wugu",
	"sha",
	"shan",
	"tao",
	"jiu",
	"jiu-outside",
	"juedou",
	"nanman",
	"wanjian",
	"wuzhong",
	"taoyuan",
];

function parseArgs() {
	const args = process.argv.slice(2);
	const opts = { mode: "p0", ids: [] };
	for (const arg of args) {
		if (arg === "--p0") opts.mode = "p0";
		else if (arg === "--all") opts.mode = "all";
		else if (arg === "--cards") opts.mode = "cards";
		else if (arg === "--skills") opts.mode = "skills";
		else if (arg === "--modes") opts.mode = "modes";
		else if (arg === "--identity") opts.mode = "identity";
		else if (arg === "--ids") opts.mode = "ids";
		else if (arg.startsWith("--ids=")) {
			opts.mode = "ids";
			opts.ids.push(...arg.slice(6).split(",").filter(Boolean));
		} else if (opts.mode === "ids" && !arg.startsWith("--")) opts.ids.push(...arg.split(",").filter(Boolean));
		else if (arg === "--verbose") opts.verbose = true;
		else if (arg === "--help" || arg === "-h") opts.help = true;
	}
	return opts;
}

function loadCases() {
	const skillCases = JSON.parse(fs.readFileSync(path.join(root, "docs/testdata/测试用例-v2.skills.json"), "utf8")).skills;
	const cardCases = JSON.parse(fs.readFileSync(path.join(root, "docs/testdata/测试用例-v2.cards.json"), "utf8")).cards;
	const modeCases = JSON.parse(fs.readFileSync(path.join(root, "docs/testdata/测试用例-v2.modes.json"), "utf8")).modes || [];
	const identityCases = JSON.parse(fs.readFileSync(path.join(root, "docs/testdata/测试用例-v2.identity.json"), "utf8")).identities || [];
	return [
		...skillCases.map(c => ({ ...c, kind: "skill" })),
		...cardCases.map(c => ({ ...c, kind: "card" })),
		...modeCases.map(c => ({ ...c, kind: "mode" })),
		...identityCases.map(c => ({ ...c, kind: "identity", mode: "ww2identity" })),
	];
}

function selectCases(all, opts) {
	if (opts.mode === "all") return all;
	if (opts.mode === "cards") return all.filter(c => c.kind === "card");
	if (opts.mode === "skills") return all.filter(c => c.kind === "skill");
	if (opts.mode === "modes") return all.filter(c => c.kind === "mode");
	if (opts.mode === "identity") return all.filter(c => c.kind === "identity");
	if (opts.mode === "ids") {
		const set = new Set(opts.ids);
		return all.filter(c => set.has(c.id));
	}
	const set = new Set(P0_IDS);
	return all.filter(c => set.has(c.id));
}

/** 从 initial 行解析角色与座位 */
function parseInitialNames(caseData) {
	const map = new Map();
	for (const line of caseData.initial || []) {
		const m = String(line).match(/^(.+?)\((\d+)\)/);
		if (!m) continue;
		const name = m[1].trim();
		const seat = parseInt(m[2], 10);
		if (!seat) continue;
		const id = charNameToId.get(name) || ALIAS_CHARS[name];
		if (id) map.set(seat, { id, name, zhu: /主公/.test(line) });
		else console.warn(`  警告：无法识别角色「${name}」(${seat})`);
	}
	return map;
}

/** 为一条用例生成测试配置；默认 3v3，teamSize=4 或出现 7/8 号座位时为 4v4 */
function buildTestConfig(caseData) {
	const named = parseInitialNames(caseData);
	if (caseData.mode === "ww2identity") {
		const maxSeat = Math.max(5, ...named.keys());
		const playerCount = Number(caseData.playerCount) === 8 || maxSeat > 5 ? 8 : 5;
		const identities = Array.isArray(caseData.identities) ? caseData.identities.slice(0, playerCount) : [];
		while (identities.length < playerCount) identities.push(identities.length === 0 ? "zhu" : "fan");
		const seats = Array.from({ length: playerCount }, (_, i) => ({ seat: i + 1, char: "", identity: identities[i] || "fan", zhu: identities[i] === "zhu" }));
		const used = new Set();
		for (const [seat, info] of named) {
			if (seat < 1 || seat > playerCount) continue;
			seats[seat - 1].char = info.id;
			used.add(info.id);
		}
		const pool = [...FILLERS.axis, ...FILLERS.allies];
		for (const seat of seats) {
			if (!seat.char) seat.char = pool.find(x => !used.has(x)) || "ww2_hitler";
			used.add(seat.char);
		}
		return { executor: true, mode: "ww2identity", playerCount, seats };
	}
	const maxSeat = Math.max(6, ...named.keys());
	const teamSize = Number(caseData.teamSize) === 4 || maxSeat > 6 ? 4 : 3;
	const seatCount = teamSize * 2;
	const seats = Array.from({ length: seatCount }, (_, i) => ({ seat: i + 1 }));
	for (const [seat, info] of named) {
		if (seat < 1 || seat > seatCount) continue;
		seats[seat - 1] = { seat, char: info.id, faction: factionOfChar(info.id), zhu: info.zhu };
	}

	const used = new Set(seats.filter(s => s.char).map(s => s.char));
	const count = side => seats.filter(s => s.faction === side).length;
	let axis = count("axis");
	let allies = count("allies");

	// 中立/未定阵营的先按人数少的补
	for (const seat of seats) {
		if (!seat.char || seat.faction) continue;
		const side = axis <= allies && axis < teamSize ? "axis" : allies < teamSize ? "allies" : "axis";
		seat.faction = side;
		if (side === "axis") axis++;
		else allies++;
	}

	// 填充空座位
	for (const seat of seats) {
		if (seat.char) continue;
		const side = axis < teamSize && (axis <= allies || allies >= teamSize) ? "axis" : "allies";
		const pool = FILLERS[side];
		const id = pool.find(x => !used.has(x)) || pool[0];
		seat.char = id;
		seat.faction = side;
		used.add(id);
		if (side === "axis") axis++;
		else allies++;
	}

	// 主帅：用例指定优先，否则每个阵营选一个填充座位
	for (const side of ["axis", "allies"]) {
		if (seats.some(s => s.faction === side && s.zhu)) continue;
		const candidates = seats.filter(s => s.faction === side);
		const filler = candidates.find(s => !named.has(s.seat)) || candidates[0];
		if (filler) filler.zhu = true;
	}

	if (axis !== teamSize || allies !== teamSize) {
		console.warn(`  警告：阵营不平衡 axis=${axis} allies=${allies}`);
	}

	const firstActor = (caseData.events || [])
		.map(e => String(e).match(/^(.+?)\((\d+)\)\[([^\]]+)\]/))
		.filter(Boolean)
		.find(m => !["回合外", "濒死", "额外出牌"].includes(m[3]));
	const firstSeat = firstActor ? seats[parseInt(firstActor[2], 10) - 1] : seats[0];

	return {
		executor: true,
		mode: "axisallies",
		teamSize,
		firstFaction: firstSeat?.faction || "axis",
		seats: seats.map(s => ({ char: s.char, faction: s.faction, zhu: !!s.zhu })),
	};
}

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

async function launchBrowser() {
	const port = 9500 + Math.floor(Math.random() * 400);
	const chrome = spawn(
		HS,
		[
			"--no-sandbox",
			"--disable-gpu",
			"--disable-crash-reporter",
			"--disable-background-timer-throttling",
			"--disable-renderer-backgrounding",
			"--disable-backgrounding-occluded-windows",
			"--mute-audio",
			`--remote-debugging-port=${port}`,
			`--user-data-dir=${PROFILE}`,
			"about:blank",
		],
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
			send("Page.handleJavaScriptDialog", { accept: true }).catch(() => {});
		}
		if (m.method === "Runtime.exceptionThrown") {
			logs.push(`[exception] ${m.params?.exceptionDetails?.exception?.description || m.params?.exceptionDetails?.text}`);
		}
		if (m.method === "Runtime.consoleAPICalled") {
			const text = (m.params.args || []).map(a => a.value ?? a.description ?? "").join(" ").slice(0, 500);
			if (/\[EVT\]|error|Error|二战杀|测试/.test(text)) logs.push(`[${m.params.type}] ${text}`);
		}
	});
	await send("Page.enable");
	await send("Runtime.enable");

	const evaluate = async (expression, timeout = 120000) => {
		const r = await Promise.race([
			send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }),
			new Promise((_, rej) => setTimeout(() => rej(new Error("CDP evaluate timeout")), timeout)),
		]);
		if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 800));
		return r.result?.value;
	};

	const navigate = async url => {
		await send("Page.navigate", { url });
	};

	const close = async () => {
		try {
			ws.close();
		} catch {}
		chrome.kill("SIGKILL");
		await sleep(500);
	};

	return { send, evaluate, navigate, close, logs };
}

const GLOBAL_CONFIG_EXPR = `(async () => {
	const m = window.__ww2 || await import("/noname.js");
	const exts = new Set(m.lib.config.extensions || []);
	exts.add("ww2kill");
	await m.game.promises.saveConfig("extensions", [...exts]);
	await m.game.promises.saveConfig("extension_ww2kill_enable", true);
	await m.game.promises.saveConfig("show_splash", "off");
	await m.game.promises.saveConfig("mode", "axisallies");
	await m.game.promises.saveConfig("ww2kill_eventlog", true);
	await m.game.promises.saveConfig("ww2kill_testmode", true);
	await m.game.promises.saveConfig("ww2kill_team_size", 3);
	await m.game.promises.saveConfig("game_speed", "vvfast");
	localStorage.setItem("gplv3_noname_alerted", "true");
	localStorage.setItem(m.lib.configprefix + "directstart", "1");
	return { exts: [...exts], mode: m.lib.config.mode };
})()`;

function setTestConfigExpr(cfg) {
	return `(async () => {
		const m = window.__ww2 || await import("/noname.js");
		await m.game.promises.saveConfig("ww2kill_testmode", true);
		await m.game.promises.saveConfig("ww2kill_test", ${JSON.stringify(cfg)});
		await m.game.promises.saveConfig("ww2kill_team_size", ${JSON.stringify(cfg.teamSize || 3)});
		await m.game.promises.saveConfig("mode", ${JSON.stringify(cfg.mode || "axisallies")});
		await m.game.promises.saveConfig("show_splash", "off");
		return true;
	})()`;
}

async function waitFor(fn, timeout = 60000, interval = 500) {
	const start = Date.now();
	let lastErr;
	while (Date.now() - start < timeout) {
		try {
			const v = await fn();
			if (v) return v;
		} catch (e) {
			lastErr = e;
		}
		await sleep(interval);
	}
	throw lastErr || new Error("waitFor timeout");
}

function printResult(result, verbose) {
	const tag = result.pass ? "PASS" : "FAIL";
	console.log(`${tag}  ${result.id}  (actors=${JSON.stringify(result.actors)} ops=${result.ops} ${result.durationMs}ms)`);
	if (result.pass && !verbose) return;
	if (result.error) console.log(`  ! ${result.error}`);
	if (result.missing?.length) {
		console.log("  缺失事件：");
		for (const m of result.missing) console.log(`    - ${m}`);
	}
	if (result.stateDiffs?.length) {
		console.log("  状态差异：");
		for (const d of result.stateDiffs) console.log(`    - ${d}`);
	}
	if (result.actualEvents?.length && (!result.pass || verbose)) {
		console.log("  实际事件（尾部）：");
		for (const e of result.actualEvents.slice(-20)) console.log(`    · ${e}`);
	}
	if (result.unusedOps?.length && (!result.pass || verbose)) {
		console.log("  未消费操作：");
		for (const o of result.unusedOps) console.log(`    ? ${o}`);
	}
	if (result.debug && (!result.pass || verbose)) {
		console.log("  调试：", JSON.stringify(result.debug));
	}
	if (result.driverLog?.length && (!result.pass || verbose)) {
		console.log("  驱动日志（尾部）：");
		for (const l of result.driverLog.slice(-15)) {
			console.log(`    > ${l.player}(${l.seat}) ${l.event} → ${l.action}${l.op ? ` [op ${l.op}]` : ""}`);
		}
	}
}

async function main() {
	const opts = parseArgs();
	if (opts.help) {
		console.log("用法：node app/scripts/ww2-run-cases.mjs [--p0|--all|--cards|--skills|--modes|--identity|--ids=a,b] [--verbose]");
		return;
	}
	const all = loadCases();
	const cases = selectCases(all, opts);
	if (!cases.length) {
		console.error("没有匹配的用例");
		process.exitCode = 1;
		return;
	}
	console.log(`共 ${cases.length} 条用例  |  ${GAME_URL}  |  profile=${PROFILE}`);
	const browser = await launchBrowser();
	let passed = 0;
	let xfailed = 0;
	const failures = [];
	const xfailures = [];
	try {
		// phase 1：写全局配置
		await browser.navigate(TEST_URL);
		await sleep(9000);
		const cfg = await browser.evaluate(GLOBAL_CONFIG_EXPR);
		console.log(`全局配置已写入：${JSON.stringify(cfg)}`);
		await sleep(800);

		for (let i = 0; i < cases.length; i++) {
			const c = cases[i];
			const testCfg = buildTestConfig(c);
			process.stdout.write(`[${i + 1}/${cases.length}] ${c.id} ... `);
			await browser.evaluate(setTestConfigExpr(testCfg));
			await browser.navigate(TEST_URL);
			try {
				await waitFor(async () => await browser.evaluate(`!!(window.__ww2Test && window.__ww2Test.ready && window.__ww2Test.ready())`), 60000, 500);
			} catch (e) {
				if (browser.logs?.length) {
					console.log("\n浏览器日志（等待 ready 失败）：");
					for (const l of browser.logs.slice(-30)) console.log(`  ${l}`);
				}
				throw e;
			}
			const result = await browser.evaluate(
				`(async () => { try { return await window.__ww2Test.run(${JSON.stringify(c)}); } catch (e) { return { id: ${JSON.stringify(c.id)}, pass: false, error: String(e && e.stack || e), actors: [], ops: 0, missing: [], stateDiffs: [], actualEvents: [], driverLog: [], durationMs: 0 }; } })()`,
				90000
			);
			const tag = result.pass ? "PASS" : result.xfail ? "XFAIL" : "FAIL";
			console.log(tag);
			printResult(result, opts.verbose);
			if (result.pass) passed++;
			else if (result.xfail) {
				xfailed++;
				xfailures.push(result);
			} else failures.push(result);
		}
	} finally {
		if (process.env.WW2_KEEP === "1") {
			console.log(`浏览器保留在 profile=${PROFILE}（WW2_KEEP=1）`);
		} else {
			await browser.close();
		}
	}
	console.log("");
	console.log(`结果：${passed}/${cases.length} PASS，${xfailed} XFAIL，${failures.length} FAIL`);
	if (failures.length) {
		console.log(`失败用例：${failures.map(f => f.id).join(", ")}`);
		if (browser.logs?.length) {
			console.log("浏览器日志（尾部）：");
			for (const l of browser.logs.slice(-20)) console.log(`  ${l}`);
		}
	}
	process.exitCode = failures.length ? 1 : 0;
}

main().catch(e => {
	console.error("FATAL", e);
	process.exit(1);
});
