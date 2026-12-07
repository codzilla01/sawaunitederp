"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { SystemReport } from "@/server/system-actions";
import { purgeOperationalData, restoreDemoData, runBackupNow, testChannels, testDatabase, testEta, testStorage } from "@/server/system-actions";
import { PURGE_CONFIRM_TEXT, PURGE_KEEPS, PURGE_TARGETS, passwordStrength, scoreReadiness, type ReadinessCheck } from "@/lib/ops";
import { changeMyPassword } from "@/server/account-actions";
import { useToast } from "./Toast";
import { Icon, type IconName } from "./Icon";
import { Card, Chip, Progress } from "./ui";
import { FormDialog, type Field } from "./FormDialog";

type TestResult = { ok: boolean; title: string; detail?: string; error?: string };

const TONE: Record<string, { color: string; tint: string; icon: IconName }> = {
  ok: { color: "#1F6F4A", tint: "#E3F1E9", icon: "check" },
  warn: { color: "#A9761B", tint: "#FBF1DC", icon: "alert" },
  danger: { color: "#9C2F2F", tint: "#F8E7E7", icon: "alert" },
  info: { color: "#2F5D8C", tint: "#E7EEF6", icon: "clock" },
  idle: { color: "#6F6A5E", tint: "#EFEDE6", icon: "layers" },
};

function tone(ok: boolean, optional = false) {
  return ok ? TONE.ok! : optional ? TONE.warn! : TONE.danger!;
}

export function ReadinessScore({ checks }: { checks: ReadinessCheck[] }) {
  const s = scoreReadiness(checks);
  const t = TONE[s.tone === "ok" ? "ok" : s.tone === "warn" ? "warn" : "danger"]!;
  return (
    <Card className="relative overflow-hidden">
      <span className="absolute inset-x-0 top-0 h-1" style={{ background: t.color }} />
      <div className="flex flex-wrap items-center gap-5">
        <div className="relative grid size-[104px] shrink-0 place-items-center">
          <svg viewBox="0 0 100 100" className="size-full -rotate-90">
            <circle cx="50" cy="50" r="42" fill="none" stroke="#ECE8DD" strokeWidth="11" />
            <circle
              cx="50"
              cy="50"
              r="42"
              fill="none"
              stroke={t.color}
              strokeWidth="11"
              strokeDasharray={`${(s.score / 100) * 264} 264`}
              strokeLinecap="round"
              className="transition-[stroke-dasharray] duration-700"
            />
          </svg>
          <span className="absolute text-center">
            <span className="tabular block text-[1.5rem] font-semibold leading-none" style={{ color: t.color }}>
              {s.score}
            </span>
            <span className="block text-[0.62rem] text-stone-muted">من 100</span>
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="eyebrow">درجة الجاهزية للإنتاج</p>
          <h2 className="mt-1 text-[1.2rem] font-semibold text-ink-900">{s.verdict}</h2>
          <p className="mt-1 text-[0.8rem] leading-relaxed text-stone-muted">
            {s.passed}/{s.total} فحصًا ناجحًا · بنود حرجة ناقصة {s.criticalMissing.length} · موصى بها {s.recommendedMissing.length} · اختيارية {s.optionalMissing.length}
          </p>
          <div className="mt-2.5">
            <Progress value={s.score} color={t.color} height={7} />
          </div>
        </div>
      </div>
    </Card>
  );
}

export function ChecksList({ checks }: { checks: ReadinessCheck[] }) {
  const groups: { level: "critical" | "recommended" | "optional"; ar: string }[] = [
    { level: "critical", ar: "بنود حرجة — لا تشغيل حقيقي بدونها" },
    { level: "recommended", ar: "بنود موصى بها — تحمي البيانات والاستمرارية" },
    { level: "optional", ar: "بنود اختيارية — تكاملات خارجية" },
  ];
  return (
    <Card eyebrow="قائمة الفحص" title="بنود الجاهزية" pad={false}>
      {groups.map((g) => {
        const items = checks.filter((c) => c.level === g.level);
        return (
          <div key={g.level} className="border-b border-sand-100 last:border-0">
            <p className="bg-sand-50 px-4 py-2 text-[0.7rem] font-semibold uppercase tracking-[0.1em] text-stone-muted">{g.ar}</p>
            <ul className="divide-y divide-sand-100">
              {items.map((c) => {
                const t = tone(c.ok, c.level === "optional");
                return (
                  <li key={c.id} className="flex items-start gap-3 px-4 py-2.5">
                    <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full" style={{ background: t.tint, color: t.color }}>
                      <Icon name={c.ok ? "check" : "x"} className="size-3.5" strokeWidth={2.4} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[0.83rem] font-medium text-ink-900">{c.label}</p>
                      {c.detail && <p className="mt-0.5 text-[0.72rem] leading-relaxed text-stone-muted">{c.detail}</p>}
                      {c.fix && <p className="mt-1 text-[0.72rem] leading-relaxed text-copper-500">→ {c.fix}</p>}
                    </div>
                    <Chip color={t.color} tint={t.tint} dot={false}>
                      {c.ok ? "مستوفى" : c.level === "critical" ? "حرج" : c.level === "recommended" ? "موصى به" : "اختياري"}
                    </Chip>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </Card>
  );
}

export function ConnectionTests() {
  const [pending, start] = useTransition();
  const [results, setResults] = useState<TestResult[]>([]);
  const router = useRouter();
  const { push } = useToast();

  const run = (title: string, fn: () => Promise<{ ok: boolean; detail?: string; error?: string }>, refresh = false) =>
    start(async () => {
      setResults((r) => [...r.filter((x) => x.title !== title), { ok: true, title, detail: "جارٍ الاختبار…" }]);
      try {
        const res = await fn();
        setResults((r) => [...r.filter((x) => x.title !== title), { ok: res.ok, title, detail: res.detail, error: res.error }]);
        push(`${title}: ${res.ok ? "نجح" : res.error ?? "لم ينجح"}`, res.ok ? "ok" : "err");
        if (refresh) router.refresh();
      } catch (e) {
        setResults((r) => [...r.filter((x) => x.title !== title), { ok: false, title, error: e instanceof Error ? e.message : "خطأ" }]);
        push(`${title}: فشل`, "err");
      }
    });

  const tests: { title: string; icon: IconName; hint: string; fn: () => Promise<{ ok: boolean; detail?: string; error?: string }> }[] = [
    { title: "قاعدة البيانات", icon: "layers", hint: "استعلام حي وقياس زمن الاستجابة", fn: async () => (await testDatabase()) as never },
    { title: "التخزين (S3/قرص)", icon: "download", hint: "كتابة ثم قراءة ثم حذف ملف اختبار", fn: async () => (await testStorage()) as never },
    { title: "منظومة ETA", icon: "print", hint: "طلب رمز وصول من مصلحة الضرائب", fn: async () => (await testEta()) as never },
    { title: "قنوات الإشعار", icon: "bell", hint: "إرسال رسالة اختبار بالبريد وواتساب", fn: async () => (await testChannels()) as never },
  ];

  return (
    <Card eyebrow="تحقّق حي" title="اختبارات الاتصال" subtitle="تُنفَّذ فعليًا ضد الخدمات — لا تكتفي بقراءة متغيرات البيئة">
      <div className="grid gap-2 sm:grid-cols-2">
        {tests.map((t) => {
          const r = results.find((x) => x.title === t.title);
          return (
            <div key={t.title} className="rounded-xl border border-sand-200 p-3">
              <div className="flex items-start gap-2.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-sand-100 text-brand-500">
                  <Icon name={t.icon} className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[0.82rem] font-semibold text-ink-900">{t.title}</p>
                  <p className="mt-0.5 text-[0.7rem] leading-relaxed text-stone-muted">{t.hint}</p>
                </div>
              </div>
              {r && (
                <p className="mt-2 flex items-start gap-1.5 rounded-lg px-2.5 py-1.5 text-[0.72rem] leading-relaxed" style={{ background: r.ok ? "#E3F1E9" : "#F8E7E7", color: r.ok ? "#1F6F4A" : "#9C2F2F" }}>
                  <Icon name={r.ok ? "check" : "alert"} className="mt-0.5 size-3.5 shrink-0" />
                  <span>{r.detail ?? r.error ?? (r.ok ? "نجح" : "فشل")}</span>
                </p>
              )}
              <button type="button" className="btn btn-ghost btn-sm mt-2 w-full" disabled={pending} onClick={() => run(t.title, t.fn)}>
                {pending ? <Icon name="refresh" className="size-3.5 animate-spin" /> : <Icon name="spark" className="size-3.5" />}
                اختبار الآن
              </button>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

export function BackupControls({ report }: { report: SystemReport }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const { push } = useToast();
  const b = report.backup;
  const fresh = b.ageHours !== null && b.ageHours <= report.autoBackup.intervalHours;
  return (
    <Card
      eyebrow="استمرارية العمل"
      title="النسخ الاحتياطي"
      subtitle={`الجدولة التلقائية كل ${report.autoBackup.intervalHours} ساعة · ${b.label}`}
      action={
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await runBackupNow();
              push(r.ok ? (r.message ?? "تم") : (r.error ?? "خطأ"), r.ok ? "ok" : "err");
              router.refresh();
            })
          }
        >
          {pending ? <Icon name="refresh" className="size-3.5 animate-spin" /> : <Icon name="download" className="size-3.5" />}
          نسخة احتياطية الآن
        </button>
      }
    >
      <ul className="grid gap-2 sm:grid-cols-2">
        {[
          { l: "آخر نسخة", v: b.last ? new Date(b.last).toLocaleString("ar-EG-u-nu-latn") : "لا توجد", ok: Boolean(b.last) },
          { l: "عمر النسخة", v: b.ageHours === null ? "—" : `${Math.round(b.ageHours)} ساعة`, ok: fresh },
          { l: "عدد النسخ المحفوظة", v: String(b.total), ok: b.total > 0 },
          { l: "وجهة الحفظ", v: b.storage === "s3" ? "Amazon S3" : "قرص الخادم", ok: b.storage === "s3" },
          { l: "الجدولة التلقائية", v: report.autoBackup.enabled ? `مفعّلة — ${report.autoBackup.nextDueIn}` : "معطّلة", ok: report.autoBackup.enabled },
          { l: "الاحتفاظ", v: "آخر 30 نسخة (BACKUP_RETENTION_COUNT)", ok: true },
        ].map((x) => (
          <li key={x.l} className="flex items-start gap-2 rounded-xl border border-sand-200 px-3 py-2">
            <Icon name={x.ok ? "check" : "alert"} className={`mt-0.5 size-3.5 shrink-0 ${x.ok ? "text-brand-500" : "text-warn-500"}`} />
            <span className="min-w-0">
              <span className="block text-[0.7rem] text-stone-muted">{x.l}</span>
              <span className="block truncate text-[0.8rem] font-medium text-ink-800">{x.v}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 border-t border-sand-200 pt-2.5 text-[0.72rem] leading-relaxed text-stone-muted">
        المُجدوِل الداخلي يأخذ نسخة تلقائيًا كل {report.autoBackup.intervalHours} ساعة دون خدمة خارجية، ويحذف الأقدم. للجدولة الصارمة استخدم <span dir="ltr" className="font-mono">POST /api/backup</span> بترويسة <span dir="ltr" className="font-mono">x-cron-secret</span>.
      </p>
    </Card>
  );
}

export function DataControls({ counts, hasData }: { counts: SystemReport["counts"]; hasData: boolean }) {
  const [purge, setPurge] = useState(false);
  const [demo, setDemo] = useState(false);

  const fields: Field[] = [
    {
      name: "confirm",
      label: `اكتب «${PURGE_CONFIRM_TEXT}» للتأكيد`,
      required: true,
      span: 3,
      help: "يُنشئ النظام نسخة أمان تلقائية قبل التنفيذ، ويمكنك الاستعادة منها من «النسخ الاحتياطي».",
    },
  ];

  return (
    <>
      <Card eyebrow="بدء التشغيل الحقيقي" title="إدارة البيانات التشغيلية" subtitle={`${counts.clients} عميلًا · ${counts.contracts} عقدًا · ${counts.payments} دفعة حاليًا`}>
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-xl border border-sand-200 p-3">
            <p className="text-[0.82rem] font-semibold text-ink-900">تفريغ البيانات</p>
            <p className="mt-1 text-[0.72rem] leading-relaxed text-stone-muted">
              يحذف كل البيانات التشغيلية مع ملفات المستندات، ويُبقي على المستخدمين والأدوار والإعدادات والفريق وأسعار الصرف والنسخ الاحتياطية.
            </p>
            <div className="mt-2 flex flex-wrap gap-1">
              {PURGE_TARGETS.map((t) => (
                <span key={t} className="chip bg-danger-100 text-danger-500">
                  {t}
                </span>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {PURGE_KEEPS.map((t) => (
                <span key={t} className="chip bg-brand-50 text-brand-500">
                  يبقى: {t}
                </span>
              ))}
            </div>
            <button type="button" className="btn btn-danger btn-sm mt-3 w-full" disabled={!hasData} onClick={() => setPurge(true)}>
              <Icon name="trash" className="size-3.5" />
              تفريغ والبدء ببيانات حقيقية
            </button>
          </div>

          <div className="rounded-xl border border-sand-200 p-3">
            <p className="text-[0.82rem] font-semibold text-ink-900">إعادة البيانات النموذجية</p>
            <p className="mt-1 text-[0.72rem] leading-relaxed text-stone-muted">
              يعيد تحميل نموذج تشغيلي كامل يعكس أنشطة المجموعة الأربعة: 24 جهة، 27 عقدًا بجداول دفعات، 14 طلبًا واردًا، 38 أصلًا، مهام وسجل نشاط — مفيد للعرض والتدريب.
            </p>
            <button type="button" className="btn btn-ghost btn-sm mt-3 w-full" onClick={() => setDemo(true)}>
              <Icon name="refresh" className="size-3.5" />
              تحميل البيانات النموذجية
            </button>
            <p className="mt-2 text-[0.7rem] leading-relaxed text-stone-muted">
              تستبدل هذه العملية كل البيانات التشغيلية الحالية، ويأخذ النظام نسخة أمان تلقائية قبلها.
            </p>
          </div>
        </div>
      </Card>

      <FormDialog
        open={purge}
        onClose={() => setPurge(false)}
        title="تأكيد تفريغ البيانات التشغيلية"
        subtitle="سيُحذف كل ما يتعلق بالعملاء والعقود والدفعات والمستندات نهائيًا"
        icon="alert"
        fields={fields}
        submitLabel="تفريغ البيانات نهائيًا"
        action={(fd) => purgeOperationalData(fd)}
      />
      <FormDialog
        open={demo}
        onClose={() => setDemo(false)}
        title="تحميل البيانات النموذجية"
        subtitle="يستبدل كل البيانات التشغيلية الحالية ببيانات للعرض والتدريب"
        icon="alert"
        fields={fields}
        submitLabel="استبدال بالبيانات النموذجية"
        action={(fd) => restoreDemoData(fd)}
      />
    </>
  );
}

export function ChangePasswordCard({ userName }: { userName: string }) {
  const [open, setOpen] = useState(false);
  const fields: Field[] = [
    { name: "current", label: "كلمة المرور الحالية", type: "password", required: true, span: 3 },
    { name: "next", label: "كلمة المرور الجديدة", type: "password", required: true, span: 2, help: "8 أحرف فأكثر، مع أرقام ورموز" },
    { name: "confirm", label: "تأكيد الكلمة الجديدة", type: "password", required: true },
  ];
  return (
    <>
      <Card
        eyebrow="حسابي"
        title="تغيير كلمة مروري"
        subtitle={`${userName} — يُنصح بتغيير الكلمة الافتراضية قبل إدخال بيانات حقيقية`}
        action={
          <button type="button" className="btn btn-dark btn-sm" onClick={() => setOpen(true)}>
            <Icon name="settings" className="size-3.5" />
            تغيير كلمة المرور
          </button>
        }
      >
        <ul className="grid gap-1.5 text-[0.76rem] text-stone-muted sm:grid-cols-2">
          <li className="flex items-center gap-2">
            <Icon name="check" className="size-3.5 text-brand-500" />
            8 أحرف كحد أدنى
          </li>
          <li className="flex items-center gap-2">
            <Icon name="check" className="size-3.5 text-brand-500" />
            أرقام ورموز إلزامية
          </li>
          <li className="flex items-center gap-2">
            <Icon name="check" className="size-3.5 text-brand-500" />
            رفض الكلمات الشائعة والافتراضية
          </li>
          <li className="flex items-center gap-2">
            <Icon name="check" className="size-3.5 text-brand-500" />
            لا تُقبل كلمة مطابقة للحالية
          </li>
        </ul>
      </Card>

      <FormDialog
        open={open}
        onClose={() => setOpen(false)}
        title="تغيير كلمة المرور"
        subtitle="تُخزَّن الكلمة مجزّأة بـ scrypt مع salt عشوائي"
        icon="settings"
        fields={fields}
        submitLabel="حفظ كلمة المرور"
        action={changeMyPassword}
        initial={{ current: "", next: "", confirm: "" }}
        aside={(state) => {
          const pw = String(state.next ?? "");
          const st = passwordStrength(pw);
          return (
            <aside className="rounded-xl border border-sand-200 bg-sand-50 p-3.5">
              <p className="mb-2 flex items-center gap-1.5 text-[0.78rem] font-semibold text-ink-800">
                <Icon name="spark" className="size-4 text-brand-500" />
                قوة كلمة المرور
              </p>
              <Progress value={pw ? st.score : 0} color={st.strong ? "#1F6F4A" : st.score >= 55 ? "#A9761B" : "#9C2F2F"} height={7} />
              <p className="tabular mt-1.5 text-[0.72rem] text-stone-muted">{pw ? `${st.score}/100` : "ابدأ الكتابة…"}</p>
              {st.issues.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {st.issues.map((i) => (
                    <li key={i} className="flex items-start gap-1.5 text-[0.72rem] text-danger-500">
                      <Icon name="x" className="mt-0.5 size-3 shrink-0" />
                      {i}
                    </li>
                  ))}
                </ul>
              )}
              {pw && st.strong && (
                <p className="mt-2 flex items-center gap-1.5 text-[0.72rem] text-brand-500">
                  <Icon name="check" className="size-3" />
                  كلمة مرور قوية ومطابقة للسياسة
                </p>
              )}
            </aside>
          );
        }}
      />
    </>
  );
}

export function SecurityPosture({ report }: { report: SystemReport }) {
  const s = report.security;
  const items = [
    { l: "كلمة المرور الافتراضية", v: s.defaultPasswordInUse ? "ما زالت مستخدمة — غيّرها فورًا" : "مُستبدلة", ok: !s.defaultPasswordInUse, icon: "settings" as IconName },
    {
      l: "مفتاح توقيع الجلسات",
      v: report.checks.find((c) => c.id === "secret")?.ok ? "SESSION_SECRET مخصص مضبوط" : "مشتق ثابتًا من DATABASE_URL",
      ok: Boolean(report.checks.find((c) => c.id === "secret")?.ok),
      icon: "logout" as IconName,
    },
    { l: "مدة الجلسة", v: `${s.sessionTtlHours} ساعة`, ok: true, icon: "clock" as IconName },
    { l: "حسابات نشطة", v: `${s.activeUsers} حساب`, ok: s.activeUsers > 1, icon: "users" as IconName },
    { l: "دخول محظور حاليًا", v: s.blockedLogins ? `${s.blockedLogins} مفتاح محظور (5 محاولات/15 دقيقة)` : "لا حظر نشط", ok: true, icon: "alert" as IconName },
    { l: "أخطاء آخر 24 ساعة", v: `${s.recentErrors} خطأ`, ok: s.recentErrors === 0, icon: "spark" as IconName },
  ];
  return (
    <Card eyebrow="الأمن" title="الوضعية الأمنية" pad={false}>
      <ul className="divide-y divide-sand-100">
        {items.map((x) => (
          <li key={x.l} className="flex items-center gap-3 px-4 py-2.5">
            <span className={`grid size-7 shrink-0 place-items-center rounded-lg ${x.ok ? "bg-brand-50 text-brand-500" : "bg-warn-100 text-warn-500"}`}>
              <Icon name={x.icon} className="size-3.5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[0.8rem] font-medium text-ink-800">{x.l}</span>
              <span className="block truncate text-[0.7rem] text-stone-muted">{x.v}</span>
            </span>
            <Chip color={x.ok ? "#1F6F4A" : "#A9761B"} tint={x.ok ? "#E3F1E9" : "#FBF1DC"} dot={false}>
              {x.ok ? "سليم" : "يتطلب إجراء"}
            </Chip>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function EnvChecklist({ report }: { report: SystemReport }) {
  const rows = [
    { k: "APP_URL", need: "موصى به", ok: report.env.appUrl, why: "روابط إعادة التعيين في رسائل البريد" },
    { k: "SESSION_SECRET", need: "موصى به", ok: report.env.sessionSecret, why: "توقيع الجلسات (يُولَّد تلقائيًا إن لم يُضبط)" },
    { k: "S3_BUCKET / REGION / KEYS", need: "موصى به", ok: report.storage.s3, why: "حفظ الملفات خارج قرص الخادم" },
    { k: "CRON_SECRET", need: "موصى به", ok: report.env.cronSecret, why: "جدولة النسخ والإشعارات خارجيًا" },
    { k: "ETA_CLIENT_ID / SECRET", need: "اختياري", ok: report.eta.configured, why: "الإرسال الرسمي للفواتير" },
    { k: "ETA_TIN / ACTIVITY_CODE", need: "اختياري", ok: report.eta.configured, why: "بيانات المُصدِر لدى مصلحة الضرائب" },
    { k: "ETA_SIGNER_URL", need: "اختياري", ok: report.env.etaSignerUrl, why: "التوقيع الإلكتروني PKCS#7" },
    { k: "WHATSAPP_TOKEN / PHONE_ID", need: "اختياري", ok: report.channels.whatsapp, why: "إرسال تنبيهات واتساب آليًا" },
    { k: "RESEND_API_KEY / MAIL_FROM", need: "اختياري", ok: report.channels.email, why: "إرسال البريد آليًا" },
  ];
  return (
    <Card eyebrow="الإعداد" title="متغيرات البيئة" subtitle="ما هو مضبوط وما ينقص" pad={false}>
      <ul className="divide-y divide-sand-100">
        {rows.map((r) => (
          <li key={r.k} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
            <Icon name={r.ok ? "check" : "x"} className={`size-3.5 shrink-0 ${r.ok ? "text-brand-500" : "text-sand-400"}`} />
            <code dir="ltr" className="min-w-0 flex-1 truncate font-mono text-[0.74rem] text-ink-900">
              {r.k}
            </code>
            <span className="text-[0.7rem] text-stone-muted">{r.why}</span>
            <Chip
              color={r.ok ? "#1F6F4A" : r.need === "إلزامي" ? "#9C2F2F" : r.need === "موصى به" ? "#A9761B" : "#6F6A5E"}
              tint={r.ok ? "#E3F1E9" : r.need === "إلزامي" ? "#F8E7E7" : r.need === "موصى به" ? "#FBF1DC" : "#EFEDE6"}
              dot={false}
            >
              {r.ok ? "مضبوط" : r.need}
            </Chip>
          </li>
        ))}
      </ul>
    </Card>
  );
}
