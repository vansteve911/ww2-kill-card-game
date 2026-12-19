#!/usr/bin/env node
/**
 * 生成二战杀精简分发包 app/dist-lite（对应 docs/design/移动端精简方案.md L0/L1）：
 * - 删除核心武将立绘（保留 ww2_* + 默认剪影）
 * - 删除核心技能语音（二战杀语音在扩展自身目录）
 * - 删除扩展根目录重复的 ww2_*.jpg
 * - 删除 _orig 与 source map
 * - 增量缓存压缩（仅处理 dist-lite 副本，不改动 assets/ 与 app/dist/）：
 *   - card-detail/*.png -> .webp q80 (max 900px)
 *   - character-photo / image/character / card / landing -> 按真实显示尺寸缩放 JPEG q82
 *   - audio/bgm -> 96k AAC stereo (.m4a)
 *   - audio/skill -> 64k mono (.mp3)
 *
 * 只写 dist-lite，不改 app/dist。
 */
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "app", "dist");
const DEST = path.join(ROOT, "app", "dist-lite");
const CACHE_DIR = path.join(ROOT, ".cache", "dist-lite-opt");
const EXT = "extension/ww2kill";
const CORE_CHAR = "image/character/";

async function hasBin(bin) {
	try {
		await execFileAsync("which", [bin]);
		return true;
	} catch {
		return false;
	}
}

const TOOLS = {
	cwebp: await hasBin("cwebp"),
	sips: await hasBin("sips"),
	ffmpeg: await hasBin("ffmpeg"),
};

function relOf(src) {
	return path.relative(SRC, src).split(path.sep).join("/");
}

function keepFile(rel) {
	const base = path.posix.basename(rel);
	if (base === ".DS_Store") return false;
	if (base.endsWith(".map")) return false;
	if (rel.includes("/_orig/")) return false;
	if (rel.startsWith("src/")) return false;
	if (rel.startsWith("audio/skill/")) return false;
	// 扩展根目录立绘与核心 image/character 重复；游戏头像使用后者。
	if (rel.startsWith(`${EXT}/ww2_`) && base.endsWith(".jpg")) return false;
	if (rel.startsWith(CORE_CHAR)) {
		if (base.startsWith("ww2_")) return true;
		if (base.startsWith("default_silhouette_")) return true;
		return false;
	}
	return true;
}

function optimizationRule(rel) {
	if (TOOLS.cwebp && rel.startsWith(`${EXT}/image/card-detail/`) && rel.endsWith(".png")) {
		return {
			id: "webp-card-detail-900-q80",
			outRel: rel.replace(/\.png$/i, ".webp"),
			run: (src, out) => execFileAsync("cwebp", ["-quiet", "-q", "80", "-resize", "900", "0", src, "-o", out]),
		};
	}
	if (TOOLS.sips && rel.startsWith(`${EXT}/image/character-photo/`) && rel.endsWith(".jpg")) {
		return {
			id: "jpg-char-photo-600-q82",
			outRel: rel,
			run: (src, out) => execFileAsync("sips", ["-Z", "600", "-s", "format", "jpeg", "-s", "formatOptions", "82", src, "--out", out]),
		};
	}
	if (TOOLS.sips && rel.startsWith(`${EXT}/image/card/`) && rel.endsWith(".jpg")) {
		return {
			id: "jpg-card-480-q82",
			outRel: rel,
			run: (src, out) => execFileAsync("sips", ["-Z", "480", "-s", "format", "jpeg", "-s", "formatOptions", "82", src, "--out", out]),
		};
	}
	if (TOOLS.sips && rel.startsWith(CORE_CHAR) && path.posix.basename(rel).startsWith("ww2_") && rel.endsWith(".jpg")) {
		return {
			id: "jpg-core-char-600-q82",
			outRel: rel,
			run: (src, out) => execFileAsync("sips", ["-Z", "600", "-s", "format", "jpeg", "-s", "formatOptions", "82", src, "--out", out]),
		};
	}
	if (TOOLS.sips && rel.startsWith(`${EXT}/image/landing/`) && rel.endsWith(".jpg")) {
		return {
			id: "jpg-landing-1600-q82",
			outRel: rel,
			run: (src, out) => execFileAsync("sips", ["-Z", "1600", "-s", "format", "jpeg", "-s", "formatOptions", "82", src, "--out", out]),
		};
	}
	if (TOOLS.ffmpeg && rel.startsWith(`${EXT}/audio/bgm/`) && rel.endsWith(".m4a")) {
		return {
			id: "aac-bgm-96k",
			outRel: rel,
			run: (src, out) =>
				execFileAsync("ffmpeg", ["-y", "-v", "error", "-i", src, "-vn", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", out]),
		};
	}
	if (TOOLS.ffmpeg && rel.startsWith(`${EXT}/audio/skill/`) && rel.endsWith(".mp3")) {
		return {
			id: "mp3-skill-64k-mono",
			outRel: rel,
			run: (src, out) =>
				execFileAsync("ffmpeg", ["-y", "-v", "error", "-i", src, "-vn", "-ac", "1", "-b:a", "64k", out]),
		};
	}
	return null;
}

async function runPool(items, concurrency, fn) {
	let idx = 0;
	const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
		while (idx < items.length) {
			const current = items[idx++];
			await fn(current);
		}
	});
	await Promise.all(workers);
}

async function walk(dir) {
	let files = 0, bytes = 0, chars = 0, skillAudio = 0;
	let extBytes = 0, cardDetailBytes = 0, bgmBytes = 0, skillBytes = 0;
	async function visit(current) {
		for (const entry of await fs.readdir(current, { withFileTypes: true })) {
			const full = path.join(current, entry.name);
			if (entry.isDirectory()) await visit(full);
			else {
				const st = await fs.stat(full);
				files++;
				bytes += st.size;
				const rel = path.relative(DEST, full).split(path.sep).join("/");
				if (rel.startsWith(CORE_CHAR) && entry.name.endsWith(".jpg")) chars++;
				if (rel.startsWith("audio/skill/")) skillAudio++;
				if (rel.startsWith(`${EXT}/`)) extBytes += st.size;
				if (rel.startsWith(`${EXT}/image/card-detail/`)) cardDetailBytes += st.size;
				if (rel.startsWith(`${EXT}/audio/bgm/`)) bgmBytes += st.size;
				if (rel.startsWith(`${EXT}/audio/skill/`)) skillBytes += st.size;
			}
		}
	}
	await visit(dir);
	return { files, bytes, chars, skillAudio, extBytes, cardDetailBytes, bgmBytes, skillBytes };
}

const resolvedDest = path.resolve(DEST);
if (!resolvedDest.startsWith(ROOT + path.sep) || path.basename(resolvedDest) !== "dist-lite") {
	throw new Error(`拒绝操作非预期目录：${resolvedDest}`);
}
await fs.rm(resolvedDest, { recursive: true, force: true });
await fs.mkdir(path.dirname(resolvedDest), { recursive: true });
await fs.mkdir(CACHE_DIR, { recursive: true });

const optJobs = [];

await fs.cp(SRC, resolvedDest, {
	recursive: true,
	filter: async (src) => {
		const stat = await fs.stat(src).catch(() => null);
		if (!stat) return false;
		if (stat.isDirectory()) return true;
		const rel = relOf(src);
		if (!keepFile(rel)) return false;
		const rule = optimizationRule(rel);
		if (rule) {
			optJobs.push({ src, rel, stat, rule });
			return false;
		}
		return true;
	},
});

let cacheHits = 0;
let transcoded = 0;

await runPool(optJobs, 6, async ({ src, rel, rule }) => {
	const ext = path.extname(rule.outRel);
	const raw = await fs.readFile(src);
	const key = crypto
		.createHash("sha1")
		.update(rule.id)
		.update("|")
		.update(rel)
		.update("|")
		.update(raw)
		.digest("hex");
	const cachedPath = path.join(CACHE_DIR, `${key}${ext}`);
	const destPath = path.join(resolvedDest, rule.outRel);
	await fs.mkdir(path.dirname(destPath), { recursive: true });

	const exists = await fs.stat(cachedPath).then(s => s.size > 0).catch(() => false);
	if (exists) {
		cacheHits++;
		await fs.copyFile(cachedPath, destPath);
		return;
	}
	const tmpPath = `${cachedPath}.tmp.${process.pid}${ext}`;
	try {
		await rule.run(src, tmpPath);
		await fs.rename(tmpPath, cachedPath);
		await fs.copyFile(cachedPath, destPath);
		transcoded++;
	} catch (err) {
		await fs.rm(tmpPath, { force: true }).catch(() => {});
		console.warn(`[build-lite] 优化失败，回退原文件：${rel}`, err?.message || err);
		await fs.copyFile(src, path.join(resolvedDest, rel));
	}
});

// 精简 dist-lite/game/package.js 与 game/config.json：
// 1. 仅保留二战杀依赖的 standard 兜底武将包与 standard/extra 基础牌包，
//    避免冷启动下载 28 个三国杀原版武将包（~16.8MB）和 8 个无用扩展牌包（~1MB）；
// 2. 预启用 ww2kill 扩展，避免全新浏览器首次访问还要扫描目录或手动启用。
const pkgPath = path.join(resolvedDest, "game", "package.js");
try {
	let pkgSrc = await fs.readFile(pkgPath, "utf8");
	pkgSrc = pkgSrc
		.replace(/character:\s*\{[\s\S]*?\n\t\},/, 'character: {\n\t\tstandard: "标准",\n\t},')
		.replace(/card:\s*\{[\s\S]*?\n\t\},/, 'card: {\n\t\tstandard: "标准",\n\t\textra: "军争",\n\t},');
	await fs.writeFile(pkgPath, pkgSrc, "utf8");
} catch (err) {
	console.warn("[build-lite] 精简 game/package.js 失败：", err?.message || err);
}

const cfgPath = path.join(resolvedDest, "game", "config.json");
try {
	const cfg = JSON.parse(await fs.readFile(cfgPath, "utf8"));
	cfg.characters = ["standard"];
	cfg.cards = ["standard", "extra"];
	cfg.extensions = ["ww2kill"];
	cfg.extension_ww2kill_enable = true;
	cfg.extension_auto_import = false;
	cfg.show_splash = "off";
	await fs.writeFile(cfgPath, JSON.stringify(cfg, null, "\t"), "utf8");
} catch (err) {
	console.warn("[build-lite] 精简 game/config.json 失败：", err?.message || err);
}

// 为运行时动态加载的 JS/CSS 生成内容哈希清单（window.__WW2_HASH_MAP__），注入 dist-lite/index.html，
// 使得发版后无需手动清理 CDN 缓存即可秒级生效。
const HASH_TARGET_RE = /^(extension\/ww2kill\/extension\.js|extension\/ww2kill\/font\/.+\.woff2|character\/(standard|rank|replace|perfectPairs)\.js|card\/(standard|extra)\.js|mode\/[^/]+\.js|layout\/.+\.css|theme\/.+\.css|game\/package\.js)$/;
const hashMap = {};
async function collectHashes(dir) {
	for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			await collectHashes(full);
		} else {
			const rel = path.relative(resolvedDest, full).split(path.sep).join("/");
			if (HASH_TARGET_RE.test(rel)) {
				const buf = await fs.readFile(full);
				hashMap[rel] = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 8);
			}
		}
	}
}
await collectHashes(resolvedDest);
const indexHtmlPath = path.join(resolvedDest, "index.html");
try {
	let html = await fs.readFile(indexHtmlPath, "utf8");
	const hashTag = `<script>window.__WW2_HASH_MAP__=${JSON.stringify(hashMap)};</script>`;
	if (html.includes("<head>")) {
		html = html.replace("<head>", `<head>\n${hashTag}`);
	} else {
		html = `${hashTag}\n${html}`;
	}
	await fs.writeFile(indexHtmlPath, html, "utf8");
} catch (err) {
	console.warn("[build-lite] 注入 __WW2_HASH_MAP__ 失败：", err?.message || err);
}

const stats = await walk(resolvedDest);
const mb = n => `${(n / 1024 / 1024).toFixed(1)} MB`;
console.log(`dist-lite: ${mb(stats.bytes)}, ${stats.files} files (opt: ${transcoded} built, ${cacheHits} cached)`);
console.log(`ww2kill ext: ${mb(stats.extBytes)} (card-detail: ${mb(stats.cardDetailBytes)}, bgm: ${mb(stats.bgmBytes)}, skill: ${mb(stats.skillBytes)})`);
console.log(`image/character: ${stats.chars} jpg, core audio/skill: ${stats.skillAudio} files`);
