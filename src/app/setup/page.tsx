import { redirect } from "next/navigation";
import { hasAnyUser } from "@/lib/auth";
import { Icon, Logo } from "@/components/Icon";

export const dynamic = "force-dynamic";
export const metadata = { title: "الإعداد الأولي" };

const ERRORS: Record<string, string> = {
  token: "رمز الإعداد غير صحيح. هو القيمة المضبوطة في SETUP_TOKEN على الخادم.",
  missing: "اسم المنشأة واسم المدير مطلوبان.",
  email: "البريد الإلكتروني غير صالح.",
  mismatch: "تأكيد كلمة المرور لا يطابقها.",
  weak: "كلمة المرور ضعيفة: 8 أحرف على الأقل وتحوي حروفًا وأرقامًا ورموزًا، وليست شائعة.",
  locked: "محاولات كثيرة — انتظر بضع دقائق ثم أعد المحاولة.",
};

export default async function SetupPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await hasAnyUser()) redirect("/login");
  const sp = await searchParams;
  const needsToken = Boolean(process.env.SETUP_TOKEN?.trim());

  return (
    <main className="grid min-h-screen place-items-center bg-sand-100 px-5 py-12">
      <div className="w-full max-w-[460px]">
        <div className="mb-5 flex items-center justify-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-ink-900 text-copper-300">
            <Logo className="size-7" />
          </span>
          <div>
            <p className="text-[0.95rem] font-semibold text-ink-900">إعداد المنظومة</p>
            <p className="font-mono text-[0.62rem] uppercase tracking-[0.2em] text-stone-muted">First-run setup</p>
          </div>
        </div>

        <div className="card p-6">
          <p className="eyebrow">الخطوة الأولى</p>
          <h1 className="mt-1.5 text-[1.3rem] font-semibold tracking-tight text-ink-900">أنشئ حساب مدير المنظومة</h1>
          <p className="mt-1.5 text-[0.8rem] leading-relaxed text-stone-muted">
            لا توجد حسابات بعد. هذا الحساب هو الأعلى صلاحيةً، وبه تُنشئ بقية المستخدمين. لا توجد كلمة مرور افتراضية في المنظومة.
          </p>

          {sp.error && (
            <p className="mt-4 flex items-start gap-2 rounded-xl border border-[#ecd2d2] bg-danger-100 px-3 py-2.5 text-[0.78rem] leading-relaxed text-danger-500">
              <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
              {ERRORS[sp.error] ?? "تعذّر الإعداد — راجع البيانات."}
            </p>
          )}

          <form action="/api/setup" method="post" className="mt-5 flex flex-col gap-3.5">
            {needsToken && (
              <div>
                <label className="label" htmlFor="token">
                  رمز الإعداد (SETUP_TOKEN)
                </label>
                <input id="token" name="token" type="password" required autoComplete="off" dir="ltr" className="input py-2.5 text-left" />
              </div>
            )}
            <div>
              <label className="label" htmlFor="company">
                اسم المنشأة
              </label>
              <input id="company" name="company" required maxLength={120} className="input py-2.5" />
            </div>
            <div>
              <label className="label" htmlFor="name">
                اسم المدير
              </label>
              <input id="name" name="name" required maxLength={120} autoComplete="name" className="input py-2.5" />
            </div>
            <div>
              <label className="label" htmlFor="email">
                البريد الإلكتروني (اسم المستخدم)
              </label>
              <input id="email" name="email" type="email" required autoComplete="username" dir="ltr" className="input py-2.5 text-left" />
            </div>
            <div>
              <label className="label" htmlFor="password">
                كلمة المرور
              </label>
              <input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" className="input py-2.5" />
              <p className="field-help">8 أحرف على الأقل، وتحوي حروفًا وأرقامًا ورموزًا.</p>
            </div>
            <div>
              <label className="label" htmlFor="confirm">
                تأكيد كلمة المرور
              </label>
              <input id="confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" className="input py-2.5" />
            </div>
            <label className="flex items-start gap-2 text-[0.78rem] text-stone-muted">
              <input type="checkbox" name="demo" className="mt-0.5" />
              <span>تحميل بيانات تجريبية للاستعراض (يمكن حذفها لاحقًا من صفحة النظام)</span>
            </label>
            <button type="submit" className="btn btn-primary mt-1 w-full py-2.5">
              <Icon name="check" className="size-4" />
              إنشاء الحساب وبدء العمل
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
