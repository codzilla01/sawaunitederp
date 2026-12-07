import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";
import { hasAnyUser } from "@/lib/auth";
import { safeNext } from "@/lib/security";
import { SECTORS } from "@/lib/domain";
import { ensureSettings } from "@/lib/data";
import { Icon, Logo } from "@/components/Icon";
import { sectorIcon } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "تسجيل الدخول" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; minutes?: string; reset?: string; email?: string }>;
}) {
  const sp = await searchParams;
  if (!(await hasAnyUser())) redirect("/setup");
  const jar = await cookies();
  if (await verifySessionToken(jar.get(SESSION_COOKIE)?.value)) redirect("/dashboard");

  const settings = await ensureSettings();
  const next = safeNext(sp.next);
  const wa = settings.whatsapp.replace(/[^\d]/g, "");

  return (
    <main className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      {/* لوحة الهوية */}
      <section className="grain relative hidden flex-col justify-between overflow-hidden bg-ink-900 p-10 text-sand-100 lg:flex">
        <div className="absolute -left-24 -top-24 size-[420px] rounded-full bg-brand-500/18 blur-[90px]" />
        <div className="absolute -bottom-28 right-10 size-[380px] rounded-full bg-copper-500/14 blur-[90px]" />

        <div className="relative flex items-center gap-3">
          <Logo className="size-11 text-copper-300" />
          <div>
            <p className="text-lg font-semibold leading-tight text-sand-50">{settings.companyName}</p>
            <p className="font-mono text-[0.66rem] uppercase tracking-[0.24em] text-sand-400/70">{settings.companyNameEn}</p>
          </div>
        </div>

        <div className="relative max-w-lg">
          <p className="eyebrow text-sand-400/70">منظومة إدارة النشاط والتعاقدات</p>
          <h1 className="mt-3 text-[2.4rem] font-semibold leading-[1.15] tracking-tight text-sand-50">
            أربعة قطاعات..
            <br />
            <span className="text-copper-300">معيار واحد للأداء والثقة</span>
          </h1>
          <p className="mt-4 text-[0.9rem] leading-relaxed text-sand-200/80">
            {settings.tagline} — إدارة موحّدة للعملاء والتعاقدات والدفعات والطلبات والأصول عبر {settings.markets}.
          </p>

          <ul className="mt-8 grid grid-cols-2 gap-2.5">
            {SECTORS.map((s) => (
              <li key={s.id} className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-[9px]" style={{ background: s.color, color: "#fff" }}>
                  <Icon name={sectorIcon(s.id)} className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[0.82rem] font-medium text-sand-50">{s.ar}</span>
                  <span className="block truncate font-mono text-[0.62rem] text-sand-400/70">{s.site}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.74rem] text-sand-200/70">
          <a href={`https://wa.me/${wa}`} className="flex items-center gap-1.5 transition hover:text-copper-300">
            <Icon name="whatsapp" className="size-4" />
            {settings.phone}
          </a>
          <a href={`mailto:${settings.email}`} className="flex items-center gap-1.5 transition hover:text-copper-300">
            <Icon name="mail" className="size-4" />
            {settings.email}
          </a>
          <span className="flex items-center gap-1.5">
            <Icon name="instagram" className="size-4" />
            {settings.instagram}
          </span>
          <span className="flex items-center gap-1.5">
            <Icon name="tiktok" className="size-4" />
            {settings.tiktok}
          </span>
        </div>
      </section>

      {/* نموذج الدخول */}
      <section className="flex items-center justify-center bg-sand-100 px-5 py-12">
        <div className="w-full max-w-[400px]">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <span className="grid size-11 place-items-center rounded-xl bg-ink-900 text-copper-300">
              <Logo className="size-7" />
            </span>
            <div>
              <p className="text-[0.95rem] font-semibold text-ink-900">{settings.companyName}</p>
              <p className="font-mono text-[0.62rem] uppercase tracking-[0.2em] text-stone-muted">ERP · Contracts</p>
            </div>
          </div>

          <div className="card p-6">
            <p className="eyebrow">دخول الفريق</p>
            <h2 className="mt-1.5 text-[1.3rem] font-semibold tracking-tight text-ink-900">تسجيل الدخول إلى المنظومة</h2>
            <p className="mt-1.5 text-[0.8rem] leading-relaxed text-stone-muted">
              المنظومة مخصّصة لفريق عمل المجموعة. أدخل كلمة المرور للوصول إلى لوحة التحكم والتعاقدات.
            </p>

            {sp.error === "locked" && (
              <p className="mt-4 flex items-start gap-2 rounded-xl border border-[#ecd2d2] bg-danger-100 px-3 py-2.5 text-[0.78rem] leading-relaxed text-danger-500">
                <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
                تم إيقاف محاولات الدخول مؤقتًا بعد محاولات فاشلة كثيرة — أعد المحاولة بعد {Math.min(Number(sp.minutes) || 15, 120)} دقيقة، أو استخدم «نسيت كلمة المرور؟».
              </p>
            )}
            {sp.error && sp.error !== "locked" && (
              <p className="mt-4 flex items-start gap-2 rounded-xl border border-[#ecd2d2] bg-danger-100 px-3 py-2.5 text-[0.78rem] text-danger-500">
                <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
                البريد الإلكتروني أو كلمة المرور غير صحيحة.
              </p>
            )}
            {sp.reset === "requested" && (
              <p className="mt-4 flex items-start gap-2 rounded-xl border border-brand-100 bg-brand-50 px-3 py-2.5 text-[0.78rem] leading-relaxed text-brand-500">
                <Icon name="check" className="mt-0.5 size-4 shrink-0" />
                إن كان {sp.email ? <span className="font-mono">{sp.email}</span> : "البريد"} مسجّلًا ونشطًا فسيصله رابط استعادة صالح 20 دقيقة بالبريد. إن لم يصل (البريد غير مفعّل في المنظومة) فاطلب من مدير المنظومة تعيين كلمة مرور جديدة لك.
              </p>
            )}
            {sp.reset === "done" && (
              <p className="mt-4 flex items-start gap-2 rounded-xl border border-brand-100 bg-brand-50 px-3 py-2.5 text-[0.78rem] text-brand-500">
                <Icon name="check" className="mt-0.5 size-4 shrink-0" />
                تم تعيين كلمة المرور الجديدة — سجّل الدخول الآن.
              </p>
            )}

            <form action="/api/login" method="post" className="mt-5 flex flex-col gap-3.5">
              <input type="hidden" name="next" value={next} />
              <div>
                <label className="label" htmlFor="email">
                  البريد الإلكتروني
                </label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  required
                  autoComplete="username"
                  autoFocus
                  dir="ltr"
                  className="input py-2.5 text-left"
                />
              </div>
              <div>
                <label className="label" htmlFor="password">
                  كلمة المرور
                </label>
                <input
                  id="password"
                  name="password"
                  type="password"
                  required
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className="input py-2.5"
                />
                <p className="field-help">الجلسة صالحة 12 ساعة، ثم يُطلب الدخول مرة أخرى.</p>
              </div>
              <button type="submit" className="btn btn-primary mt-1 w-full py-2.5">
                <Icon name="logout" className="size-4 rotate-180" />
                دخول المنظومة
              </button>
              <a href={`/reset?next=${encodeURIComponent(next)}`} className="mt-1 flex items-center justify-center gap-1.5 text-[0.75rem] text-stone-muted transition hover:text-brand-500">
                <Icon name="refresh" className="size-3.5" />
                نسيت كلمة المرور؟
              </a>
            </form>
          </div>

          <p className="mt-4 text-center text-[0.7rem] leading-relaxed text-stone-muted">
            <span className="font-mono">{settings.website}</span> · {settings.domains}
          </p>
        </div>
      </section>
    </main>
  );
}
