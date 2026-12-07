import Link from "next/link";
import { countContracts, ensureSettings, getDashboard, listClients, listContracts, listLeads, listPayments } from "@/lib/data";
import { Pager } from "@/components/Pager";
import { pageMeta } from "@/lib/paging";
import { fmtCompact, fmtDate, fmtMoney, fmtNumber, fmtShortDate, n, relativeDays } from "@/lib/format";
import { LEAD_SOURCES, SECTORS, contractStatus, kindLabel, sectorOf } from "@/lib/domain";
import { Card, Empty, OptChip, PageHead, Progress, SectorTag, sectorIcon } from "@/components/ui";
import { ColumnChart, Donut, HBars, Legend } from "@/components/charts";
import { Icon } from "@/components/Icon";
import { ExportButton } from "@/components/report-tools";

export const dynamic = "force-dynamic";
export const metadata = { title: "التقارير والتحليلات" };

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ sector?: string; page?: string; perPage?: string }>;
}) {
  const sp = await searchParams;
  const sector = sp.sector ?? "all";
  const page = Math.max(1, Number(sp.page ?? 1));
  const perPage = Math.min(100, Math.max(10, Number(sp.perPage ?? 25)));
  const contractFilters = sector === "all" ? { page, perPage } : { sector, page, perPage };
  const [dash, contracts, contractsTotal, allClients, leads, payments, settings] = await Promise.all([
    getDashboard(sector),
    listContracts(contractFilters),
    countContracts(sector === "all" ? {} : { sector }),
    listClients(sector === "all" ? {} : { sector }),
    listLeads(sector === "all" ? {} : { sector }),
    listPayments(sector === "all" ? {} : { sector }),
    ensureSettings(),
  ]);

  const payByContract = new Map<number, { collected: number; scheduled: number; overdue: number }>();
  const today = new Date().toISOString().slice(0, 10);
  for (const p of payments) {
    const cur = payByContract.get(p.contractId) ?? { collected: 0, scheduled: 0, overdue: 0 };
    cur.collected += n(p.paidAmount);
    if (p.status !== "cancelled") cur.scheduled += n(p.amount);
    if (p.status !== "cancelled" && p.dueDate < today && n(p.amount) - n(p.paidAmount) > 0) cur.overdue += n(p.amount) - n(p.paidAmount);
    payByContract.set(p.contractId, cur);
  }

  const kindAgg = Object.entries(
    contracts.reduce<Record<string, { count: number; value: number; sector: string }>>((acc, c) => {
      const key = c.kind;
      acc[key] = acc[key] ?? { count: 0, value: 0, sector: c.sector };
      acc[key]!.count += 1;
      acc[key]!.value += n(c.totalValue);
      return acc;
    }, {}),
  )
    .map(([kind, v]) => ({ label: kindLabel(v.sector, kind), value: v.value, color: sectorOf(v.sector).color, sub: `${v.count} عقدًا` }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 10);

  const clientAgg = allClients
    .map((c) => {
      const cs = contracts.filter((x) => x.clientId === c.id);
      const collected = cs.reduce((s, x) => s + (payByContract.get(x.id)?.collected ?? 0), 0);
      const overdue = cs.reduce((s, x) => s + (payByContract.get(x.id)?.overdue ?? 0), 0);
      return { client: c, count: cs.length, value: cs.reduce((s, x) => s + n(x.totalValue), 0), collected, overdue };
    })
    .filter((x) => x.count > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 12);

  const sourceAgg = LEAD_SOURCES.map((s) => {
    const items = leads.filter((l) => l.source === s.id);
    const won = items.filter((l) => l.status === "won").length;
    const lost = items.filter((l) => l.status === "lost").length;
    return {
      source: s.ar,
      total: items.length,
      open: items.filter((l) => !["won", "lost"].includes(l.status)).length,
      won,
      lost,
      value: items.reduce((a, l) => a + n(l.estimatedValue), 0),
      rate: won + lost > 0 ? Math.round((won / (won + lost)) * 100) : null,
    };
  }).filter((x) => x.total > 0);

  const in90 = new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10);
  const expiry = contracts
    .filter((c) => c.status === "active" && c.endDate >= today && c.endDate <= in90)
    .sort((a, b) => a.endDate.localeCompare(b.endDate));

  return (
    <div className="mx-auto max-w-[1500px]">
      <PageHead
        eyebrow="التحليلات"
        title="التقارير والتحليلات"
        description={`أداء موحد عبر قطاعات ${settings.companyName} — العقود، التحصيل، الفرص، والأصول. كل جدول قابل للتصدير بصيغة CSV.`}
        meta={
          <span className="chip bg-white text-stone-muted">
            <Icon name="clock" className="size-3.5" />
            آخر تحديث للبيانات {fmtDate(new Date())}
          </span>
        }
      />

      {/* أداء القطاعات */}
      <Card
        eyebrow="مقارنة القطاعات"
        title="أداء القطاعات الأربعة"
        subtitle="القيمة التعاقدية، التحصيل، المتأخرات، وحجم العلاقات"
        pad={false}
        action={
          <ExportButton
            filename="sawa-sector-performance.csv"
            header={["القطاع", "المنصة", "عقود سارية", "إجمالي العقود", "قيمة العقود", "المحصَّل", "نسبة التحصيل", "المتأخرات", "العملاء", "طلبات مفتوحة", "الأصول"]}
            rows={dash.bySector.map((s) => [
              sectorOf(s.sector).ar,
              sectorOf(s.sector).brand,
              s.contracts,
              contracts.filter((c) => c.sector === s.sector).length,
              s.value,
              s.collected,
              s.value > 0 ? `${Math.round((s.collected / s.value) * 100)}%` : "0%",
              s.outstanding,
              s.clients,
              s.leads,
              s.items,
            ])}
          />
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse">
            <thead>
              <tr>
                {["القطاع / المنصة", "عقود سارية", "قيمة العقود", "المحصَّل", "نسبة التحصيل", "متبقٍ", "عملاء", "طلبات", "أصول", ""].map((h) => (
                  <th key={h} className="th">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {dash.bySector
                .filter((s) => sector === "all" || s.sector === sector)
                .map((s) => {
                  const meta = sectorOf(s.sector);
                  const ratio = s.value > 0 ? Math.round((s.collected / s.value) * 100) : 0;
                  return (
                    <tr key={s.sector} className="row-hover border-b border-sand-100 last:border-0">
                      <td className="td">
                        <span className="flex items-center gap-2.5">
                          <span className="grid size-8 shrink-0 place-items-center rounded-[9px]" style={{ background: meta.tint, color: meta.color }}>
                            <Icon name={sectorIcon(s.sector)} className="size-4" />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-[0.84rem] font-semibold text-ink-900">{meta.ar}</span>
                            <span className="block truncate font-mono text-[0.66rem] text-stone-muted">{meta.site}</span>
                          </span>
                        </span>
                      </td>
                      <td className="td tabular text-[0.84rem] font-semibold">{s.contracts}</td>
                      <td className="td tabular text-[0.84rem]">{fmtMoney(s.value)}</td>
                      <td className="td tabular text-[0.84rem] text-brand-500">{fmtMoney(s.collected)}</td>
                      <td className="td min-w-[120px]">
                        <span className="tabular mb-1 block text-[0.72rem] text-stone-muted">{ratio}٪</span>
                        <Progress value={ratio} color={meta.color} height={5} />
                      </td>
                      <td className="td tabular text-[0.84rem] text-copper-500">{fmtCompact(s.outstanding)}</td>
                      <td className="td tabular text-[0.84rem]">{s.clients}</td>
                      <td className="td tabular text-[0.84rem]">{s.leads}</td>
                      <td className="td tabular text-[0.84rem]">{s.items}</td>
                      <td className="td">
                        <Link href={`/dashboard?sector=${s.sector}`} className="btn btn-ghost btn-sm">
                          لوحة القطاع
                        </Link>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card
          className="lg:col-span-2"
          eyebrow="التدفقات النقدية"
          title="المستحق مقابل المحصَّل"
          action={<Legend items={[{ name: "المستحق", color: "#DED9C9" }, { name: "المحصَّل", color: "#1F6F4A" }]} />}
        >
          <ColumnChart
            data={dash.months.map((m) => ({
              label: m.label,
              values: [
                { v: m.due, color: "#DED9C9", name: "المستحق" },
                { v: m.collected, color: "#1F6F4A", name: "المحصَّل" },
              ],
            }))}
            height={190}
          />
        </Card>

        <Card eyebrow="التوزيع" title="أنواع التعاقدات بالقيمة">
          {kindAgg.length === 0 ? (
            <Empty title="لا بيانات" icon="contract" />
          ) : (
            <HBars rows={kindAgg} />
          )}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card eyebrow="المحفظة" title="حالات العقود بالعدد">
          <Donut
            slices={dash.byStatus.filter((s) => s.count > 0).map((s) => ({ label: contractStatus(s.status).ar, value: s.count, color: contractStatus(s.status).color ?? "#6F6A5E" }))}
            centerLabel="عدد العقود"
            centerValue={fmtNumber(dash.counts.contracts)}
            size={150}
          />
        </Card>

        <Card
          className="lg:col-span-2"
          eyebrow="قناة الطلبات"
          title="أداء مصادر الطلبات"
          subtitle="معدل التحويل = المحقق ÷ (المحقق + المفقود)"
          pad={false}
          action={
            <ExportButton
              filename="sawa-lead-sources.csv"
              header={["المصدر", "إجمالي الطلبات", "مفتوح", "محقق", "مفقود", "معدل التحويل", "القيمة التقديرية"]}
              rows={sourceAgg.map((s) => [s.source, s.total, s.open, s.won, s.lost, s.rate === null ? "—" : `${s.rate}%`, s.value])}
            />
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] border-collapse">
              <thead>
                <tr>{["المصدر", "الطلبات", "مفتوح", "محقق", "مفقود", "التحويل", "القيمة التقديرية"].map((h) => <th key={h} className="th">{h}</th>)}</tr>
              </thead>
              <tbody>
                {sourceAgg.length === 0 && (
                  <tr>
                    <td colSpan={7} className="td py-8 text-center text-xs text-stone-muted">
                      لا طلبات مسجّلة بعد.
                    </td>
                  </tr>
                )}
                {sourceAgg.map((s) => (
                  <tr key={s.source} className="row-hover border-b border-sand-100 last:border-0">
                    <td className="td text-[0.82rem] font-medium text-ink-800">{s.source}</td>
                    <td className="td tabular">{s.total}</td>
                    <td className="td tabular text-info-500">{s.open}</td>
                    <td className="td tabular text-brand-500">{s.won}</td>
                    <td className="td tabular text-danger-500">{s.lost}</td>
                    <td className="td">
                      {s.rate === null ? (
                        <span className="text-[0.75rem] text-stone-muted">—</span>
                      ) : (
                        <span className="tabular chip bg-brand-50 text-brand-500">{s.rate}٪</span>
                      )}
                    </td>
                    <td className="td tabular text-[0.82rem]">{fmtCompact(s.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card
          eyebrow="العلاقات"
          title="أكبر 12 عميلًا بالقيمة التعاقدية"
          pad={false}
          action={
            <ExportButton
              filename="sawa-top-clients.csv"
              header={["العميل", "القطاع", "عدد العقود", "قيمة العقود", "المحصَّل", "المتأخرات", "الحالة"]}
              rows={clientAgg.map((c) => [c.client.name, sectorOf(c.client.sector).ar, c.count, c.value, c.collected, c.overdue, c.client.status])}
            />
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse">
              <thead>
                <tr>{["العميل", "العقود", "القيمة", "المحصَّل", "المتأخرات"].map((h) => <th key={h} className="th">{h}</th>)}</tr>
              </thead>
              <tbody>
                {clientAgg.length === 0 && (
                  <tr>
                    <td colSpan={5} className="td py-8 text-center text-xs text-stone-muted">
                      لا عملاء بعقود بعد.
                    </td>
                  </tr>
                )}
                {clientAgg.map((c) => (
                  <tr key={c.client.id} className="row-hover border-b border-sand-100 last:border-0">
                    <td className="td">
                      <Link href={`/clients/${c.client.id}`} className="flex items-center gap-2">
                        <SectorTag sector={sectorOf(c.client.sector)} withName={false} />
                        <span className="truncate text-[0.82rem] font-medium text-ink-900 hover:text-brand-500">{c.client.name}</span>
                      </Link>
                    </td>
                    <td className="td tabular">{c.count}</td>
                    <td className="td tabular text-[0.82rem] font-semibold">{fmtMoney(c.value)}</td>
                    <td className="td tabular text-[0.82rem] text-brand-500">{fmtMoney(c.collected)}</td>
                    <td className="td tabular text-[0.82rem]" style={{ color: c.overdue > 0 ? "#9C2F2F" : "#6F6A5E" }}>
                      {c.overdue > 0 ? fmtCompact(c.overdue) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card
          eyebrow="التجديدات"
          title="عقود تنتهي خلال 90 يومًا"
          subtitle={`${expiry.length} عقدًا داخل نافذة التجديد`}
          pad={false}
          action={
            <ExportButton
              filename="sawa-expiring-contracts.csv"
              header={["رقم العقد", "الموضوع", "العميل", "القطاع", "تاريخ النهاية", "الأيام المتبقية", "القيمة"]}
              rows={expiry.map((c) => [c.code, c.title, c.clientName, sectorOf(c.sector).ar, c.endDate, relativeDays(c.endDate), n(c.totalValue)])}
            />
          }
        >
          {expiry.length === 0 ? (
            <Empty title="لا عقود تنتهي خلال 90 يومًا" icon="calendar" />
          ) : (
            <ul className="max-h-[420px] divide-y divide-sand-100 overflow-y-auto">
              {expiry.map((c) => (
                <li key={c.id} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-[10px]" style={{ background: sectorOf(c.sector).tint, color: sectorOf(c.sector).color }}>
                    <Icon name={sectorIcon(c.sector)} className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link href={`/contracts/${c.id}`} className="block truncate text-[0.82rem] font-semibold text-ink-900 hover:text-brand-500">
                      {c.title}
                    </Link>
                    <p className="tabular mt-0.5 truncate text-[0.68rem] text-stone-muted">
                      {c.code} · {c.clientName} · {fmtMoney(c.totalValue, c.currency)}
                    </p>
                  </div>
                  <span className="shrink-0 text-left">
                    <span className="tabular block text-[0.74rem] font-medium text-ink-800">{fmtShortDate(c.endDate)}</span>
                    <span className="block text-[0.66rem] text-warn-500">{relativeDays(c.endDate)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="mt-4" eyebrow="تفاصيل" title="سجل العقود الكامل" pad={false}
        action={
          <ExportButton
            filename="sawa-contracts.csv"
            header={["رقم العقد", "الموضوع", "العميل", "القطاع", "النوع", "الحالة", "العملة", "القيمة", "البداية", "النهاية", "المحصَّل", "المتبقي", "المسؤول"]}
            rows={contracts.map((c) => {
              const p = payByContract.get(c.id);
              return [
                c.code,
                c.title,
                c.clientName,
                sectorOf(c.sector).ar,
                kindLabel(c.sector, c.kind),
                contractStatus(c.status).ar,
                c.currency,
                n(c.totalValue),
                c.startDate,
                c.endDate,
                p?.collected ?? 0,
                Math.max(0, (p?.scheduled ?? 0) - (p?.collected ?? 0)),
                c.ownerName ?? "",
              ];
            })}
          />
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px] border-collapse">
            <thead>
              <tr>{["العقد", "العميل", "النوع", "المدة", "القيمة", "المحصَّل", "المتبقي", "الحالة"].map((h) => <th key={h} className="th">{h}</th>)}</tr>
            </thead>
            <tbody>
              {contracts.map((c) => {
                const p = payByContract.get(c.id);
                const remaining = Math.max(0, (p?.scheduled ?? 0) - (p?.collected ?? 0));
                return (
                  <tr key={c.id} className="row-hover border-b border-sand-100 last:border-0">
                    <td className="td">
                      <Link href={`/contracts/${c.id}`} className="block max-w-[240px] truncate text-[0.82rem] font-semibold text-ink-900 hover:text-brand-500">
                        {c.title}
                      </Link>
                      <span className="tabular block text-[0.66rem] text-stone-muted">{c.code}</span>
                    </td>
                    <td className="td max-w-[160px] truncate text-[0.8rem] text-ink-800">{c.clientName}</td>
                    <td className="td text-[0.76rem] text-stone-muted">{kindLabel(c.sector, c.kind)}</td>
                    <td className="td tabular text-[0.74rem] text-stone-muted">
                      {fmtShortDate(c.startDate)} → {fmtShortDate(c.endDate)}
                    </td>
                    <td className="td tabular text-[0.82rem] font-semibold">{fmtMoney(c.totalValue, c.currency)}</td>
                    <td className="td tabular text-[0.82rem] text-brand-500">{fmtMoney(p?.collected ?? 0, c.currency)}</td>
                    <td className="td tabular text-[0.82rem] text-copper-500">{fmtMoney(remaining, c.currency)}</td>
                    <td className="td">
                      <OptChip opt={contractStatus(c.status)} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pager meta={pageMeta(contractsTotal, page, perPage)} label="عقدًا" />
        <p className="border-t border-sand-100 px-4 py-2.5 text-[0.72rem] text-stone-muted">
          يُعرض {contracts.length} عقدًا من أصل {contractsTotal} — تصدير CSV أعلاه يشمل النتائج المطابقة كاملة.
        </p>
      </Card>
    </div>
  );
}
