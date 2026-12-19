#!/usr/bin/env node
/**
 * 二战杀内测账户服务。
 * Node >= 22：使用内置 node:sqlite，无第三方依赖。
 *
 * 运行：
 *   node scripts/ww2-account-server.mjs
 *   node scripts/ww2-account-server.mjs --invite=admin
 */
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import tls from "node:tls";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = process.env.WW2_ACCOUNT_DATA || path.join(ROOT, "data");
const DB_FILE = process.env.WW2_ACCOUNT_DB || path.join(DATA_DIR, "accounts.sqlite");
const ADMIN_INVITE_FILE = process.env.WW2_ADMIN_INVITE_FILE || path.join(DATA_DIR, "admin-invite.txt");
const OUTBOX = path.join(DATA_DIR, "outbox");
const PORT = Number(process.env.WW2_ACCOUNT_PORT || 8091);
const HOST = process.env.WW2_ACCOUNT_HOST || "0.0.0.0";
const APP_URL = process.env.WW2_APP_URL || "http://127.0.0.1:8090/";
const SESSION_DAYS = 7;
const RESET_MINUTES = Number(process.env.WW2_RESET_MINUTES || 15);
const AUTH_MIN_INTERVAL_MS = Number(process.env.WW2_AUTH_MIN_INTERVAL_MS || 2000);

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(OUTBOX, { recursive: true });
const db = new DatabaseSync(DB_FILE);
db.exec(`
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  invite_code TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS invites (
  code TEXT PRIMARY KEY,
  role TEXT NOT NULL DEFAULT 'user',
  created_by INTEGER,
  created_at INTEGER NOT NULL,
  used_by INTEGER,
  used_at INTEGER
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS reset_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_reset_user ON reset_tokens(user_id);
`);
// 兼容已有账户库：平滑补充 nickname 列（未设置时默认回退为邮箱）。
try {
  const cols = db.prepare("PRAGMA table_info(users)").all();
  if (!cols.some(c => c.name === "nickname")) {
    db.exec("ALTER TABLE users ADD COLUMN nickname TEXT");
  }
} catch {}

/**
 * 管理员邀请码初始文件引导：
 * - 若存在 ADMIN_INVITE_FILE（默认 <DATA_DIR>/admin-invite.txt），启动时自动导入其中的非空/非注释行作为 admin 邀请码（已使用过的不会重复激活）；
 * - 若文件不存在且库中尚无任何管理员账号或未使用的 admin 邀请码，自动生成随机管理员邀请码并落盘到该文件（权限 0600）。
 */
function bootstrapAdminInvites() {
  try {
    if (fs.existsSync(ADMIN_INVITE_FILE)) {
      const raw = fs.readFileSync(ADMIN_INVITE_FILE, "utf8");
      const codes = raw
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(line => line && !line.startsWith("#"));
      const stmt = db.prepare("INSERT OR IGNORE INTO invites(code, role, created_at) VALUES (?, 'admin', ?)");
      let inserted = 0;
      for (const code of codes) {
        const res = stmt.run(code, Date.now());
        if (Number(res.changes) > 0) inserted += 1;
      }
      if (inserted > 0) {
        console.log(`[ww2-account] 已从 ${ADMIN_INVITE_FILE} 加载 ${inserted} 个初始管理员邀请码`);
      }
      return;
    }

    const hasAdmin = db.prepare("SELECT 1 FROM users WHERE role='admin' LIMIT 1").get();
    const hasUnusedAdminInvite = db.prepare("SELECT 1 FROM invites WHERE role='admin' AND used_at IS NULL LIMIT 1").get();
    if (!hasAdmin && !hasUnusedAdminInvite) {
      const rand = crypto.randomBytes(6).toString("hex").toUpperCase();
      const code = `WW2-ADMIN-${rand.slice(0, 4)}-${rand.slice(4, 8)}-${rand.slice(8, 12)}`;
      db.prepare("INSERT OR IGNORE INTO invites(code, role, created_at) VALUES (?, 'admin', ?)").run(code, Date.now());
      const content = [
        "# 二战杀初始管理员邀请码（每行一个，注册后自动失效；可自行追加自定义邀请码后重启服务加载）",
        code,
        "",
      ].join("\n");
      fs.writeFileSync(ADMIN_INVITE_FILE, content, { encoding: "utf8", mode: 0o600 });
      console.log(`[ww2-account] 已自动生成初始管理员邀请码文件：${ADMIN_INVITE_FILE}`);
    }
  } catch (e) {
    console.warn("[ww2-account] 加载初始管理员邀请码文件失败：", e?.message || e);
  }
}
bootstrapAdminInvites();

function now() { return Date.now(); }
function sha256(s) { return crypto.createHash("sha256").update(s).digest("hex"); }
function randomToken(bytes = 32) { return crypto.randomBytes(bytes).toString("base64url"); }
function normalizeEmail(email) { return String(email || "").trim().toLowerCase(); }
function validEmail(email) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email); }
function json(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(text),
    "Cache-Control": "no-store",
  });
  res.end(text);
}
function ok(res, data) { json(res, 200, { success: true, data }); }
function fail(res, status, message) { json(res, status, { success: false, error: message }); }
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function cookie(name, value, maxAge) {
  const expires = new Date(Date.now() + Math.max(0, maxAge) * 1000).toUTCString();
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}; Expires=${expires}${process.env.WW2_COOKIE_SECURE === "true" ? "; Secure" : ""}`;
}
async function body(req) {
  // 与游戏服务同进程时，Fastify 已经解析过 JSON body。
  if (req.body && typeof req.body === "object") return req.body;
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1024 * 1024) throw new Error("请求体过大");
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new Error("JSON 格式错误"); }
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return { salt, hash };
}
function verifyPassword(password, salt, hash) {
  try {
    const got = crypto.scryptSync(String(password), salt, 64);
    const want = Buffer.from(hash, "hex");
    return got.length === want.length && crypto.timingSafeEqual(got, want);
  } catch { return false; }
}
function newInvite(role = "user", createdBy = null) {
  for (let i = 0; i < 8; i++) {
    const code = "WW2-" + crypto.randomBytes(6).toString("base64url").replace(/[^A-Z0-9]/gi, "").slice(0, 8).toUpperCase();
    const exists = db.prepare("SELECT 1 FROM invites WHERE code=?").get(code);
    if (exists) continue;
    db.prepare("INSERT INTO invites(code,role,created_by,created_at) VALUES(?,?,?,?)").run(code, role, createdBy, now());
    return code;
  }
  throw new Error("邀请码生成失败");
}
function createSession(userId) {
  const token = randomToken();
  db.prepare("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)").run(sha256(token), userId, now() + SESSION_DAYS * 86400_000);
  return token;
}
export function authenticateRequest(req) {
  return currentUser(req);
}

function extractSessionToken(req) {
  const fromCookie = parseCookies(req).ww2_session;
  if (fromCookie) return fromCookie;
  const auth = String(req.headers?.authorization || "").trim();
  if (/^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, "").trim();
  try {
    const url = new URL(req.url || "/", `http://${req.headers?.host || "127.0.0.1"}`);
    const fromQuery = url.searchParams.get("token");
    if (fromQuery) return fromQuery;
  } catch {}
  return "";
}

function currentUser(req) {
  const token = extractSessionToken(req);
  if (!token) return null;
  const row = db.prepare("SELECT u.id,u.email,u.role,u.nickname,s.expires_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?").get(sha256(token));
  if (!row) return null;
  if (Number(row.expires_at) <= now()) {
    db.prepare("DELETE FROM sessions WHERE token_hash=?").run(sha256(token));
    return null;
  }
  return publicUser(row);
}
function publicUser(u) {
  const nick = u.nickname && String(u.nickname).trim() ? String(u.nickname).trim() : u.email;
  return { id: Number(u.id), email: u.email, role: u.role, nickname: nick };
}

function writeOutbox(to, subject, text) {
  const f = path.join(OUTBOX, `${now()}-${crypto.randomBytes(4).toString("hex")}.txt`);
  fs.writeFileSync(f, `To: ${to}\nSubject: ${subject}\nDate: ${new Date().toISOString()}\n\n${text}\n`, "utf8");
  console.log(`[account] 邮件已写入 outbox: ${path.relative(ROOT, f)}`);
  console.log(`[account] To: ${to}\n${text}`);
}

function smtpCommand(socket, command, expect = [250]) {
  return new Promise((resolve, reject) => {
    let buf = "";
    const onData = chunk => {
      buf += chunk.toString("utf8");
      const lines = buf.split(/\r?\n/);
      if (lines.length < 2) return;
      const last = lines[lines.length - 2];
      // SMTP 多行响应中间行格式为 "250-..."，仅当遇到 "250 ..." 或纯 3 位数字时才表示响应结束。
      if (!/^\d{3}(?: |$)/.test(last)) return;
      socket.off("data", onData);
      const code = Number(last.slice(0, 3));
      if (!expect.includes(code)) reject(new Error(`SMTP ${code}: ${buf.trim()}`));
      else resolve(buf);
    };
    socket.on("data", onData);
    if (command != null) socket.write(command + "\r\n");
  });
}
async function smtpSend({ host, port, secure, user, pass, from, to, subject, text }) {
  return new Promise((resolve, reject) => {
    let socket = secure ? tls.connect({ host, port, servername: host }) : net.connect({ host, port });
    const fail = e => { try { socket.destroy(); } catch {} reject(e); };
    socket.setTimeout(15_000, () => fail(new Error("SMTP 连接超时")));
    socket.once("error", fail);
    socket.once(secure ? "secureConnect" : "connect", async () => {
      try {
        // 先消费 SMTP 服务的 220 greeting。
        await smtpCommand(socket, null, [220]);
        await smtpCommand(socket, "EHLO ww2kill", [250]);
        if (!secure && process.env.WW2_SMTP_STARTTLS === "true") {
          await smtpCommand(socket, "STARTTLS", [220]);
          socket = tls.connect({ socket, servername: host });
          socket.setTimeout(15_000, () => fail(new Error("SMTP TLS 超时")));
          socket.once("error", fail);
          await smtpCommand(socket, "EHLO ww2kill", [250]);
        }
        if (user) {
          await smtpCommand(socket, "AUTH LOGIN", [334]);
          await smtpCommand(socket, Buffer.from(user).toString("base64"), [334]);
          await smtpCommand(socket, Buffer.from(pass).toString("base64"), [235]);
        }
        await smtpCommand(socket, `MAIL FROM:<${from}>`, [250]);
        await smtpCommand(socket, `RCPT TO:<${to}>`, [250, 251]);
        await smtpCommand(socket, "DATA", [354]);
        const msg = [
          `From: ${from}`, `To: ${to}`, `Subject: =?UTF-8?B?${Buffer.from(subject).toString("base64")}?=`,
          "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "",
          Buffer.from(text).toString("base64").replace(/.{1,76}/g, "$&\r\n"),
        ].join("\r\n");
        await smtpCommand(socket, msg + "\r\n.", [250]);
        await smtpCommand(socket, "QUIT", [221]);
        try { socket.end(); } catch {}
        resolve(true);
      } catch (e) { fail(e); }
    });
  });
}
async function sendMail(to, subject, text) {
  const host = process.env.WW2_SMTP_HOST;
  if (!host) return writeOutbox(to, subject, text);
  await smtpSend({
    host, port: Number(process.env.WW2_SMTP_PORT || 465),
    secure: process.env.WW2_SMTP_SECURE !== "false",
    user: process.env.WW2_SMTP_USER || "", pass: process.env.WW2_SMTP_PASS || "",
    from: process.env.WW2_SMTP_FROM || process.env.WW2_SMTP_USER || "no-reply@ww2kill.local",
    to, subject, text,
  });
  console.log(`[account] 邮件已发送: ${to}`);
}

const loginAttempts = new Map();
function getClientIp(req) {
  const xff = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  const realIp = String(req.headers["x-real-ip"] || "").trim();
  return xff || realIp || req.socket?.remoteAddress || "unknown";
}
function rateLimit(key, limit = 10, windowMs = 15 * 60_000) {
  const nowMs = now();
  const item = loginAttempts.get(key);
  if (!item || nowMs - item.start > windowMs) {
    loginAttempts.set(key, { start: nowMs, count: 1 });
    return true;
  }
  item.count++;
  return item.count <= limit;
}

// 全局认证接口 QPS 限流：默认最小间隔 2000ms（<= 0.5 QPS），保护 scrypt 算力与发信配额。
let lastAuthApiAt = 0;
function enforceAuthQps(res) {
  if (AUTH_MIN_INTERVAL_MS <= 0) return true;
  const nowMs = now();
  const elapsed = nowMs - lastAuthApiAt;
  if (lastAuthApiAt > 0 && elapsed < AUTH_MIN_INTERVAL_MS) {
    const retrySec = Math.max(1, Math.ceil((AUTH_MIN_INTERVAL_MS - elapsed) / 1000));
    res.setHeader("Retry-After", String(retrySec));
    fail(res, 429, "请求过于频繁，请稍后再试");
    return false;
  }
  lastAuthApiAt = nowMs;
  return true;
}

function resolveAppUrl(req) {
  if (process.env.WW2_APP_URL) return process.env.WW2_APP_URL;
  const origin = req?.headers?.origin;
  if (origin && /^https?:\/\//i.test(origin)) return origin.replace(/\/+$/, "") + "/";
  const host = req?.headers?.["x-forwarded-host"] || req?.headers?.host;
  const proto = req?.headers?.["x-forwarded-proto"] || "http";
  if (host) return `${proto}://${host}/`;
  return APP_URL;
}
function resetLink(token, req) {
  const base = resolveAppUrl(req);
  return `${base}${base.includes("?") ? "&" : "?"}reset_token=${encodeURIComponent(token)}`;
}
async function sendReset(user, req) {
  const token = randomToken();
  const ts = now();
  // 生成新重置链接时自动作废该用户此前未使用的重置 token。
  db.prepare("UPDATE reset_tokens SET used_at=? WHERE user_id=? AND used_at IS NULL").run(ts, user.id);
  db.prepare("INSERT INTO reset_tokens(token_hash,user_id,expires_at) VALUES(?,?,?)").run(sha256(token), user.id, ts + RESET_MINUTES * 60_000);
  const link = resetLink(token, req);
  await sendMail(user.email, "二战杀内测：重置密码", `你好，\n\n请打开以下链接重置密码（${RESET_MINUTES} 分钟内有效，仅限使用一次）：\n${link}\n\n如果这不是你的操作，请忽略此邮件。\n`);
  return link;
}

function originAllowed(req) {
  const configured = process.env.WW2_CORS_ORIGIN;
  if (configured) return configured.split(",").map(s => s.trim()).includes(req.headers.origin || "");
  return true;
}
function cors(req, res) {
  const origin = req.headers.origin || "*";
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
}
function sessionCookie(req, res, token) {
  res.setHeader("Set-Cookie", cookie("ww2_session", token, SESSION_DAYS * 86400));
}

export async function handleAccountRequest(req, res) {
  cors(req, res);
  if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname;
  try {
    if (req.method === "GET" && pathname === "/api/health") return ok(res, { status: "ok", time: now() });

    if (req.method === "POST" && pathname === "/api/register") {
      if (!enforceAuthQps(res)) return;
      const b = await body(req);
      const email = normalizeEmail(b.email);
      const password = String(b.password || "");
      const inviteCode = String(b.inviteCode || "").trim();
      if (!validEmail(email)) return fail(res, 400, "邮箱格式不正确");
      if (password.length < 8) return fail(res, 400, "密码至少 8 位");
      if (!inviteCode) return fail(res, 400, "请输入邀请码");
      const invite = db.prepare("SELECT * FROM invites WHERE code=? AND used_at IS NULL").get(inviteCode);
      if (!invite) return fail(res, 400, "邀请码无效或已使用");
      if (db.prepare("SELECT 1 FROM users WHERE email=?").get(email)) return fail(res, 409, "该邮箱已注册");
      const { salt, hash } = hashPassword(password);
      db.exec("BEGIN");
      try {
        const result = db.prepare("INSERT INTO users(email,password_hash,password_salt,role,invite_code,created_at) VALUES(?,?,?,?,?,?)").run(email, hash, salt, invite.role, inviteCode, now());
        const userId = Number(result.lastInsertRowid);
        db.prepare("UPDATE invites SET used_by=?,used_at=? WHERE code=? AND used_at IS NULL").run(userId, now(), inviteCode);
        db.exec("COMMIT");
        const token = createSession(userId);
        sessionCookie(req, res, token);
        return ok(res, { user: publicUser({ id: userId, email, role: invite.role, nickname: email }), sessionToken: token });
      } catch (e) { db.exec("ROLLBACK"); throw e; }
    }

    if (req.method === "POST" && pathname === "/api/login") {
      if (!enforceAuthQps(res)) return;
      const b = await body(req);
      const email = normalizeEmail(b.email);
      const key = `login:${getClientIp(req)}:${email}`;
      if (!rateLimit(key)) return fail(res, 429, "尝试次数过多，请稍后再试");
      const row = db.prepare("SELECT * FROM users WHERE email=?").get(email);
      if (!row || !verifyPassword(String(b.password || ""), row.password_salt, row.password_hash)) return fail(res, 401, "邮箱或密码错误");
      const token = createSession(Number(row.id));
      sessionCookie(req, res, token);
      return ok(res, { user: publicUser(row), sessionToken: token });
    }

    if (req.method === "POST" && pathname === "/api/logout") {
      const token = extractSessionToken(req);
      if (token) db.prepare("DELETE FROM sessions WHERE token_hash=?").run(sha256(token));
      res.setHeader("Set-Cookie", cookie("ww2_session", "", 0));
      return ok(res, {});
    }

    if (req.method === "GET" && pathname === "/api/me") {
      const user = currentUser(req);
      if (!user) return fail(res, 401, "未登录");
      return ok(res, { user });
    }

    if (req.method === "POST" && pathname === "/api/profile") {
      const user = currentUser(req);
      if (!user) return fail(res, 401, "未登录");
      const b = await body(req);
      const raw = String(b.nickname ?? "").trim();
      if (raw.length > 32) return fail(res, 400, "昵称长度不能超过 32 个字符");
      const stored = raw || null;
      db.prepare("UPDATE users SET nickname=? WHERE id=?").run(stored, user.id);
      return ok(res, { user: publicUser({ ...user, nickname: stored }) });
    }

    if (req.method === "POST" && pathname === "/api/change-password") {
      const user = currentUser(req);
      if (!user) return fail(res, 401, "未登录");
      const b = await body(req);
      const currentPassword = String(b.currentPassword || "");
      const newPassword = String(b.newPassword || "");
      if (!currentPassword) return fail(res, 400, "请输入当前密码");
      if (newPassword.length < 8) return fail(res, 400, "新密码至少 8 位");
      const row = db.prepare("SELECT * FROM users WHERE id=?").get(user.id);
      if (!row || !verifyPassword(currentPassword, row.password_salt, row.password_hash)) {
        return fail(res, 400, "当前密码不正确");
      }
      const { salt, hash } = hashPassword(newPassword);
      db.prepare("UPDATE users SET password_hash=?,password_salt=? WHERE id=?").run(hash, salt, user.id);
      return ok(res, { message: "密码已修改" });
    }

    if (req.method === "POST" && pathname === "/api/forgot-password") {
      if (!enforceAuthQps(res)) return;
      const b = await body(req);
      const email = normalizeEmail(b.email);
      if (!validEmail(email)) return fail(res, 400, "邮箱格式不正确");
      if (!rateLimit(`forgot:${getClientIp(req)}:${email}`, 5, 15 * 60_000)) {
        return fail(res, 429, "发送过于频繁，请稍后再试");
      }
      const row = db.prepare("SELECT * FROM users WHERE email=?").get(email);
      if (row) {
        try { await sendReset(row, req); } catch (e) { console.error("[account] 重置邮件失败", e); }
      }
      return ok(res, { message: `如果该邮箱已注册，重置邮件已发送（${RESET_MINUTES} 分钟内有效）` });
    }

    if (req.method === "GET" && pathname === "/api/reset-password/verify") {
      const token = String(url.searchParams.get("token") || "");
      if (!token) return fail(res, 400, "重置链接无效或已过期");
      const row = db.prepare(
        "SELECT r.expires_at, u.email FROM reset_tokens r JOIN users u ON u.id=r.user_id WHERE r.token_hash=? AND r.used_at IS NULL"
      ).get(sha256(token));
      if (!row || Number(row.expires_at) <= now()) return fail(res, 400, "重置链接无效或已过期");
      return ok(res, { email: row.email, expiresAt: Number(row.expires_at) });
    }

    if (req.method === "POST" && pathname === "/api/reset-password") {
      if (!enforceAuthQps(res)) return;
      const b = await body(req);
      const token = String(b.token || "");
      const password = String(b.password || "");
      if (password.length < 8) return fail(res, 400, "密码至少 8 位");
      const row = db.prepare("SELECT * FROM reset_tokens WHERE token_hash=? AND used_at IS NULL").get(sha256(token));
      if (!row || Number(row.expires_at) <= now()) return fail(res, 400, "重置链接无效或已过期");
      const { salt, hash } = hashPassword(password);
      db.exec("BEGIN");
      try {
        db.prepare("UPDATE users SET password_hash=?,password_salt=? WHERE id=?").run(hash, salt, Number(row.user_id));
        db.prepare("UPDATE reset_tokens SET used_at=? WHERE token_hash=?").run(now(), sha256(token));
        db.prepare("DELETE FROM sessions WHERE user_id=?").run(Number(row.user_id));
        db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); throw e; }
      return ok(res, { message: "密码已重置" });
    }

    if (pathname.startsWith("/api/admin/")) {
      const user = currentUser(req);
      if (!user) return fail(res, 401, "未登录");
      if (user.role !== "admin") return fail(res, 403, "需要管理员权限");

      if (req.method === "GET" && pathname === "/api/admin/invites") {
        const rows = db.prepare("SELECT code, role, created_at FROM invites WHERE used_at IS NULL ORDER BY created_at DESC").all();
        return ok(res, {
          invites: rows.map(r => ({ code: r.code, role: r.role, createdAt: Number(r.created_at) })),
        });
      }
      if (req.method === "POST" && pathname === "/api/admin/invites") {
        const code = newInvite("user", user.id);
        return ok(res, { code });
      }
      if (req.method === "GET" && pathname === "/api/admin/users") {
        const users = db.prepare("SELECT id,email,role,invite_code,created_at FROM users ORDER BY id").all().map(u => ({
          id: Number(u.id), email: u.email, role: u.role, inviteCode: u.invite_code, createdAt: Number(u.created_at),
        }));
        return ok(res, { users });
      }
      const m = pathname.match(/^\/api\/admin\/users\/(\d+)\/reset$/);
      if (req.method === "POST" && m) {
        const row = db.prepare("SELECT * FROM users WHERE id=?").get(Number(m[1]));
        if (!row) return fail(res, 404, "用户不存在");
        let link = "";
        try { link = await sendReset(row, req); } catch (e) { console.error(e); return fail(res, 500, "邮件发送失败"); }
        return ok(res, { message: "重置邮件已发送", link: process.env.WW2_EXPOSE_RESET_LINK === "true" ? link : undefined });
      }
      return fail(res, 404, "接口不存在");
    }

    return fail(res, 404, "接口不存在");
  } catch (e) {
    console.error("[account] 请求失败", e);
    return fail(res, 500, e instanceof Error ? e.message : String(e));
  }
}

const server = http.createServer(handleAccountRequest);

const isMain = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (isMain) {
  const cli = process.argv.find(a => a.startsWith("--invite="));
  if (cli) {
    const role = cli.split("=")[1] === "admin" ? "admin" : "user";
    const code = newInvite(role, null);
    console.log(`邀请码（${role}）：${code}`);
    process.exit(0);
  }

  if (process.argv.includes("--standalone")) {
    server.listen(PORT, HOST, () => {
      console.log(`[account] 独立账户服务（兼容模式）: http://${HOST}:${PORT}`);
      console.log(`[account] DB: ${DB_FILE}`);
    });
  } else {
    console.log("[account] 账户服务已并入游戏服务，请使用 node scripts/ww2-serve.mjs");
    console.log(`[account] 仅需独立运行时加 --standalone；邀请码用 --invite=admin`);
  }
}
