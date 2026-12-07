import Link from "next/link";
import { countContracts, getClientOptions, getTeam, listContracts, sumContracts, sumPayments } from "@/lib/data";
import { db } from "@/db";
import { contractPayments } from "@/db/schema";
import { inArray } from "drizzle-orm";
import { Pager } from "@/components/Pager";
import { pageMeta } from "@/lib/paging";
import { fmtCompact, fmtMoney, fmtNumber, fmtShortDate, n } from "@/lib/format";
import { CONTRACT_STATUSES, SECTORS, contractStatus, kindLabel, sectorOf } from "@/lib/domain";
import { durationLabel } from "@/lib/schedule";
import { Card, Empty, OptChip, PageHead, Progress, SectorTag, Stat, TableShell, sectorIcon } from "@/components/ui";
import { Filters, type FilterDef } from "@/components/Filters";
import { Icon } from "@/components/Icon";
import { QuickActions } from "@/components/QuickActions";
import { ContractStatusMenu } from "@/components/row-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "التعاقدات" };

export default async function ContractsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; sector?: string; status?: string; kind?: string; scope?: string; sort?: string; dir?: string; page?: string; perPage?: string }>;
}) {
  const sp = await searchParams;
  const sector = sp.sector ?? "all";
  const page = Math.max(1, Number(sp.page ?? 1));
  const perPage = Math.min(100, Math.max(10, Number(sp.perPage ?? 25)));
  const filters = { q: sp.q, sector, status: sp.status, kind: sp.kind, scope: sp.scope, page, perPage };
  const [rows, team, clientOpts, total, sums, paySums] = await Promise.all([
    listContracts(filters),
    getTeam(),
    getClientOptions(),
    countContracts(filters),
    sumContracts(filters),
    sumPayments(sector === "all" ? {} : { sector }),
  ]);
  const payments = rows.length
    ? await db.select().from(contractPayments).where(inArray(contractPayments.contractId, rows.map((r) => r.id)))
    : [];

  const payAgg = new Map<number, { collected: number; scheduled: number; open: number; overdue: number }>();
  for (const p of payments) {
    const cur = payAgg.get(p.contractId) ?? { collected: 0, scheduled: 0, open: 0, overdue: 0 };
    cur.collected += n(p.paidAmount);
    if (p.status !== "cancelled") cur.scheduled += n(p.amount);
    const rem = Math.max(0, n(p.amount) - n(p.paidAmount));
    if (p.status !== "cancelled" && rem > 0) cur.open += rem;
    if ((p.status === "pending" || p.status === "overdue" || p.status === "partial") && p.dueDate < new Date().toISOString().slice(0, 10)) cur.overdue += rem;
    payAgg.set(p.contractId, cur);
  }

  const dir = sp.dir === "asc" ? 1 : -1;
  const today = new Date().toISOString().slice(0, 10);
  const sorted = [...rows].sort((a, b) => {
    if (sp.sort === "value") return (n(a.totalValue) - n(b.totalValue)) * dir;
    if (sp.sort === "end") return a.endDate.localeCompare(b.endDate) * dir;
    if (sp.sort === "code") return a.code.localeCompare(b.code) * dir;
    if (sp.sort === "client") return a.clientName.localeCompare(b.clientName, "ar") * dir;
    return b.startDate.localeCompare(a.startDate) * dir;
  });

  // الإحصاءات تُحتسب في قاعدة البيانات على كل النتائج المطابقة (وليست صفحة واحدة)
  const totals = {
    value: sums.value,
    collected: paySums.collected,
    open: Math.max(0, paySums.scheduled - paySums.collected),
    overdue: paySums.overdue,
    active: sums.active,
    pipeline: sums.pipeline,
    expiring: sums.expiring,
  };

  const defs: FilterDef[] = [
    { name: "sector", label: "القطاع", options: [{ value: "all", label: "كل القطاعات" }, ...SECTORS.map((s) => ({ value: s.id, label: s.ar }))] },
    { name: "status", label: "الحالة", options: [{ value: "all", label: "كل الحالات" }, ...CONTRACT_STATUSES.map((s) => ({ value: s.id, label: s.ar }))] },
    {
      name: "kind",
      label: "نوع التعاقد",
      options: [
        { value: "all", label: "كل الأنواع" },
        ...["distribution", "supply", "agency", "export", "private_label", "retail_listing", "rental", "rental_with_driver", "sale", "fleet", "leasing", "service", "lease", "asset_mgmt", "development", "brokerage", "maintenance", "fuel_supply", "station_ops", "transport", "lubricants", "logistics"].map(
          (k) => ({ value: k, label: kindLabel(sector === "all" ? undefined : sector, k) }),
        ),
      ],
    },
    { name: "scope", label: "النطاق", options: [{ value: "all", label: "الكل" }, { value: "active", label: "السارية والموقوفة فقط" }] },
    {
      name: "sort",
      label: "الترتيب",
      options: [
        { value: "recent", label: "الأحدث بداية" },
        { value: "value", label: "الأعلى قيمة" },
        { value: "end", label: "الأقرب انتهاءً" },
        { value: "code", label: "رقم العقد" },
        { value: "client", label: "اسم العميل" },
      ],
    },
  ];

  return (
    <div className="mx-auto max-w-[1500px]">
      <PageHead
        eyebrow="دورة حياة التعاقد"
        title="التعاقدات"
        description="كل عقود المجموعة: التوزيع والتوريد، التأجير والبيع، الإيجار والتطوير، وتوريد المشتقات — مع جداول الدفعات والتنبيهات."
        actions={<QuickActions team={team} clients={clientOpts} sector={sector} buttons={["contract", "client"]} />}
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="قيمة المعروض" value={fmtCompact(totals.value)} icon="contract" hint={`${fmtNumber(sorted.length)} عقدًا`} />
        <Stat label="عقود سارية" value={fmtNumber(totals.active)} icon="check" tone="#1F6F4A" tint="#E8F3EC" hint={`قيد التحضير ${totals.pipeline}`} />
        <Stat label="محصَّل من المعروض" value={fmtCompact(totals.collected)} icon="money" tone="#2F5D8C" tint="#E7EEF6" hint={`${totals.value > 0 ? Math.round((totals.collected / totals.value) * 100) : 0}٪`} />
        <Stat label="متأخرات على المعروض" value={fmtCompact(totals.overdue)} icon="alert" tone="#9C2F2F" tint="#F8E7E7" hint={`تنتهي قريبًا ${totals.expiring}`} />
      </div>

      <Filters defs={defs} placeholder="ابحث برقم العقد أو الموضوع أو اسم العميل…" />

      <Card pad={false}>
        {sorted.length === 0 ? (
          <Empty title="لا عقود مطابقة" hint="أنشئ تعاقدًا جديدًا أو أعد ضبط عوامل التصفية." icon="contract" />
        ) : (
          <TableShell
            head={["العقد", "الطرف الثاني", "القطاع / النوع", "القيمة", "المدة والتقدم", "التحصيل", "الحالة", "إدارة"]}
          >
            {sorted.map((c) => {
              const p = payAgg.get(c.id) ?? { collected: 0, scheduled: 0, open: 0, overdue: 0 };
              const meta = sectorOf(c.sector);
              const ratio = n(c.totalValue) > 0 ? (p.collected / n(c.totalValue)) * 100 : 0;
              const start = new Date(c.startDate + "T00:00:00").getTime();
              const end = new Date(c.endDate + "T00:00:00").getTime();
              const timeRatio = end > start ? Math.max(0, Math.min(100, ((Date.now() - start) / (end - start)) * 100)) : 100;
              return (
                <tr key={c.id} className="row-hover border-b border-sand-100 last:border-0">
                  <td className="td">
                    <div className="flex items-start gap-2.5">
                      <span className="grid size-9 shrink-0 place-items-center rounded-[10px]" style={{ background: meta.tint, color: meta.color }}>
                        <Icon name={sectorIcon(c.sector)} className="size-[17px]" />
                      </span>
                      <div className="min-w-0">
                        <Link href={`/contracts/${c.id}`} className="block truncate text-[0.855rem] font-semibold text-ink-900 hover:text-brand-500">
                          {c.title}
                        </Link>
                        <p className="tabular mt-0.5 text-[0.68rem] text-stone-muted">
                          {c.code} · {durationLabel(c.startDate, c.endDate)} · {c.ownerName ?? "بدون مسؤول"}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="td">
                    <Link href={`/clients/${c.clientId}`} className="block max-w-[180px] truncate text-[0.82rem] font-medium text-ink-800 hover:text-brand-500">
                      {c.clientName}
                    </Link>
                    <span className="mt-0.5 block text-[0.68rem] text-stone-muted">{fmtShortDate(c.signedDate ?? c.startDate)} · توقيع</span>
                  </td>
                  <td className="td">
                    <SectorTag sector={meta} />
                    <p className="mt-1 text-[0.72rem] text-stone-muted">{kindLabel(c.sector, c.kind)}</p>
                  </td>
                  <td className="td">
                    <span className="tabular block text-[0.855rem] font-semibold text-ink-900">{fmtMoney(c.totalValue, c.currency)}</span>
                    <span className="mt-0.5 block text-[0.68rem] text-stone-muted">
                      {c.installments} دفعة · {c.currency}
                    </span>
                  </td>
                  <td className="td min-w-[150px]">
                    <p className="tabular mb-1 flex items-center justify-between gap-2 text-[0.7rem] text-stone-muted">
                      <span>{fmtShortDate(c.startDate)}</span>
                      <span>{fmtShortDate(c.endDate)}</span>
                    </p>
                    <Progress value={timeRatio} color={c.endDate < today ? "#9C2F2F" : meta.color} height={5} />
                    <p className="mt-1 text-[0.66rem] text-stone-muted">انقضى {Math.round(timeRatio)}٪ من المدة</p>
                  </td>
                  <td className="td min-w-[130px]">
                    <p className="tabular mb-1 flex items-center justify-between gap-2 text-[0.7rem]">
                      <span className="font-semibold text-brand-500">{fmtMoney(p.collected, c.currency)}</span>
                      <span className="text-stone-muted">{Math.round(ratio)}٪</span>
                    </p>
                    <Progress value={ratio} color="#1F6F4A" height={5} />
                    {p.overdue > 0 && (
                      <p className="mt-1 text-[0.66rem] font-medium text-danger-500">متأخر {fmtCompact(p.overdue, c.currency)}</p>
                    )}
                  </td>
                  <td className="td">
                    <OptChip opt={contractStatus(c.status)} />
                    {c.autoRenew && (
                      <p className="mt-1 flex items-center gap-1 text-[0.66rem] text-stone-muted">
                        <Icon name="refresh" className="size-3" />
                        تجديد تلقائي
                      </p>
                    )}
                  </td>
                  <td className="td">
                    <div className="flex items-center justify-end gap-1.5">
                      <ContractStatusMenu contract={c} />
                      <Link href={`/contracts/${c.id}`} className="btn btn-ghost btn-sm">
                        فتح
                      </Link>
                    </div>
                  </td>
                </tr>
              );
            })}
          </TableShell>
        )}
        <Pager meta={pageMeta(total, page, perPage)} label="عقدًا" />
      </Card>
    </div>
  );
}
