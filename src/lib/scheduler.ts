import { desc } from "drizzle-orm";
import { db } from "@/db";
import { backups } from "@/db/schema";
import { performBackup } from "./backup";
import { shouldRunBackup } from "./ops";

/**
 * مُجدوِل داخلي بسيط (نسخة تطبيق واحدة): يفحص كل 15 دقيقة ويأخذ نسخة احتياطية إن تجاوز عمر آخر نسخة النافذة.
 * يُعطَّل بـ DISABLE_SCHEDULER=1 (مثلًا عند الاعتماد على cron خارجي أو تشغيل أكثر من نسخة).
 * بديل عن الفحص داخل layout الذي كان يعمل مع كل طلب صفحة.
 */
const TICK_MS = 15 * 60 * 1000;

const g = globalThis as typeof globalThis & { __sawaScheduler?: ReturnType<typeof setInterval> };

async function tick() {
  try {
    const [last] = await db.select({ at: backups.createdAt }).from(backups).orderBy(desc(backups.createdAt)).limit(1);
    if (shouldRunBackup(last?.at ?? null)) {
      const res = await performBackup("مُجدوِل النسخ التلقائي");
      if (!res.ok) console.error("[scheduler] backup failed:", res.error);
      else console.log(`[scheduler] backup ${res.name} (${res.rows} rows)`);
    }
  } catch (e) {
    console.error("[scheduler] tick failed:", e instanceof Error ? e.message : e);
  }
}

export function startScheduler() {
  if (g.__sawaScheduler) return;
  if (["1", "true", "yes"].includes((process.env.DISABLE_SCHEDULER ?? "").toLowerCase())) return;
  const timer = setInterval(tick, TICK_MS);
  timer.unref?.();
  g.__sawaScheduler = timer;
  // فحص أول بعد دقيقة من الإقلاع (لا نزاحم ترحيلات الإقلاع)
  setTimeout(tick, 60_000).unref?.();
}
