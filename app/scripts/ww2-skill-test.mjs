#!/usr/bin/env node
/**
 * 二战杀技能行为验证脚本。
 *
 * 运行：node scripts/ww2-skill-test.mjs [--verbose]
 *
 * 它做的事：
 *  1. 用 tsx + noname 测试桩运行 packages/extension/ww2kill/tests/skills-behavior.test.ts；
 *  2. 解析 node:test 的 TAP 输出，打印每个技能的 PASS/FAIL 与汇总；
 *  3. 任一测试失败则退出码非 0。
 *
 * 说明：
 *  - 这些是「规则逻辑」级验证（filter / mod / filterCard），不启动游戏引擎；
 *  - 引擎集成层仍建议配合 `scripts/ww2-verify.mjs` 冒烟。
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, "..");
const verbose = process.argv.includes("--verbose");

const tsx = path.join(appDir, "node_modules", ".bin", "tsx");
const args = [
	"--tsconfig",
	"packages/extension/ww2kill/tests/tsconfig.json",
	"packages/extension/ww2kill/tests/skills-behavior.test.ts",
];

const res = spawnSync(tsx, args, { cwd: appDir, encoding: "utf8", maxBuffer: 10 * 1024 * 1024 });
const out = `${res.stdout || ""}\n${res.stderr || ""}`;

// TAP 输出解析
const lines = out.split("\n");
const results = [];
for (const line of lines) {
	const m = line.match(/^(ok|not ok)\s+\d+\s+-\s+(.*)$/);
	if (m) results.push({ ok: m[1] === "ok", name: m[2].replace(/\s*#.*$/, "").trim() });
}

const pass = (out.match(/^(?:#|ℹ) pass (\d+)/m) || [])[1];
const fail = (out.match(/^(?:#|ℹ) fail (\d+)/m) || [])[1];

if (verbose || results.length === 0) {
	console.log(out.trim());
} else {
	for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}`);
}

console.log("");
console.log(`技能行为验证：pass=${pass ?? "?"} fail=${fail ?? "?"}`);
console.log(`RESULT: ${res.status === 0 ? "PASS" : "FAIL"}`);
process.exit(res.status ?? 1);
