import { isCronRequest } from "@/lib/server-security";
import { getCurrentUser } from "@/lib/auth";
import { canAdmin } from "@/lib/domain";
import { testChannels, testDatabase, testEta, testStorage } from "@/server/system-actions";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

const TARGETS = ["db", "storage", "eta", "channels"] as const;
type Target = (typeof TARGETS)[number];

/**
 * اختبارات اتصال حيّة ضد الخدمات الفعلية (لا تكتفي بقراءة متغيرات البيئة).
 * الوصول: جلسة «مدير المنظومة» أو ترويسة x-cron-secret — مناسبة للمراقبة الدورية.
 *   POST /api/system/tests            → كل الاختبارات
 *   POST /api/system/tests?target=db  → اختبار واحد
 */
export async function POST(req: Request) {
  const byCron = isCronRequest(req);
  if (!byCron) {
    const user = await getCurrentUser();
    if (!user || !canAdmin(user.role)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const requested = (url.searchParams.get("target") ?? "all") as Target | "all";
  const targets = requested === "all" || !TARGETS.includes(requested) ? [...TARGETS] : [requested];

  const results: Record<string, unknown> = {};
  for (const t of targets) {
    if (t === "db") results.db = await testDatabase();
    else if (t === "storage") results.storage = await testStorage();
    else if (t === "eta") results.eta = await testEta();
    else results.channels = await testChannels();
  }

  const entries = Object.values(results) as { ok?: boolean }[];
  const failed = entries.filter((r) => !r.ok).length;

  return Response.json({
    ok: failed === 0,
    ranAt: new Date().toISOString(),
    passed: entries.length - failed,
    failed,
    total: entries.length,
    results,
  });
}
