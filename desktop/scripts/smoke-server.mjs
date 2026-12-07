#!/usr/bin/env node
/**
 * اختبار دخاني للخادم المضمّن — يحاكي ما يفعله Electron حرفيًا:
 * يشغّل .next/standalone/server.js على منفذ حر، ينتظر /api/health،
 * يسجّل الدخول، يتصفح الصفحات، ثم يوقف العملية.
 *
 *   node desktop/scripts/smoke-server.mjs
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync, cpSync } from "node:fs";
import path from "node:path";
import net from "node:net";
import http from "node:http";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const appDir = path.join(root, ".next", "standalone");

const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`);
const bad = (m) => {
  console.log(`  \x1b[31m✗\x1b[0m ${m}`);
  failures++;
};
let failures = 0;

/* ---------------------------------- المتطلبات ---------------------------------- */
console.log("\n\x1b[1m1) متطلبات الخادم المضمّن\x1b[0m");
if (!existsSync(path.join(appDir, "server.js"))) {
  bad(".next/standalone/server.js غير موجود — نفّذ: npm run build");
  process.exit(1);
}
ok("server.js موجود");

if (!existsSync(path.join(appDir, ".next", "static"))) {
  if (existsSync(path.join(root, ".next", "static"))) {
    cpSync(path.join(root, ".next", "static"), path.join(appDir, ".next", "static"), { recursive: true });
    ok("نُسخ .next/static إلى standalone");
  } else bad(".next/static مفقود");
} else ok(".next/static داخل standalone");

if (!existsSync(path.join(appDir, "public")) && existsSync(path.join(root, "public"))) {
  cpSync(path.join(root, "public"), path.join(appDir, "public"), { recursive: true });
  ok("نُسخ public إلى standalone");
}

/* ---------------------------------- الإعدادات ---------------------------------- */
let dbUrl = process.env.DATABASE_URL;
if (!dbUrl && existsSync(path.join(root, ".env"))) {
  const line = readFileSync(path.join(root, ".env"), "utf8").split("\n").find((l) => l.startsWith("DATABASE_URL="));
  if (line) dbUrl = line.slice(13).trim();
}
if (!dbUrl) {
  bad("DATABASE_URL غير متوفرة — لا يمكن تشغيل الخادم المضمّن");
  process.exit(1);
}
ok("DATABASE_URL متوفرة");

const dataDir = path.join(root, "data", "desktop-smoke");
const freePort = () =>
  new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });

const port = await freePort();
const baseUrl = `http://127.0.0.1:${port}`;

/* ----------------------------------- الإقلاع ----------------------------------- */
console.log("\n\x1b[1m2) إقلاع الخادم كما يفعل Electron\x1b[0m");
const child = spawn(process.execPath, [path.join(appDir, "server.js")], {
  cwd: appDir,
  env: {
    ...process.env,
    NODE_ENV: "production",
    PORT: String(port),
    HOSTNAME: "127.0.0.1",
    DATABASE_URL: dbUrl,
    SAWA_DATA_DIR: dataDir,
    SAWA_DESKTOP: "1",
    SESSION_SECRET: crypto.randomBytes(32).toString("hex"),
    CRON_SECRET: crypto.randomBytes(18).toString("base64url"),
  },
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: true,
});

let serverLog = "";
child.stdout.on("data", (d) => (serverLog += d.toString()));
child.stderr.on("data", (d) => (serverLog += d.toString()));

const waitHealth = (timeoutMs = 45000) =>
  new Promise((resolve, reject) => {
    const deadline = Date.now() + timeoutMs;
    const attempt = () => {
      const req = http.get(`${baseUrl}/api/health`, (res) => {
        res.resume();
        res.statusCode === 200 ? resolve(Date.now()) : retry();
      });
      req.on("error", retry);
      req.setTimeout(2000, () => {
        req.destroy();
        retry();
      });
    };
    const retry = () => {
      if (child.exitCode !== null) return reject(new Error(`خرج الخادم مبكرًا (code=${child.exitCode})\n${serverLog.slice(-600)}`));
      if (Date.now() > deadline) return reject(new Error(`انتهت المهلة\n${serverLog.slice(-600)}`));
      setTimeout(attempt, 350);
    };
    attempt();
  });

const t0 = Date.now();
try {
  await waitHealth();
  ok(`/api/health استجاب في ${Date.now() - t0} مللي ثانية على المنفذ ${port}`);
} catch (e) {
  bad(e.message);
  child.kill("SIGKILL");
  process.exit(1);
}

/* ---------------------------------- الاختبارات ---------------------------------- */
console.log("\n\x1b[1m3) الوظائف عبر الخادم المضمّن\x1b[0m");

const form = (o) => {
  const f = new FormData();
  for (const k in o) f.append(k, o[k]);
  return f;
};

// أصول PWA عامة
for (const asset of ["/manifest.webmanifest", "/sw.js", "/offline.html", "/icon"]) {
  const r = await fetch(`${baseUrl}${asset}`);
  const ct = r.headers.get("content-type") || "";
  r.status === 200 ? ok(`${asset} → 200 (${ct.split(";")[0]})`) : bad(`${asset} → ${r.status}`);
}

// الحماية: الصفحات محمية بلا جلسة
const guarded = await fetch(`${baseUrl}/dashboard`, { redirect: "manual" });
guarded.status === 307 && (guarded.headers.get("location") || "").startsWith("/login")
  ? ok("الحماية تعمل: /dashboard → /login بلا جلسة")
  : bad(`الحماية: /dashboard أعاد ${guarded.status}`);

// الدخول
// قاعدة فارغة ⇒ نمرّ بالإعداد الأولي (/setup) بحساب اختبار، وإلا نستخدم SMOKE_EMAIL / SMOKE_PASSWORD
const SMOKE_EMAIL = process.env.SMOKE_EMAIL || "smoke@example.com";
const SMOKE_PASSWORD = process.env.SMOKE_PASSWORD || "Smoke-Test-Pass-2026!";
const setupPage = await fetch(`${baseUrl}/setup`, { redirect: "manual" });
if (setupPage.status === 200) {
  const s = await fetch(`${baseUrl}/api/setup`, {
    method: "POST",
    redirect: "manual",
    body: form({ company: "Smoke", name: "Smoke", email: SMOKE_EMAIL, password: SMOKE_PASSWORD, confirm: SMOKE_PASSWORD, token: process.env.SETUP_TOKEN || "" }),
  });
  s.status === 303 ? ok("الإعداد الأولي: أُنشئ حساب المدير") : bad(`الإعداد الأولي: ${s.status}`);
}
const loginRes = await fetch(`${baseUrl}/api/login`, {
  method: "POST",
  redirect: "manual",
  body: form({ email: SMOKE_EMAIL, password: SMOKE_PASSWORD, next: "/dashboard" }),
});
const cookie = (loginRes.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
if (loginRes.status === 303 && cookie) ok("تسجيل الدخول نجح واستُلمت كوكي الجلسة");
else bad(`تسجيل الدخول: ${loginRes.status} ${cookie ? "" : "(بلا كوكي)"}`);

if (cookie) {
  const H = { Cookie: cookie };
  const pages = ["/dashboard", "/clients", "/contracts", "/payments", "/invoices", "/notifications", "/leads", "/catalog", "/tasks", "/reports", "/settings", "/system"];
  let good = 0;
  for (const p of pages) {
    const r = await fetch(`${baseUrl}${p}`, { headers: H });
    if (r.status === 200) good++;
    else bad(`${p} → ${r.status}`);
  }
  if (good === pages.length) ok(`كل الصفحات الـ${pages.length} أعادت 200 داخل الخادم المضمّن`);

  const st = await (await fetch(`${baseUrl}/api/selftest`, { headers: H })).json();
  st.ok ? ok(`الفحوصات الداخلية ${st.passed}/${st.total}`) : bad(`الفحوصات الداخلية: ${st.failed} فشل`);

  // مجلد البيانات المعزول
  ok(`SAWA_DATA_DIR موجَّه إلى ${dataDir}`);
}

/* ----------------------------------- الإيقاف ----------------------------------- */
console.log("\n\x1b[1m4) الإيقاف النظيف\x1b[0m");
child.kill("SIGTERM");
const exited = await new Promise((resolve) => {
  const timer = setTimeout(() => {
    child.kill("SIGKILL");
    resolve("SIGKILL بعد مهلة");
  }, 5000);
  child.once("exit", (code, signal) => {
    clearTimeout(timer);
    resolve(`code=${code} signal=${signal}`);
  });
});
ok(`توقّف الخادم (${exited})`);

console.log(`\n\x1b[1mالنتيجة:\x1b[0m ${failures === 0 ? "\x1b[32mالخادم المضمّن يعمل بالكامل — جاهز للتعبئة في Electron/Tauri\x1b[0m" : `\x1b[31m${failures} إخفاقًا\x1b[0m`}\n`);
process.exit(failures === 0 ? 0 : 1);
