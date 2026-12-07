import { isCronRequest } from "@/lib/server-security";
import { getCurrentUser } from "@/lib/auth";
import { hasLevel } from "@/lib/domain";
import { generateNotifications } from "@/lib/notify";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * توليد وإرسال إشعارات الاستحقاق والتجديد.
 *  - من الواجهة: جلسة مستخدم بدور «مشغّل» فأعلى.
 *  - من cron خارجي: ترويسة x-cron-secret مطابقة لـ CRON_SECRET (بلا جلسة).
 */
export async function POST(req: Request) {
  const byCron = isCronRequest(req);

  if (!byCron) {
    const user = await getCurrentUser();
    if (!user || !hasLevel(user.role, "operator")) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
    const res = await generateNotifications(user.name);
    return Response.json(res);
  }

  const res = await generateNotifications("cron");
  return Response.json({ ...res, triggeredBy: "cron" });
}
