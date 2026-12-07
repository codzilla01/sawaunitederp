import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { resetTokens } from "@/db/schema";
import { Icon, Logo } from "@/components/Icon";
import { hashResetToken } from "@/lib/server-security";

export const dynamic = "force-dynamic";
export const metadata = { title: "استعادة الدخول" };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const sp = await searchParams;
  const token = sp.token ?? "";
  const records = token ? await db.select().from(resetTokens).where(eq(resetTokens.token, hashResetToken(token.slice(0, 200)))).orderBy(desc(resetTokens.createdAt)) : [];
  const record = records[0];
  const valid = Boolean(record && !record.usedAt && record.expiresAt.getTime() > Date.now());

  return (
    <main className="grid min-h-screen place-items-center bg-sand-100 px-5 py-12">
      <div className="w-full max-w-[420px]">
        <div className="mb-5 flex items-center justify-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-ink-900 text-copper-300">
            <Logo className="size-7" />
          </span>
          <div>
            <p className="text-[0.95rem] font-semibold text-ink-900">منظومة سوا يونايتد</p>
            <p className="font-mono text-[0.62rem] uppercase tracking-[0.2em] text-stone-muted">Password Reset</p>
          </div>
        </div>

        <div className="card p-6">
          {!token ? (
            <>
              <p className="eyebrow">استعادة الدخول</p>
              <h1 className="mt-1.5 text-[1.2rem] font-semibold text-ink-900">اطلب رابطًا جديدًا</h1>
              <p className="mt-2 text-[0.8rem] leading-relaxed text-stone-muted">
                أدخل بريدك المسجّل، وسنرسل رابط تعيين كلمة مرور صالح لمدة 20 دقيقة. إن لم يصلك بريد (الإرسال غير مفعّل)، فاطلب من مدير المنظومة تعيين كلمة مرور جديدة لك.
              </p>
              <form action="/api/password-reset" method="post" className="mt-4 flex flex-col gap-3">
                <input type="hidden" name="mode" value="request" />
                <div>
                  <label className="label" htmlFor="email">
                    البريد الإلكتروني
                  </label>
                  <input id="email" name="email" type="email" required dir="ltr" className="input py-2.5 text-left" placeholder="name@company.com" />
                </div>
                <button type="submit" className="btn btn-primary w-full py-2.5">
                  <Icon name="mail" className="size-4" />
                  إرسال رابط الاستعادة
                </button>
              </form>
            </>
          ) : valid ? (
            <>
              <p className="eyebrow">رابط صالح</p>
              <h1 className="mt-1.5 text-[1.2rem] font-semibold text-ink-900">تعيين كلمة مرور جديدة</h1>
              {sp.error === "short" && (
                <p className="mt-3 flex items-start gap-2 rounded-xl border border-[#ecd2d2] bg-danger-100 px-3 py-2.5 text-[0.78rem] text-danger-500">
                  <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
                  كلمة المرور ضعيفة: 8 أحرف على الأقل وتحوي حروفًا وأرقامًا ورموزًا.
                </p>
              )}
              {sp.error === "mismatch" && (
                <p className="mt-3 flex items-start gap-2 rounded-xl border border-[#ecd2d2] bg-danger-100 px-3 py-2.5 text-[0.78rem] text-danger-500">
                  <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
                  تأكيد كلمة المرور لا يطابقها.
                </p>
              )}
              <form action="/api/password-reset" method="post" className="mt-4 flex flex-col gap-3">
                <input type="hidden" name="mode" value="confirm" />
                <input type="hidden" name="token" value={token} />
                <div>
                  <label className="label" htmlFor="password">
                    كلمة المرور الجديدة
                  </label>
                  <input id="password" name="password" type="password" required minLength={8} autoFocus className="input py-2.5" />
                  <p className="field-help">8 أحرف على الأقل، وتحوي حروفًا وأرقامًا ورموزًا.</p>
                </div>
                <div>
                  <label className="label" htmlFor="confirm">
                    تأكيد كلمة المرور
                  </label>
                  <input id="confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" className="input py-2.5" />
                </div>
                <button type="submit" className="btn btn-primary w-full py-2.5">
                  <Icon name="check" className="size-4" />
                  حفظ والدخول
                </button>
              </form>
            </>
          ) : (
            <>
              <p className="eyebrow text-danger-500">رابط غير صالح</p>
              <h1 className="mt-1.5 text-[1.2rem] font-semibold text-ink-900">انتهت صلاحية الرابط</h1>
              <p className="mt-2 text-[0.8rem] leading-relaxed text-stone-muted">
                الرابط منتهٍ أو استُخدم سابقًا. اطلب رابطًا جديدًا أو تواصل مع مدير المنظومة.
              </p>
              <div className="mt-4 flex gap-2">
                <Link href="/reset" className="btn btn-primary flex-1">
                  طلب رابط جديد
                </Link>
                <Link href="/login" className="btn btn-ghost flex-1">
                  العودة للدخول
                </Link>
              </div>
            </>
          )}
        </div>

        <p className="mt-4 text-center text-[0.7rem] text-stone-muted">
          <Link href="/login" className="hover:text-brand-500">
            ← العودة إلى تسجيل الدخول
          </Link>
        </p>
      </div>
    </main>
  );
}
