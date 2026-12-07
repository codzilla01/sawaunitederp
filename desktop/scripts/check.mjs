#!/usr/bin/env node
/**
 * فاحص المتطلبات قبل تشغيل/تعبئة تطبيق سطح المكتب.
 * يتحقق من: Node، بناء Next المستقل، الأصول الثابتة، public، قاعدة البيانات، وملف الإعدادات.
 */
import { existsSync, readFileSync, cpSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import net from "node:net";

const here = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(here, "..");
const rootDir = path.resolve(desktopDir, "..");

const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`);
const warn = (m) => console.log(`  \x1b[33m!\x1b[0m ${m}`);
const bad = (m) => console.log(`  \x1b[31m✗\x1b[0m ${m}`);
const head = (m) => console.log(`\n\x1b[1m${m}\x1b[0m`);

let failures = 0;
let warnings = 0;

head("1) بيئة التشغيل");
const major = Number(process.versions.node.split(".")[0]);
if (major >= 20) ok(`Node ${process.versions.node}`);
else {
  bad(`Node ${process.versions.node} — المطلوب 20 أو أحدث`);
  failures++;
}
if (existsSync(path.join(desktopDir, "node_modules", "electron"))) ok("Electron مثبّت في desktop/node_modules");
else {
  warn("Electron غير مثبّت — نفّذ: cd desktop && npm install");
  warnings++;
}

head("2) بناء تطبيق الويب المستقل");
const standalone = path.join(rootDir, ".next", "standalone");
const serverJs = path.join(standalone, "server.js");
if (existsSync(serverJs)) {
  ok(`.next/standalone/server.js موجود`);
} else {
  bad("لا يوجد .next/standalone/server.js — نفّذ من جذر المشروع: npm run build");
  failures++;
}

// next.config.ts يجب أن يحمل output: "standalone"
try {
  const cfg = readFileSync(path.join(rootDir, "next.config.ts"), "utf8");
  if (/output:\s*["']standalone["']/.test(cfg)) ok('next.config.ts يحتوي output: "standalone"');
  else {
    bad('أضف output: "standalone" إلى next.config.ts ثم أعد البناء');
    failures++;
  }
} catch {
  warn("تعذّر قراءة next.config.ts");
  warnings++;
}

// الأصول الثابتة وpublic يجب أن تُنسخ داخل standalone للتشغيل المحلي
const staticSrc = path.join(rootDir, ".next", "static");
const staticDst = path.join(standalone, ".next", "static");
const publicSrc = path.join(rootDir, "public");
const publicDst = path.join(standalone, "public");

if (existsSync(staticSrc)) {
  if (!existsSync(staticDst)) {
    cpSync(staticSrc, staticDst, { recursive: true });
    ok("نُسخ .next/static إلى standalone (مطلوب للتشغيل المحلي)");
  } else ok(".next/static موجود داخل standalone");
} else {
  warn("لا يوجد .next/static — أعد البناء");
  warnings++;
}

if (existsSync(publicSrc)) {
  if (!existsSync(publicDst)) {
    cpSync(publicSrc, publicDst, { recursive: true });
    ok("نُسخ public إلى standalone");
  } else ok("public موجود داخل standalone");
}

head("3) الإعدادات وقاعدة البيانات");
const envFile = path.join(rootDir, ".env");
const cfgFile = path.join(desktopDir, "desktop.config.json");
let dbUrl = process.env.DATABASE_URL;

if (existsSync(cfgFile)) {
  try {
    const parsed = JSON.parse(readFileSync(cfgFile, "utf8"));
    if (parsed.DATABASE_URL) dbUrl = parsed.DATABASE_URL;
    ok(`desktop.config.json مقروء (${Object.keys(parsed).length} مفتاح)`);
  } catch {
    bad("desktop.config.json تالف (JSON غير صالح)");
    failures++;
  }
} else warn("لا يوجد desktop.config.json — انسخ desktop.config.example.json واعتمده");

if (!dbUrl && existsSync(envFile)) {
  const line = readFileSync(envFile, "utf8").split("\n").find((l) => l.startsWith("DATABASE_URL="));
  if (line) dbUrl = line.slice("DATABASE_URL=".length).trim();
}

if (dbUrl) {
  ok(`DATABASE_URL مضبوطة`);
  try {
    const u = new URL(dbUrl);
    const reachable = await new Promise((resolve) => {
      const sock = net.createConnection({ host: u.hostname, port: Number(u.port || 5432), timeout: 2500 });
      sock.once("connect", () => {
        sock.destroy();
        resolve(true);
      });
      sock.once("error", () => resolve(false));
      sock.once("timeout", () => {
        sock.destroy();
        resolve(false);
      });
    });
    if (reachable) ok(`PostgreSQL متاح على ${u.hostname}:${u.port || 5432}`);
    else {
      warn(`لا استجابة من ${u.hostname}:${u.port || 5432} — شغّل قاعدة البيانات قبل الإطلاق`);
      warnings++;
    }
  } catch {
    warn("تعذّر تحليل DATABASE_URL");
    warnings++;
  }
} else {
  bad("DATABASE_URL غير مضبوطة — التطبيق لن يقلع بدونها");
  failures++;
}

if (!process.env.SESSION_SECRET && !existsSync(cfgFile)) {
  warn("SESSION_SECRET غير مضبوط — سيُولَّد ويُحفظ تلقائيًا في مجلد البيانات");
  warnings++;
}

head("4) مجلد البيانات");
const dataDir = process.env.SAWA_DATA_DIR || path.join(rootDir, "data");
if (existsSync(dataDir)) {
  const entries = (() => {
    try {
      return statSync(dataDir).isDirectory();
    } catch {
      return false;
    }
  })();
  ok(`مجلد البيانات: ${dataDir}${entries ? "" : " (غير صالح)"}`);
} else ok(`سيُنشأ مجلد البيانات عند الإقلاع: ${dataDir}`);

head("النتيجة");
if (failures) {
  bad(`${failures} مانعًا — أصلحها ثم أعد الفحص`);
  process.exit(1);
}
if (warnings) {
  warn(`جاهز مع ${warnings} تنبيهًا`);
} else ok("كل المتطلبات مستوفاة");
console.log("\n  التشغيل:      cd desktop && npm start");
console.log("  التعبئة:      cd desktop && npm run dist:win   (أو dist:mac / dist:linux)\n");
