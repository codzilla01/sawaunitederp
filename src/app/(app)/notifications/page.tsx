import { desc } from "drizzle-orm";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { ensureSettings } from "@/lib/data";
import { getCurrentUser } from "@/lib/auth";
import { hasLevel } from "@/lib/domain";
import { fmtNumber, fmtShortDate, n } from "@/lib/format";
import { channelsLabel, emailConfigured, whatsappConfigured } from "@/lib/mailer";
import { Card, Empty, PageHead, Stat } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { NotificationsControls, NotificationRow } from "@/components/finance-panels";

export const dynamic = "force-dynamic";
export const metadata = { title: "الإشعارات والمراسلات" };

export default async function NotificationsPage() {
  const [user, settings, rows] = await Promise.all([getCurrentUser(), ensureSettings(), db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(300)]);

  const queued = rows.filter((r) => r.status === "queued");
  const sent = rows.filter((r) => r.status === "sent");
  const manual = rows.filter((r) => r.status === "manual");
  const failed = rows.filter((r) => r.status === "failed");
  const byWhatsapp = rows.filter((r) => r.channel === "whatsapp");
  // رسائل مكررة تاريخيًا (نفس العقد + القناة + المستلم + العنوان) — تُزال بزر واحد
  const seen = new Set<string>();
  let duplicateCount = 0;
  for (const r of [...rows].sort((a, b) => a.id - b.id)) {
    const key = [r.entityType ?? "", r.entityId ?? 0, r.channel, r.recipient, r.title].join("|");
    if (seen.has(key)) duplicateCount++;
    else seen.add(key);
  }
  const canRun = hasLevel(user?.role, "operator");
  const canClear = hasLevel(user?.role, "manager");

  return (
    <div className="mx-auto max-w-[1500px]">
      <PageHead
        eyebrow="التواصل مع العملاء"
        title="الإشعارات والمراسلات"
        description="رسائل جاهزة للتنبيه بالدفعات المستحقة والمتأخرة وباقتراب تجديد العقود — تُرسل آليًا عبر واتساب/البريد عند تفعيل المفاتيح، وإلا تُرسل يدويًا من الروابط."
        meta={
          <>
            <span className="chip bg-white text-stone-muted">
              <Icon name="whatsapp" className="size-3.5" />
              {channelsLabel()}
            </span>
            <span className="chip bg-white text-stone-muted">
              <Icon name="clock" className="size-3.5" />
              نافذة التجديد {settings.renewalAlertDays} يومًا
            </span>
            {duplicateCount > 0 && (
              <span className="chip bg-warn-100 text-warn-500">
                <Icon name="layers" className="size-3.5" />
                {duplicateCount} رسالة مكررة في الطابور
              </span>
            )}
            <span className="chip bg-brand-50 text-brand-500">
              <Icon name="check" className="size-3.5" />
              حماية من التكرار مفعّلة
            </span>
          </>
        }
        actions={<NotificationsControls canRun={canRun} canClear={canClear} duplicates={duplicateCount} />}
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="إجمالي الرسائل" value={fmtNumber(rows.length)} icon="bell" hint={`${byWhatsapp.length} واتساب · ${rows.length - byWhatsapp.length} بريد`} />
        <Stat label="في الطابور" value={fmtNumber(queued.length)} icon="clock" tone="#2F5D8C" tint="#E7EEF6" />
        <Stat label="أُرسلت آليًا" value={fmtNumber(sent.length)} icon="check" tone="#1F6F4A" tint="#E8F3EC" />
        <Stat label="للإرسال اليدوي" value={fmtNumber(manual.length)} icon="whatsapp" tone="#A9761B" tint="#FBF1DC" hint="القناة غير مفعّلة" />
        <Stat label="فشل الإرسال" value={fmtNumber(failed.length)} icon="alert" tone="#9C2F2F" tint="#F8E7E7" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card pad={false} title="طابور الرسائل" subtitle="أحدث 300 رسالة" eyebrow="المراسلات">
          {rows.length === 0 ? (
            <Empty
              title="لا رسائل بعد"
              hint="اضغط «توليد إشعارات الاستحقاق والتجديد» لمسح الدفعات المستحقة خلال 3 أيام والمتأخرة، والعقود التي تقترب من نهايتها."
              icon="bell"
            />
          ) : (
            <ul>{rows.map((r) => <NotificationRow key={r.id} item={r} canEdit={canRun} />)}</ul>
          )}
        </Card>

        <div className="flex flex-col gap-4">
          <Card eyebrow="التشغيل الآلي" title="كيف تُرسل الرسائل؟">
            <ol className="space-y-2.5 text-[0.78rem] leading-relaxed text-stone-muted">
              <li className="flex gap-2">
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-ink-900 text-[0.62rem] font-bold text-sand-50">1</span>
                افحص الدفعات: متأخرة، أو مستحقة خلال 3 أيام، والعقود داخل نافذة التجديد ({settings.renewalAlertDays} يومًا).
              </li>
              <li className="flex gap-2">
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-ink-900 text-[0.62rem] font-bold text-sand-50">2</span>
                ولّد رسالة عربية رسمية باسم المجموعة ({settings.companyName}) ورقم التواصل ({settings.phone}).
              </li>
              <li className="flex gap-2">
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-ink-900 text-[0.62rem] font-bold text-sand-50">3</span>
                أرسل عبر واتساب Cloud API أو Resend إن فُعّلت المفاتيح، وإلا احفظها «إرسال يدوي» مع رابط جاهز.
              </li>
              <li className="flex gap-2">
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-ink-900 text-[0.62rem] font-bold text-sand-50">4</span>
                للجدولة اليومية: استدعِ هذا التوليد من cron خارجي (مهمة مجدولة) — نفس منطق نقطة النهاية.
              </li>
            </ol>
          </Card>

          <Card eyebrow="المفاتيح المطلوبة" title="تفعيل القنوات">
            <ul className="space-y-2 text-[0.75rem]">
              {[
                { k: "WHATSAPP_TOKEN", on: whatsappConfigured(), d: "رمز واتساب للأعمال (Cloud API)" },
                { k: "WHATSAPP_PHONE_ID", on: whatsappConfigured(), d: "معرّف رقم واتساب" },
                { k: "RESEND_API_KEY", on: emailConfigured(), d: "مفتاح إرسال البريد" },
                { k: "MAIL_FROM", on: Boolean(process.env.MAIL_FROM), d: "عنوان المرسل" },
              ].map((x) => (
                <li key={x.k} className="flex items-start gap-2 rounded-lg border border-sand-200 px-2.5 py-2">
                  <Icon name={x.on ? "check" : "alert"} className={`mt-0.5 size-3.5 shrink-0 ${x.on ? "text-brand-500" : "text-warn-500"}`} />
                  <span className="min-w-0">
                    <span className="block font-mono text-[0.7rem] text-ink-900">{x.k}</span>
                    <span className="block text-[0.68rem] text-stone-muted">{x.d} · {x.on ? "مفعّل" : "غير مضبوط"}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 border-t border-sand-200 pt-2.5 text-[0.7rem] leading-relaxed text-stone-muted">
              بدون هذه المفاتيح تبقى الميزة صالحة للعمل: كل رسالة تحمل رابط واتساب/بريد جاهزًا يفتح التطبيق بنص الرسالة الكامل.
            </p>
          </Card>

          <Card eyebrow="ملخص سريع" title="توزيع القنوات">
            <ul className="space-y-2">
              {[
                { l: "واتساب", v: byWhatsapp.length, c: "#1F6F4A" },
                { l: "بريد إلكتروني", v: rows.length - byWhatsapp.length, c: "#2F5D8C" },
              ].map((x) => (
                <li key={x.l} className="flex items-center justify-between text-[0.8rem]">
                  <span className="text-ink-800">{x.l}</span>
                  <span className="tabular font-semibold" style={{ color: x.c }}>
                    {fmtNumber(x.v)}
                  </span>
                </li>
              ))}
              <li className="flex items-center justify-between border-t border-sand-200 pt-2 text-[0.75rem] text-stone-muted">
                <span>متوسط طول الرسالة</span>
                <span className="tabular">{rows.length ? Math.round(rows.reduce((s, r) => s + r.body.length, 0) / rows.length) : 0} حرفًا</span>
              </li>
              <li className="flex items-center justify-between text-[0.75rem] text-stone-muted">
                <span>آخر توليد</span>
                <span className="tabular">{rows[0] ? fmtShortDate(rows[0].createdAt) : "—"}</span>
              </li>
              <li className="flex items-center justify-between text-[0.75rem] text-stone-muted">
                <span>نسبة الإرسال الآلي</span>
                <span className="tabular">{rows.length ? Math.round((sent.length / rows.length) * 100) : 0}٪</span>
              </li>
            </ul>
          </Card>
        </div>
      </div>

      <p className="mt-3 text-[0.72rem] text-stone-muted">
        القيم المعروضة: {fmtNumber(n(rows.length))} رسالة · تُحذف الرسائل المُرسلة من زر «مسح المُرسَل» للحفاظ على طابور نظيف.
      </p>
    </div>
  );
}
