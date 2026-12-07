import Link from "next/link";
import { redirect } from "next/navigation";
import { buildSystemReport } from "@/server/system-actions";
import { fmtDate, fmtNumber } from "@/lib/format";
import { PageHead } from "@/components/ui";
import { Icon } from "@/components/Icon";
import {
  BackupControls,
  ChangePasswordCard,
  ChecksList,
  ConnectionTests,
  DataControls,
  EnvChecklist,
  ReadinessScore,
  SecurityPosture,
} from "@/components/system-panels";
import { getCurrentUser } from "@/lib/auth";
import { DesktopInfo } from "@/components/DesktopInfo";
import { DesktopGuideCard } from "@/components/DesktopGuideCard";

export const dynamic = "force-dynamic";
export const metadata = { title: "حالة النظام" };

export default async function SystemPage() {
  const [report, user] = await Promise.all([buildSystemReport(), getCurrentUser()]);
  if (!report) redirect("/dashboard");

  return (
    <div className="mx-auto max-w-[1500px]">
      <PageHead
        eyebrow="التشغيل والموثوقية"
        title="حالة النظام وجاهزية الإنتاج"
        description="تشخيص حي للمنظومة: الاتصال، التخزين، النسخ الاحتياطي، الأمن، التكاملات الحكومية وقنوات الإشعار — مع درجة جاهزية مرجّحة بخطورة كل بند."
        meta={
          <>
            <span className="chip bg-white text-stone-muted">
              <Icon name="clock" className="size-3.5" />
              الفحص {fmtDate(new Date())}
            </span>
            <span className="chip bg-white text-stone-muted">
              <Icon name="layers" className="size-3.5" />
              {Object.keys(report.counts).length} مجموعات بيانات · {fmtNumber(Object.values(report.counts).reduce((s, v) => s + v, 0))} سجلًا
            </span>
            <Link href="/settings" className="chip bg-brand-50 text-brand-500 hover:underline">
              <Icon name="settings" className="size-3.5" />
              الإعدادات
            </Link>
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[1.55fr_1fr]">
        <div className="flex min-w-0 flex-col gap-4">
          <ReadinessScore checks={report.checks} />
          <ConnectionTests />
          <ChecksList checks={report.checks} />
          <DataControls counts={report.counts} hasData={report.counts.clients > 0 || report.counts.contracts > 0} />
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <DesktopInfo />
          <DesktopGuideCard />
          <ChangePasswordCard userName={user?.name ?? "—"} />
          <BackupControls report={report} />
          <SecurityPosture report={report} />
          <EnvChecklist report={report} />
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { l: "العملاء", v: report.counts.clients, i: "clients" as const, href: "/clients" },
          { l: "العقود", v: report.counts.contracts, i: "contract" as const, href: "/contracts" },
          { l: "الدفعات", v: report.counts.payments, i: "payments" as const, href: "/payments" },
          { l: "الفواتير", v: report.counts.invoices, i: "print" as const, href: "/invoices" },
          { l: "الطلبات", v: report.counts.leads, i: "leads" as const, href: "/leads" },
          { l: "الكتالوج", v: report.counts.items, i: "box" as const, href: "/catalog" },
          { l: "المهام", v: report.counts.tasks, i: "tasks" as const, href: "/tasks" },
          { l: "المستندات", v: report.counts.documents, i: "download" as const, href: "/contracts" },
        ].map((x) => (
          <Link key={x.l} href={x.href} className="card flex items-center gap-3 p-3.5 transition hover:-translate-y-0.5 hover:shadow-[0_10px_26px_rgba(14,21,18,0.08)]">
            <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-sand-100 text-brand-500">
              <Icon name={x.i} className="size-[17px]" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="tabular block text-lg font-semibold leading-none text-ink-900">{fmtNumber(x.v)}</span>
              <span className="mt-1 block truncate text-[0.72rem] text-stone-muted">{x.l}</span>
            </span>
            <Icon name="chevron" className="size-4 shrink-0 rotate-180 text-sand-400" />
          </Link>
        ))}
      </div>

      <p className="mt-4 text-[0.72rem] leading-relaxed text-stone-muted">
        نقاط التشغيل الآلي: <span dir="ltr" className="font-mono">POST /api/backup</span> (نسخة احتياطية) · <span dir="ltr" className="font-mono">POST /api/notifications/run</span> (تنبيهات الاستحقاق والتجديد) · <span dir="ltr" className="font-mono">GET /api/selftest</span> (30 فحصًا داخليًا) · <span dir="ltr" className="font-mono">POST /api/eta/callback</span> (حالة الفواتير لدى ETA) — جميعها تقبل <span dir="ltr" className="font-mono">x-cron-secret</span> للتشغيل المجدول.
      </p>
    </div>
  );
}
