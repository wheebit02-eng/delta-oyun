
const express = require("express");
const multer = require("multer");
const crypto = require("crypto");
const path = require("path");
const { createClient } = require("@supabase/supabase-js");

const app = express();
const PORT = process.env.PORT || 3000;
const SESSION_COOKIE = "delta_admin_session";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const BUCKET = process.env.SUPABASE_BUCKET || "delta-game-files";
const MAX_FILE_SIZE = 50 * 1024 * 1024;

const sessions = new Map();
const loginAttempts = new Map();

if (!process.env.ADMIN_USERNAME || !process.env.ADMIN_PASSWORD) {
  console.error("HATA: ADMIN_USERNAME ve ADMIN_PASSWORD ortam değişkenlerini ayarla.");
  process.exit(1);
}

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error("HATA: SUPABASE_URL ve SUPABASE_SERVICE_ROLE_KEY ortam değişkenlerini ayarla.");
  process.exit(1);
}

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } }
);

const ADMIN_USERNAME = process.env.ADMIN_USERNAME;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

async function readGames() {
  const { data, error } = await supabase
    .from("delta_games")
    .select("id,data")
    .order("id", { ascending: true });

  if (error) throw error;
  return (data || []).map(row => ({ ...row.data, id: row.id }));
}

function safeEqual(a, b) {
  const aa = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return aa.length === bb.length && crypto.timingSafeEqual(aa, bb);
}

function getSession(req) {
  const token = (req.headers.cookie || "")
    .split(";")
    .map(x => x.trim())
    .find(x => x.startsWith(SESSION_COOKIE + "="))
    ?.slice(SESSION_COOKIE.length + 1);

  if (!token) return false;

  const expiry = sessions.get(token);

  if (!expiry || expiry < Date.now()) {
    sessions.delete(token);
    return false;
  }

  return true;
}

function requireAdmin(req, res, next) {
  if (!getSession(req)) {
    return res.status(401).json({ error: "Yönetici girişi gerekli." });
  }
  next();
}

function setSessionCookie(res, token) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";

  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_MS / 1000}${secure}`
  );
}

function clearSessionCookie(res) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";

  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`
  );
}

function publicFilePath(id, type, originalName) {
  const ext = path.extname(originalName).toLowerCase();
  return `${id}/${type}${ext}`;
}

async function uploadToStorage(file, id, type) {
  if (!file) return "";

  const objectPath = publicFilePath(id, type, file.originalname);

  const contentType = type === "browser"
    ? "text/html; charset=utf-8"
    : type === "thumbnail"
      ? file.mimetype
      : (file.mimetype || "application/octet-stream");

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(objectPath, file.buffer, {
      contentType,
      upsert: true
    });

  if (error) throw error;

  return objectPath;
}

function getPublicFileUrl(objectPath) {
  if (!objectPath) return "";

  const { data } = supabase.storage
    .from(BUCKET)
    .getPublicUrl(objectPath);

  return data.publicUrl;
}

app.use(express.json({ limit: "20kb" }));

app.use(express.static(path.join(__dirname, "public")));

app.get("/api/admin/session", (req, res) => {
  res.json({ authenticated: getSession(req) });
});

app.post("/api/admin/login", (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();

  const record = loginAttempts.get(ip) || {
    count: 0,
    until: now + 15 * 60 * 1000
  };

  if (record.until < now) {
    record.count = 0;
    record.until = now + 15 * 60 * 1000;
  }

  if (record.count >= 8) {
    return res.status(429).json({
      error: "Çok fazla deneme. 15 dakika sonra tekrar dene."
    });
  }

  const { username, password } = req.body || {};

  if (
    !safeEqual(username || "", ADMIN_USERNAME) ||
    !safeEqual(password || "", ADMIN_PASSWORD)
  ) {
    record.count++;
    loginAttempts.set(ip, record);

    return res.status(401).json({
      error: "Yönetici adı veya şifre hatalı."
    });
  }

  loginAttempts.delete(ip);

  const token = crypto.randomBytes(32).toString("hex");

  sessions.set(token, now + SESSION_TTL_MS);
  setSessionCookie(res, token);

  res.json({ ok: true });
});

app.post("/api/admin/logout", (req, res) => {
  const token = (req.headers.cookie || "")
    .split(";")
    .map(x => x.trim())
    .find(x => x.startsWith(SESSION_COOKIE + "="))
    ?.slice(SESSION_COOKIE.length + 1);

  if (token) sessions.delete(token);

  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get("/api/games", async (req, res, next) => {
  try {
    res.json(await readGames());
  } catch (e) {
    next(e);
  }
});

const upload = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 3
  },

  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();

    const valid =
      file.fieldname === "browserFile"
        ? [".html", ".htm"].includes(ext)
        : file.fieldname === "pcFile"
          ? [".zip", ".exe", ".msi", ".7z"].includes(ext)
          : file.fieldname === "thumbnail"
            ? [".png", ".jpg", ".jpeg", ".webp"].includes(ext) &&
              ["image/png", "image/jpeg", "image/webp"].includes(file.mimetype)
            : false;

    cb(valid ? null : new Error("Desteklenmeyen dosya türü."), valid);
  }
});

app.post(
  "/api/games",
  requireAdmin,
  upload.fields([
    { name: "browserFile", maxCount: 1 },
    { name: "pcFile", maxCount: 1 },
    { name: "thumbnail", maxCount: 1 }
  ]),
  async (req, res, next) => {
    const uploadedPaths = [];

    try {
      const {
        name,
        desc,
        category,
        icon,
        downloadUrl,
        browserUrl
      } = req.body;

      if (
        !name ||
        name.trim().length < 2 ||
        !desc ||
        desc.trim().length < 5
      ) {
        return res.status(400).json({
          error: "Oyun adı ve açıklaması gerekli."
        });
      }

      const games = await readGames();

      if (
        games.some(
          g =>
            g.name.toLocaleLowerCase("tr") ===
            name.trim().toLocaleLowerCase("tr")
        )
      ) {
        return res.status(409).json({
          error: "Bu isimde bir oyun zaten var."
        });
      }

      const id =
        games.reduce((m, g) => Math.max(m, Number(g.id) || 0), 0) + 1;

      const browser = req.files?.browserFile?.[0];
      const pc = req.files?.pcFile?.[0];
      const thumbnail = req.files?.thumbnail?.[0];

      const browserPath = await uploadToStorage(browser, id, "browser");
      if (browserPath) uploadedPaths.push(browserPath);

      const pcPath = await uploadToStorage(pc, id, "pc");
      if (pcPath) uploadedPaths.push(pcPath);

      const thumbnailPath = await uploadToStorage(
        thumbnail,
        id,
        "thumbnail"
      );

      if (thumbnailPath) uploadedPaths.push(thumbnailPath);

      const game = {
        id,
        name: name.trim(),
        desc: desc.trim(),
        category: category || "Macera",
        icon: icon || "🎮",
        price: "Ücretsiz",
        badge: (category || "Macera").toLocaleUpperCase("tr"),

        downloadUrl: downloadUrl || "",
        browserUrl: browserUrl || "",

        browserFileName: browser ? browser.originalname : "",
        pcFileName: pc ? pc.originalname : "",

        thumbnailFileName: thumbnail ? thumbnail.originalname : "",
        thumbnailUrl: thumbnailPath
          ? getPublicFileUrl(thumbnailPath)
          : ""
      };

      const { error } = await supabase
        .from("delta_games")
        .insert({ id, data: game });

      if (error) throw error;

      res.status(201).json(game);
    } catch (e) {
      if (uploadedPaths.length) {
        await supabase.storage.from(BUCKET).remove(uploadedPaths);
      }

      next(e);
    }
  }
);

app.get("/api/thumbnails/:id", async (req, res, next) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id)) return res.sendStatus(404);

    const game = (await readGames()).find(g => g.id === id);

    if (!game || !game.thumbnailFileName) {
      return res.sendStatus(404);
    }

    const objectPath = publicFilePath(
      id,
      "thumbnail",
      game.thumbnailFileName
    );

    const { data, error } = await supabase.storage
      .from(BUCKET)
      .download(objectPath);

    if (error || !data) return res.sendStatus(404);

    const buffer = Buffer.from(await data.arrayBuffer());

    res.setHeader(
      "Content-Type",
      game.thumbnailFileName.toLowerCase().endsWith(".png")
        ? "image/png"
        : game.thumbnailFileName.toLowerCase().endsWith(".webp")
          ? "image/webp"
          : "image/jpeg"
    );

    res.setHeader("Cache-Control", "public, max-age=86400");
    res.setHeader("X-Content-Type-Options", "nosniff");

    res.send(buffer);
  } catch (e) {
    next(e);
  }
});

app.get("/uploads/:id/:type", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const type = req.params.type;

    if (!Number.isInteger(id) || !["browser", "pc"].includes(type)) {
      return res.sendStatus(404);
    }

    const game = (await readGames()).find(g => g.id === id);

    if (!game) return res.sendStatus(404);

    const original =
      type === "browser" ? game.browserFileName : game.pcFileName;

    if (!original) return res.sendStatus(404);

    const objectPath = publicFilePath(id, type, original);

    const { data, error } = await supabase.storage
      .from(BUCKET)
      .download(objectPath);

    if (error || !data) return res.sendStatus(404);

    const buffer = Buffer.from(await data.arrayBuffer());

    if (type === "browser") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Content-Disposition", "inline");
      res.setHeader("X-Content-Type-Options", "nosniff");

      return res.send(buffer);
    }

    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${encodeURIComponent(path.basename(original))}"`
    );

    res.send(buffer);
  } catch (e) {
    next(e);
  }
});

app.delete("/api/games/:id", requireAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);

    const games = await readGames();
    const game = games.find(g => g.id === id);

    if (!game) return res.sendStatus(404);

    const paths = [];

    if (game.browserFileName) {
      paths.push(publicFilePath(id, "browser", game.browserFileName));
    }

    if (game.pcFileName) {
      paths.push(publicFilePath(id, "pc", game.pcFileName));
    }

    if (game.thumbnailFileName) {
      paths.push(publicFilePath(id, "thumbnail", game.thumbnailFileName));
    }

    if (paths.length) {
      const { error } = await supabase.storage
        .from(BUCKET)
        .remove(paths);

      if (error) throw error;
    }

    const { error } = await supabase
      .from("delta_games")
      .delete()
      .eq("id", id);

    if (error) throw error;

    res.sendStatus(204);
  } catch (e) {
    next(e);
  }
});

app.use((err, req, res, next) => {
  console.error(err);

  const message =
    err.code === "LIMIT_FILE_SIZE"
      ? "Dosya 50 MB sınırını aşıyor."
      : err.message || "İstek işlenemedi.";

  res.status(400).json({ error: message });
});

app.listen(PORT, () => {
  console.log(`Delta Oyun hazır: http://localhost:${PORT}`);
});
