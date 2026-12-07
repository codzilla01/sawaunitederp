import { isCronRequest } from "@/lib/server-security";
import { db } from "@/db";
import { activityLogs } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { canAdmin } from "@/lib/domain";
import { performBackup } from "@/lib/backup";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * إنشاء نسخة احتياطية كاملة.
 *  - من الواجهة: جلسة مستخدم بدور «مدير المنظومة».
 *  - من cron خارجي: ترويسة x-cron-secret مطابقة لـ CRON_SECRET (بلا جلسة).
 */
export async function POST(req: Request) {
  const byCron = isCronRequest(req);

  let actor = "cron";
  if (!byCron) {
    const user = await getCurrentUser();
    if (!user || !canAdmin(user.role)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
    actor = user.name;
  }

  const res = await performBackup(actor);
  if (!res.ok) return Response.json(res, { status: 500 });

  await db.insert(activityLogs).values({
    entityType: "settings",
    entityId: 1,
    action: "backup",
    description: `نسخة احتياطية ${res.name} — ${res.rows} سجلًا عبر ${res.tables} جداول (${res.storage}) بواسطة ${actor}`,
    actor,
  });

  return Response.json({ ok: true, id: res.id, name: res.name, rows: res.rows, tables: res.tables, storage: res.storage, triggeredBy: byCron ? "cron" : "user" });
}
