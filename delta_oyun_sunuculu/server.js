const express = require("express");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, "data");
const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
const DB_FILE = path.join(DATA_DIR, "games.json");
const SESSION_COOKIE = "delta_admin_session";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const sessions = new Map();
const loginAttempts = new Map();
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

if (!process.env.ADMIN_USERNAME || !process.env.ADMIN_PASSWORD) {
  console.error("HATA: ADMIN_USERNAME ve ADMIN_PASSWORD ortam değişkenlerini ayarla.");
  process.exit(1);
}
const ADMIN_USERNAME = process.env.ADMIN_USERNAME;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

function readGames() {
  try { return JSON.parse(fs.readFileSync(DB_FILE, "utf8")); }
  catch { return []; }
}
function writeGames(games) {
  const temp = DB_FILE + ".tmp";
  fs.writeFileSync(temp, JSON.stringify(games, null, 2));
  fs.renameSync(temp, DB_FILE);
}
function safeEqual(a, b) {
  const aa = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return aa.length === bb.length && crypto.timingSafeEqual(aa, bb);
}
function getSession(req) {
  const token = (req.headers.cookie || "").split(";").map(x => x.trim())
    .find(x => x.startsWith(SESSION_COOKIE + "="))?.slice(SESSION_COOKIE.length + 1);
  if (!token) return false;
  const expiry = sessions.get(token);
  if (!expiry || expiry < Date.now()) { sessions.delete(token); return false; }
  return true;
}
function requireAdmin(req, res, next) {
  if (!getSession(req)) return res.status(401).json({ error: "Yönetici girişi gerekli." });
  next();
}
function setSessionCookie(res, token) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_MS/1000}${secure}`);
}
function clearSessionCookie(res) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`);
}

app.use(express.json({ limit: "20kb" }));
app.use(express.static(path.join(__dirname, "public")));
app.get("/api/admin/session", (req, res) => res.json({ authenticated: getSession(req) }));
app.post("/api/admin/login", (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const record = loginAttempts.get(ip) || { count: 0, until: now + 15 * 60 * 1000 };
  if (record.until < now) { record.count = 0; record.until = now + 15 * 60 * 1000; }
  if (record.count >= 8) return res.status(429).json({ error: "Çok fazla deneme. 15 dakika sonra tekrar dene." });
  const { username, password } = req.body || {};
  if (!safeEqual(username || "", ADMIN_USERNAME) || !safeEqual(password || "", ADMIN_PASSWORD)) {
    record.count++; loginAttempts.set(ip, record);
    return res.status(401).json({ error: "Yönetici adı veya şifre hatalı." });
  }
  loginAttempts.delete(ip);
  const token = crypto.randomBytes(32).toString("hex");
  sessions.set(token, now + SESSION_TTL_MS);
  setSessionCookie(res, token);
  res.json({ ok: true });
});
app.post("/api/admin/logout", (req, res) => {
  const token = (req.headers.cookie || "").split(";").map(x => x.trim())
    .find(x => x.startsWith(SESSION_COOKIE + "="))?.slice(SESSION_COOKIE.length + 1);
  if (token) sessions.delete(token);
  clearSessionCookie(res);
  res.json({ ok: true });
});
app.get("/api/games", (req, res) => res.json(readGames()));

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(UPLOAD_DIR, String(req.gameId));
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => cb(null, file.fieldname + path.extname(file.originalname).toLowerCase())
});
const upload = multer({
  storage,
  limits: { fileSize: 300 * 1024 * 1024, files: 2 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const valid = file.fieldname === "browserFile" ? [".html", ".htm"].includes(ext)
      : [".zip", ".exe", ".msi", ".7z"].includes(ext);
    cb(valid ? null : new Error("Desteklenmeyen dosya türü."), valid);
  }
});

app.post("/api/games", requireAdmin, (req, res, next) => {
  const games = readGames();
  req.gameId = games.reduce((m, g) => Math.max(m, g.id), 0) + 1;
  next();
}, upload.fields([{ name: "browserFile", maxCount: 1 }, { name: "pcFile", maxCount: 1 }]), (req, res) => {
  const { name, desc, category, icon, downloadUrl, browserUrl } = req.body;
  if (!name || name.trim().length < 2 || !desc || desc.trim().length < 5)
    return res.status(400).json({ error: "Oyun adı ve açıklaması gerekli." });
  const games = readGames();
  if (games.some(g => g.name.toLocaleLowerCase("tr") === name.trim().toLocaleLowerCase("tr")))
    return res.status(409).json({ error: "Bu isimde bir oyun zaten var." });
  const browser = req.files?.browserFile?.[0];
  const pc = req.files?.pcFile?.[0];
  const game = {
    id: req.gameId, name: name.trim(), desc: desc.trim(), category: category || "Macera",
    icon: icon || "🎮", price: "Ücretsiz", badge: (category || "Macera").toLocaleUpperCase("tr"),
    downloadUrl: downloadUrl || "", browserUrl: browserUrl || "",
    browserFileName: browser ? browser.originalname : "",
    pcFileName: pc ? pc.originalname : ""
  };
  games.push(game); writeGames(games); res.status(201).json(game);
});

app.get("/uploads/:id/:type", (req, res) => {
  const id = Number(req.params.id), type = req.params.type;
  if (!["browser", "pc"].includes(type)) return res.sendStatus(404);
  const game = readGames().find(g => g.id === id);
  if (!game) return res.sendStatus(404);
  const original = type === "browser" ? game.browserFileName : game.pcFileName;
  if (!original) return res.sendStatus(404);
  const file = path.join(UPLOAD_DIR, String(id), type + path.extname(original).toLowerCase());
  if (!fs.existsSync(file)) return res.sendStatus(404);
  if (type === "browser") {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Content-Disposition", "inline");
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.sendFile(file);
  }
  return res.download(file, path.basename(original));
});

app.delete("/api/games/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id), games = readGames();
  if (!games.some(g => g.id === id)) return res.sendStatus(404);
  writeGames(games.filter(g => g.id !== id));
  fs.rmSync(path.join(UPLOAD_DIR, String(id)), { recursive: true, force: true });
  res.sendStatus(204);
});
app.use((err, req, res, next) => {
  console.error(err);
  res.status(400).json({ error: err.message || "İstek işlenemedi." });
});
app.listen(PORT, () => console.log(`Delta Oyun hazır: http://localhost:${PORT}`));
