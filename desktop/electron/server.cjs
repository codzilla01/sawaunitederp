/**
 * إدارة خادم Next.js المستقل داخل تطبيق سطح المكتب.
 * ---------------------------------------------------
 * وضعان:
 *  1) مضمّن (افتراضي): يشغّل .next/standalone/server.js محليًا على منفذ حر.
 *  2) عن بُعد: إن ضُبط SAWA_REMOTE_URL يفتح التطبيق على الخادم المستضاف بلا تشغيل محلي.
 *
 * الإعدادات تُقرأ من (بالترتيب): متغيرات البيئة ← ملف desktop.config.json
 * ما يجعل النشر لدى غير التقنيين ممكنًا بملف واحد.
 */
const { spawn } = require("node:child_process");
const net = require("node:net");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { app } = require("electron");

let child = null;
let info = { running: false, url: null, port: null, appDir: null, remote: false, pid: null };

const KEYS_TO_PASS = [
  "DATABASE_URL",
  "APP_URL",
  "SETUP_TOKEN",
  "TRUST_PROXY",
  "BACKUP_RETENTION_COUNT",
  "DISABLE_SCHEDULER",
  "DATABASE_SSL",
  "PG_POOL_MAX",
  "SESSION_SECRET",
  "CRON_SECRET",
  "SAWA_DATA_DIR",
  "S3_BUCKET",
  "S3_REGION",
  "S3_ACCESS_KEY",
  "S3_SECRET_KEY",
  "S3_ENDPOINT",
  "ETA_ENV",
  "ETA_CLIENT_ID",
  "ETA_CLIENT_SECRET",
  "ETA_TIN",
  "ETA_BRANCH_ID",
  "ETA_ACTIVITY_CODE",
  "ETA_SIGNER_URL",
  "ETA_SIGNER_TOKEN",
  "ETA_CALLBACK_SECRET",
  "ETA_CALLBACK_URL",
  "WHATSAPP_TOKEN",
  "WHATSAPP_PHONE_ID",
  "WHATSAPP_TEST_TO",
  "RESEND_API_KEY",
  "MAIL_FROM",
  "MAIL_TEST_TO",
];

/** يقرأ ملف إعدادات اختياريًا ويحقن مفاتيحه في بيئة العملية الفرعية */
function loadConfigFile() {
  const candidates = [
    process.env.SAWA_DESKTOP_CONFIG,
    path.join(app?.getPath?.("userData") ?? ".", "desktop.config.json"),
    path.join(__dirname, "..", "desktop.config.json"),
  ].filter(Boolean);

  for (const file of candidates) {
    try {
      if (!fs.existsSync(file)) continue;
      const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
      const out = {};
      for (const k of KEYS_TO_PASS) {
        if (typeof parsed[k] === "string" && parsed[k].trim()) out[k] = parsed[k].trim();
      }
      return { file, values: out };
    } catch {
      /* ملف تالف — نتجاهله ونعتمد على البيئة */
    }
  }
  return { file: null, values: {} };
}

/**
 * يضمن سرًّا ثابتًا لتوقيع الجلسات بلا إعداد يدوي:
 * إن لم يُضبط SESSION_SECRET (بيئة أو ملف إعدادات) يُولَّد مرة واحدة ويُحفظ
 * في مجلد بيانات المستخدم، فتبقى الجلسات صالحة بين إقلاع وإغلاق التطبيق.
 */
function ensureSecrets(values) {
  const out = { ...values };
  const notes = [];
  if (!out.SESSION_SECRET && !process.env.SESSION_SECRET) {
    const file = path.join(app.getPath("userData"), "session-secret.txt");
    try {
      if (fs.existsSync(file)) {
        const saved = fs.readFileSync(file, "utf8").trim();
        if (saved.length >= 32) out.SESSION_SECRET = saved;
      }
      if (!out.SESSION_SECRET) {
        out.SESSION_SECRET = require("node:crypto").randomBytes(32).toString("hex");
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, out.SESSION_SECRET, { mode: 0o600 });
        notes.push(`وُلّد SESSION_SECRET وحُفظ في ${file}`);
      }
    } catch (e) {
      notes.push(`تعذّر حفظ سر الجلسات: ${e.message}`);
    }
  }
  if (!out.CRON_SECRET && !process.env.CRON_SECRET) {
    out.CRON_SECRET = require("node:crypto").randomBytes(18).toString("base64url");
    notes.push("وُلّد CRON_SECRET لهذه الجلسة (اضبطه في desktop.config.json للجدولة الخارجية)");
  }
  return { values: out, notes };
}

/** يجد منفذًا حرًا */
function freePort(preferred) {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", (e) => (preferred ? resolve(0) : reject(e)));
    srv.listen(preferred || 0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

/** ينتظر استجابة /api/health */
function waitForHealth(url, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(`${url}/api/health`, (res) => {
        res.resume();
        if (res.statusCode === 200) return resolve(url);
        retry();
      });
      req.on("error", retry);
      req.setTimeout(2500, () => {
        req.destroy();
        retry();
      });
    };
    const retry = () => {
      if (Date.now() > deadline) return reject(new Error(`انتهت مهلة انتظار الخادم المحلي على ${url}`));
      setTimeout(attempt, 400);
    };
    attempt();
  });
}

async function startServer({ appDir, dev = false }) {
  // الوضع عن بُعد
  const remote = process.env.SAWA_REMOTE_URL;
  if (remote) {
    info = { running: true, url: remote.replace(/\/$/, ""), port: null, appDir: null, remote: true, pid: null };
    return info;
  }

  const { file, values: fileValues } = loadConfigFile();
  const { values, notes } = ensureSecrets(fileValues);
  for (const note of notes) console.warn(`[sawa-desktop] ${note}`);
  const host = process.env.SAWA_DESKTOP_HOST || "127.0.0.1";
  const preferred = Number(process.env.SAWA_DESKTOP_PORT || 0);
  const port = await freePort(preferred);
  if (preferred && !port) throw new Error(`المنفذ ${preferred} غير متاح`);

  const env = {
    ...process.env,
    ...values,
    NODE_ENV: "production",
    PORT: String(port),
    HOSTNAME: host,
    SAWA_DATA_DIR: process.env.SAWA_DATA_DIR,
    SAWA_DESKTOP: "1",
  };

  if (!env.DATABASE_URL) {
    throw new Error(
      [
        "لم تُضبط DATABASE_URL.",
        "",
        file ? `الملف المقروء: ${file}` : "لا يوجد ملف desktop.config.json",
        "",
        "أنشئ ملف desktop/desktop.config.json بالصيغة:",
        '{ "DATABASE_URL": "postgresql://postgres:postgres@127.0.0.1:5432/app_db" }',
      ].join("\n"),
    );
  }

  child = spawn(process.execPath, [path.join(appDir, "server.js")], {
    cwd: appDir,
    env,
    stdio: dev ? "inherit" : ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  if (!dev) {
    const logFile = path.join(app.getPath("userData"), "server.log");
    const stream = fs.createWriteStream(logFile, { flags: "a" });
    stream.write(`\n=== ${new Date().toISOString()} إقلاع الخادم على المنفذ ${port} ===\n`);
    child.stdout?.pipe(stream);
    child.stderr?.pipe(stream);
  }

  child.on("exit", (code, signal) => {
    info.running = false;
    if (code !== 0 && code !== null && !stopping) {
      info.lastError = `خرج الخادم unexpectedly (code=${code} signal=${signal ?? "-"})`;
    }
    child = null;
  });

  const url = `http://${host}:${port}`;
  await waitForHealth(url);

  info = { running: true, url, port, appDir, remote: false, pid: child?.pid ?? null, configFile: file };
  return info;
}

let stopping = false;

async function stopServer() {
  stopping = true;
  const proc = child;
  child = null;
  info.running = false;
  if (!proc || proc.killed) return;
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      try {
        proc.kill("SIGKILL");
      } catch {
        /* انتهت */
      }
      resolve();
    }, 4000);
    proc.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    try {
      proc.kill("SIGTERM");
    } catch {
      clearTimeout(timer);
      resolve();
    }
  });
}

function serverInfo() {
  return { ...info };
}

module.exports = { startServer, stopServer, serverInfo, loadConfigFile };
