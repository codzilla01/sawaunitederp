import { countPayments, listPayments, sumPayments } from "@/lib/data";
import { Pager } from "@/components/Pager";
import { pageMeta } from "@/lib/paging";
import { fmtCompact, fmtMoney, fmtNumber, n } from "@/lib/format";
import { PAYMENT_STATUSES, SECTORS } from "@/lib/domain";
import { Card, PageHead, Stat } from "@/components/ui";
import { Filters, type FilterDef } from "@/components/Filters";
import { PaymentsTable } from "@/components/panels";
import { Icon } from "@/components/Icon";

export const dynamic = "force-dynamic";
export const metadata = { title: "الدفعات والتحصيل" };

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ sector?: string; status?: string; scope?: string; sort?: string; dir?: string; page?: string; perPage?: string }>;
}) {
  const sp = await searchParams;
  const sector = sp.sector ?? "all";
  const page = Math.max(1, Number(sp.page ?? 1));
  const perPage = Math.min(100, Math.max(10, Number(sp.perPage ?? 25)));
  const filters = { sector, status: sp.status, scope: sp.scope, page, perPage };
  const [rows, total] = await Promise.all([listPayments(filters), countPayments(filters)]);
  const today = new Date().toISOString().slice(0, 10);
  const monthKey = today.slice(0, 7);

  const dir = sp.dir === "asc" ? 1 : -1;
  const sorted = [...rows].sort((a, b) => {
    if (sp.sort === "amount") return (n(a.amount) - n(b.amount)) * dir;
    if (sp.sort === "paid") return (n(a.paidAmount) - n(b.paidAmount)) * dir;
    if (sp.sort === "client") return a.clientName.localeCompare(b.clientName, "ar") * dir;
    return a.dueDate.localeCompare(b.dueDate) * (sp.sort === "dueDesc" ? -1 : 1);
  });

  // الإحصاءات من قاعدة البيانات على كل النتائج المطابقة لا على الصفحة المعروضة فقط
  const sums = await sumPayments({ sector, status: sp.status, scope: sp.scope });
  const scheduled = sums.scheduled;
  const collected = sums.collected;
  const overdueValue = sums.overdue;
  const monthCollected = sums.monthCollected;
  const openCount = sums.openCount;
  const overdueCount = sorted.filter((p) => p.status !== "cancelled" && p.status !== "paid" && p.dueDate < today).length;

  const defs: FilterDef[] = [
    { name: "sector", label: "القطاع", options: [{ value: "all", label: "كل القطاعات" }, ...SECTORS.map((s) => ({ value: s.id, label: s.ar }))] },
    {
      name: "scope",
      label: "النطاق",
      options: [
        { value: "all", label: "كل الدفعات" },
        { value: "open", label: "المفتوحة فقط" },
        { value: "overdue", label: "المتأخرة فقط" },
      ],
    },
    { name: "status", label: "الحالة", options: [{ value: "all", label: "كل الحالات" }, ...PAYMENT_STATUSES.map((s) => ({ value: s.id, label: s.ar }))] },
    {
      name: "sort",
      label: "الترتيب",
      options: [
        { value: "due", label: "الأقرب استحقاقًا" },
        { value: "dueDesc", label: "الأبعد استحقاقًا" },
        { value: "amount", label: "الأعلى مبلغًا" },
        { value: "paid", label: "الأعلى تحصيلًا" },
        { value: "client", label: "اسم العميل" },
      ],
    },
  ];

  return (
    <div className="mx-auto max-w-[1500px]">
      <PageHead
        eyebrow="الخزينة والتحصيل"
        title="الدفعات والاستحقاقات"
        description="متابعة موحّدة لجدول دفعات كل عقود المجموعة: المستحق، المحصَّل، المتأخر، ووسائل السداد."
        meta={
          <>
            <span className="chip bg-white text-stone-muted">
              <Icon name="payments" className="size-3.5" />
              {fmtNumber(sorted.length)} دفعة معروضة
            </span>
            <span className="chip bg-brand-50 text-brand-500">
              <Icon name="money" className="size-3.5" />
              نسبة التحصيل {scheduled > 0 ? Math.round((collected / scheduled) * 100) : 0}٪
            </span>
            {overdueValue > 0 && (
              <span className="chip bg-danger-100 text-danger-500">
                <Icon name="alert" className="size-3.5" />
                متأخرات {fmtCompact(overdueValue)} ({overdueCount} في الصفحة الحالية)
              </span>
            )}
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="المجدول" value={fmtCompact(scheduled)} icon="layers" hint={`${openCount} دفعة مفتوحة`} />
        <Stat label="المحصَّل" value={fmtCompact(collected)} icon="money" tone="#1F6F4A" tint="#E8F3EC" hint="إجمالي ما حُصِّل فعليًا" />
        <Stat label="تحصيل الشهر" value={fmtCompact(monthCollected)} icon="calendar" tone="#2F5D8C" tint="#E7EEF6" hint={monthKey} />
        <Stat label="متأخرات" value={fmtCompact(overdueValue)} icon="alert" tone="#9C2F2F" tint="#F8E7E7" hint={`${openCount} دفعة مفتوحة إجمالًا`} />
        <Stat label="المتبقي للتحصيل" value={fmtCompact(Math.max(0, scheduled - collected))} icon="payments" tone="#B4682F" tint="#F7EDE2" hint="من إجمالي المجدول" />
      </div>

      <Filters defs={defs} placeholder="بحث سريع…" />

      <Card pad={false}>
        <PaymentsTable rows={sorted} currencyNote={`القيم معروضة بعملة كل عقد · إجمالي المحصَّل ${fmtMoney(collected, "EGP")} · الإجماليات تُجمع رقميًا عبر العملات المختلفة لأغراض المتابعة (التوحيد الدقيق بالجنيه في صفحة الفواتير).`} />
        <Pager meta={pageMeta(total, page, perPage)} label="دفعة" />
      </Card>
    </div>
  );
}
