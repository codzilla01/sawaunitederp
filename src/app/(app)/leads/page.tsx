import { getTeam, leadStats, listLeads } from "@/lib/data";
import { fmtCompact, fmtNumber, n } from "@/lib/format";
import { LEAD_SOURCES, LEAD_STATUSES, SECTORS, leadStatus } from "@/lib/domain";
import { Card, PageHead, Stat } from "@/components/ui";
import { HBars } from "@/components/charts";
import { Filters, type FilterDef } from "@/components/Filters";
import { LeadBoard } from "@/components/panels";
import { Icon } from "@/components/Icon";

export const dynamic = "force-dynamic";
export const metadata = { title: "الطلبات والفرص" };

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; sector?: string; status?: string; source?: string }>;
}) {
  const sp = await searchParams;
  const sector = sp.sector ?? "all";
  const filters = { q: sp.q, sector, status: sp.status, source: sp.source };
  // اللوحة تعرض أحدث 300 طلب، بينما البطاقات تُحتسب في قاعدة البيانات على كل المطابق
  const boardLimit = 300;
  const [rows, team, stats] = await Promise.all([listLeads({ ...filters, limit: boardLimit }), getTeam(), leadStats(filters)]);

  const hidden = Math.max(0, stats.total - rows.length);
  const openValue = stats.openValue;
  const wonValue = stats.wonValue;
  const conversion = stats.conversion;

  const bySource = LEAD_SOURCES.map((s) => ({
    label: s.ar.split("—")[0]!.trim(),
    value: rows.filter((r) => r.source === s.id).length,
    color: "#414B5C",
  })).filter((x) => x.value > 0);

  const bySector = SECTORS.map((s) => {
    const items = rows.filter((r) => r.sector === s.id);
    return {
      label: `${s.ar} — ${s.brand}`,
      value: items.reduce((a, r) => a + n(r.estimatedValue), 0),
      color: s.color,
      sub: `${items.length} طلبًا`,
    };
  });

  const defs: FilterDef[] = [
    { name: "sector", label: "القطاع", options: [{ value: "all", label: "كل القطاعات" }, ...SECTORS.map((s) => ({ value: s.id, label: s.ar }))] },
    { name: "status", label: "المرحلة", options: [{ value: "all", label: "كل المراحل" }, ...LEAD_STATUSES.map((s) => ({ value: s.id, label: s.ar }))] },
    { name: "source", label: "المصدر", options: [{ value: "all", label: "كل المصادر" }, ...LEAD_SOURCES.map((s) => ({ value: s.id, label: s.ar }))] },
  ];

  return (
    <div className="mx-auto max-w-[1500px]">
      <PageHead
        eyebrow="قناة الطلبات"
        title="الطلبات والفرص"
        description="كل ما يصل المجموعة من إنستجرام (sawa.united.egypt)، تيك توك (@sawa.united)، واتساب (+20 10 11225592) ومواقع sawaunited.net وsawafood.net وmasharycar.net."
        meta={
          <>
            <span className="chip bg-white text-stone-muted">
              <Icon name="leads" className="size-3.5" />
              {fmtNumber(stats.total)} طلبًا{hidden > 0 ? ` · تُعرض ${rows.length} في اللوحة` : ""}
            </span>
            <span className="chip bg-brand-50 text-brand-500">
              <Icon name="check" className="size-3.5" />
              معدل التحويل {conversion}٪
            </span>
            {stats.stale > 0 && (
              <span className="chip bg-warn-100 text-warn-500">
                <Icon name="clock" className="size-3.5" />
                {fmtNumber(stats.stale)} بانتظار المتابعة
              </span>
            )}
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="طلبات مفتوحة" value={fmtNumber(stats.open)} icon="leads" hint={`${fmtNumber(stats.total)} إجمالي`} />
        <Stat label="قيمة الفرص المفتوحة" value={fmtCompact(openValue)} icon="money" tone="#B4682F" tint="#F7EDE2" />
        <Stat label="طلبات مُحقَّقة" value={fmtNumber(stats.won)} icon="check" tone="#1F6F4A" tint="#E8F3EC" hint={`بقيمة ${fmtCompact(wonValue)}`} />
        <Stat label="طلبات مفقودة" value={fmtNumber(stats.lost)} icon="x" tone="#9C2F2F" tint="#F8E7E7" />
        <Stat label="بانتظار المتابعة" value={fmtNumber(stats.stale)} icon="clock" tone="#2F5D8C" tint="#E7EEF6" hint="أقدم من 3 أيام" />
      </div>

      {hidden > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-warn-100 bg-warn-100/50 px-3.5 py-2.5">
          <Icon name="layers" className="size-4 shrink-0 text-warn-500" />
          <p className="min-w-0 flex-1 text-[0.78rem] leading-relaxed text-ink-800">
            اللوحة تعرض أحدث {fmtNumber(rows.length)} طلبًا من أصل {fmtNumber(stats.total)}. البطاقات والإحصاءات أدناه محسوبة على كل النتائج في قاعدة البيانات.
          </p>
          <span className="chip bg-white text-stone-muted">ضيّق التصفية بالقطاع أو المرحلة أو المصدر لعرض الباقي</span>
        </div>
      )}

      <Filters defs={defs} placeholder="ابحث باسم صاحب الطلب أو الجهة أو الهاتف أو نص الرسالة…" />

      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <div className="min-w-0">
          <LeadBoard rows={rows} team={team} />
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Card eyebrow="قناة التسويق" title="الطلبات حسب المصدر" subtitle="أين يأتي عملاء المجموعة">
            {bySource.length === 0 ? (
              <p className="text-xs text-stone-muted">لا بيانات مصادر بعد.</p>
            ) : (
              <HBars rows={bySource} total={Math.max(...bySource.map((b) => b.value))} unit="طلب" />
            )}
          </Card>

          <Card eyebrow="التوزيع" title="قيمة الفرص حسب القطاع">
            {bySector.filter((b) => b.value > 0).length === 0 ? (
              <p className="text-xs text-stone-muted">لا قيم تقديرية مسجّلة.</p>
            ) : (
              <HBars rows={bySector.filter((b) => b.value > 0)} />
            )}
          </Card>

          <Card eyebrow="مسار البيع" title="مراحل المتابعة" pad={false}>
            <ul className="divide-y divide-sand-100">
              {LEAD_STATUSES.map((s) => {
                const items = rows.filter((r) => r.status === s.id);
                return (
                  <li key={s.id} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg" style={{ background: s.tint, color: s.color }}>
                      <Icon name={s.id === "won" ? "check" : s.id === "lost" ? "x" : s.id === "proposal" ? "contract" : "leads"} className="size-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[0.8rem] font-medium text-ink-800">{s.ar}</span>
                      <span className="tabular block text-[0.68rem] text-stone-muted">
                        {items.length} طلبًا · {fmtCompact(items.reduce((a, r) => a + n(r.estimatedValue), 0))}
                      </span>
                    </span>
                    <span className="tabular text-[0.8rem] font-semibold" style={{ color: leadStatus(s.id).color }}>
                      {rows.length ? Math.round((items.length / rows.length) * 100) : 0}٪
                    </span>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
