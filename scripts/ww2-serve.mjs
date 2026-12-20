#!/usr/bin/env node
/**
 * 二战杀单端口服务：8090 同时提供游戏静态资源、/api 账户接口与 /ws 联机大厅。
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import createFs from "../app/packages/fs/dist/index.cjs";
import { createServer as createHall } from "../app/packages/server/dist/index.js";
import { handleAccountRequest, authenticateRequest } from "./ww2-account-server.mjs";

const createApp = createFs.default || createFs;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.WW2_GAME_PORT || 8090);
const HOST = process.env.WW2_GAME_HOST || "0.0.0.0";
const requestedDist = process.env.WW2_DIST_DIR || "app/dist-lite";
let distDir = path.resolve(ROOT, requestedDist);
if (!fs.existsSync(distDir)) {
	console.warn(`[ww2] 精简包不存在：${distDir}，回退到完整包 app/dist`);
	distDir = path.join(ROOT, "app", "dist");
}

console.log(`[ww2] dist: ${distDir}`);
createApp({
	port: PORT,
	host: HOST,
	dirname: distDir,
	server: true,
	onInit(app) {
		// 传输层优化：静态资源长缓存 + JS/CSS/JSON/HTML gzip 压缩。
		const STATIC_MEDIA_RE = /\.(jpg|jpeg|png|webp|svg|gif|ico|m4a|mp3|ogg|wav|woff|woff2|ttf)(\?|$)/i;
		const STATIC_CODE_RE = /\.(js|mjs|css|json)(\?|$)/i;
		const COMPRESSIBLE_CT_RE = /^(text\/|application\/(javascript|json|xml)|image\/svg\+xml)/i;

		app.addHook("onSend", async (request, reply, payload) => {
			const url = request.url || "";
			if (url.startsWith("/api/") || url === "/" || /^\/index\.html(\?|$)/i.test(url)) {
				reply.header("Cache-Control", "no-cache");
			} else if (url.startsWith("/assets/") || /[?&]v=[0-9a-f]{6,}/i.test(url)) {
				reply.header("Cache-Control", "public, max-age=31536000, immutable");
			} else if (STATIC_MEDIA_RE.test(url)) {
				reply.header("Cache-Control", "public, max-age=604800");
			} else if (STATIC_CODE_RE.test(url)) {
				reply.header("Cache-Control", "public, max-age=3600");
			}

			if (
				request.method === "HEAD" ||
				reply.statusCode === 204 ||
				reply.statusCode === 206 ||
				reply.statusCode === 304 ||
				reply.getHeader("content-encoding")
			) {
				return payload;
			}
			const ae = String(request.headers["accept-encoding"] || "");
			if (!ae.includes("gzip")) return payload;
			const ct = String(reply.getHeader("content-type") || "");
			if (!COMPRESSIBLE_CT_RE.test(ct)) return payload;

			if (typeof payload === "string" || Buffer.isBuffer(payload)) {
				const buf = typeof payload === "string" ? Buffer.from(payload) : payload;
				if (buf.length < 1024) return payload;
				const gz = zlib.gzipSync(buf, { level: 6 });
				reply.header("Content-Encoding", "gzip");
				reply.header("Vary", "Accept-Encoding");
				reply.header("Content-Length", gz.length);
				return gz;
			}
			if (payload && typeof payload.pipe === "function") {
				reply.removeHeader("content-length");
				reply.header("Content-Encoding", "gzip");
				reply.header("Vary", "Accept-Encoding");
				return payload.pipe(zlib.createGzip({ level: 6 }));
			}
			return payload;
		});

		// 联机大厅：与游戏/账户同端口，路径 /ws。必须登录后才能建房/入房。
		const hall = createHall({
			server: app.server,
			path: "/ws",
			authenticate: req => Boolean(authenticateRequest(req)),
		});
		void hall.start().then(
			() => console.log("[ww2] hall: ws://<host>/ws"),
			err => console.error("[ww2] hall 启动失败", err),
		);

		app.get("/api/hall/rooms", async (request, reply) => {
			if (!authenticateRequest(request.raw)) return reply.code(401).send({ success: false, error: "未登录" });
			const list = typeof hall.listRooms === "function" ? hall.listRooms() : [];
			return reply.send({ success: true, data: { rooms: list } });
		});

		// 安卓客户端 APK 与版本清单路由（优先从 WW2_DOWNLOADS_DIR / <ROOT>/downloads 读取，兼容生产环境 /srv/ww2kill/downloads）。
		const resolveDownloadsFile = filename => {
			const candidates = [
				process.env.WW2_DOWNLOADS_DIR ? path.join(process.env.WW2_DOWNLOADS_DIR, filename) : "",
				path.join(ROOT, "downloads", filename),
				path.resolve(distDir, "..", "downloads", filename),
			].filter(Boolean);
			for (const p of candidates) {
				if (fs.existsSync(p)) return p;
			}
			return null;
		};
		const handleApkDownload = async (_request, reply) => {
			const apkPath = resolveDownloadsFile("ww2kill-android.apk");
			if (!apkPath) {
				return reply.code(404).send({ success: false, error: "安卓安装包暂未就绪" });
			}
			const stat = fs.statSync(apkPath);
			reply.header("Content-Type", "application/vnd.android.package-archive");
			reply.header("Content-Disposition", 'attachment; filename="ww2kill-android.apk"');
			reply.header("Content-Length", stat.size);
			reply.header("Cache-Control", "no-cache");
			return reply.send(fs.createReadStream(apkPath));
		};
		app.get("/downloads/ww2kill-android.apk", handleApkDownload);
		app.get("/download/ww2kill-android.apk", handleApkDownload);
		app.get("/api/android/version", async (_request, reply) => {
			reply.header("Cache-Control", "no-cache");
			const metaPath = resolveDownloadsFile("android-version.json");
			if (metaPath) {
				try {
					const data = JSON.parse(fs.readFileSync(metaPath, "utf8"));
					return reply.send(data);
				} catch {}
			}
			return reply.send({
				versionCode: 1,
				versionName: "1.0.0",
				apkUrl: "/downloads/ww2kill-android.apk",
				notes: "",
				force: false,
			});
		});

		app.all("/api/*", (request, reply) => {
			// Fastify 已解析 JSON body；账户处理函数复用原始 Node req/res。
			request.raw.body = request.body;
			reply.hijack();
			return handleAccountRequest(request.raw, reply.raw);
		});
	},
});
