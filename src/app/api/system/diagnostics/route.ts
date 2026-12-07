import { isCronRequest } from "@/lib/server-security";
import { buildSystemReport } from "@/server/system-actions";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * تقرير جاهزية النظام بصيغة JSON — للمراقبة الخارجية (uptime dashboards).
 * الوصول: جلسة مستخدم بدور «مدير المنظومة»، أو ترويسة x-cron-secret.
 */
export async function GET(req: Request) {
  const byCron = isCronRequest(req);

  const report = await buildSystemReport();
  if (!report && !byCron) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });

  if (!report) {
    // عبر cron بلا جلسة: ملخص مختصر دون بيانات حساسة
    return Response.json({ ok: true, mode: "cron", message: "التقرير الكامل يتطلب جلسة مدير المنظومة" });
  }

  return Response.json({
    ok: true,
    generatedAt: new Date().toISOString(),
    score: report.score.score,
    verdict: report.score.verdict,
    tone: report.score.tone,
    passed: report.score.passed,
    total: report.score.total,
    criticalMissing: report.score.criticalMissing.map((c) => c.label),
    recommendedMissing: report.score.recommendedMissing.map((c) => c.label),
    optionalMissing: report.score.optionalMissing.map((c) => c.label),
    checks: report.checks.map((c) => ({ id: c.id, label: c.label, level: c.level, ok: c.ok, detail: c.detail ?? null, fix: c.fix ?? null })),
    counts: report.counts,
    backup: report.backup,
    storage: report.storage,
    eta: report.eta,
    channels: report.channels,
    security: report.security,
    autoBackup: report.autoBackup,
  });
}
