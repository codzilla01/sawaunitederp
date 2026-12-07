import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/**
 * يضمن وجود SESSION_SECRET قبل أي طلب.
 * الأولوية: متغير البيئة ← ملف `<DATA_DIR>/.session-secret` ← توليد سرّ عشوائي وحفظه (0600).
 * بهذا لا يوجد أي سرّ افتراضي معروف، وتبقى الجلسات صالحة عبر إعادة التشغيل.
 */
export function secretFilePath() {
  return path.join(process.env.SAWA_DATA_DIR || "data", ".session-secret");
}

export function ensureSessionSecret(): "env" | "file" | "generated" {
  const fromEnv = process.env.SESSION_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 16) return "env";

  const file = secretFilePath();
  try {
    const existing = fs.readFileSync(file, "utf8").trim();
    if (existing.length >= 32) {
      process.env.SESSION_SECRET = existing;
      return "file";
    }
  } catch {
    /* لا يوجد ملف بعد */
  }

  const secret = randomBytes(48).toString("hex");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${secret}\n`, { mode: 0o600 });
  process.env.SESSION_SECRET = secret;
  return "generated";
}
