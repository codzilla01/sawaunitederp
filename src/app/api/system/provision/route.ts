import { getCurrentUser } from "@/lib/auth";
import { canAdmin } from "@/lib/domain";
import { provisionTeamAccounts } from "@/server/admin-actions";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * إنشاء حسابات دخول لأعضاء فريق العمل المسجّلين بأدوار مشتقة من مسمياتهم.
 * يتطلب جلسة «مدير المنظومة» حصراً — لا يُقبل سرّ cron هنا لأنه يُنتج بيانات دخول.
 *   POST /api/system/provision
 */
export async function POST() {
  const user = await getCurrentUser();
  if (!user || !canAdmin(user.role)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });

  const res = await provisionTeamAccounts();
  if (!res.ok) return Response.json(res, { status: 400 });

  return Response.json({
    ok: true,
    created: res.accounts.length,
    skipped: res.skipped,
    message: res.message,
    // تُعرض مرة واحدة فقط: لا تُخزَّن الكلمات إلا مجزّأة في قاعدة البيانات
    accounts: res.accounts.map((a) => ({ name: a.name, email: a.email, password: a.password, role: a.role, roleAr: a.roleAr })),
  });
}
