import { ensureSessionSecret } from "@/lib/bootstrap-env";

let started = false;

/** مهام الإقلاع: السرّ ← ترحيلات القاعدة ← المُجدوِل. أي فشل في الترحيل يوقف التشغيل (لا نخدم على مخطط ناقص). */
export async function runStartup() {
  if (started) return;
  started = true;

  const how = ensureSessionSecret();
  if (how === "generated") console.log("[startup] تم توليد SESSION_SECRET وحفظه في مجلد البيانات");

  if (!process.env.DATABASE_URL) {
    console.error("[startup] DATABASE_URL غير مضبوط");
    return;
  }

  if (!["1", "true", "yes"].includes((process.env.SKIP_MIGRATIONS ?? "").toLowerCase())) {
    const { pool } = await import("@/db");
    const { runMigrations } = await import("@/lib/migrate");
    try {
      const res = await runMigrations(pool);
      console.log(`[startup] ترحيلات القاعدة تمت (${res.mode})`);
    } catch (e) {
      console.error("[startup] فشل ترحيل قاعدة البيانات:", e instanceof Error ? e.message : e);
      throw e;
    }
  }

  const { startScheduler } = await import("@/lib/scheduler");
  startScheduler();
}
