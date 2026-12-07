import Link from "next/link";
import { ensureSettings, getClientOptions, getDashboard, getTeam, recentLogs } from "@/lib/data";
import { fmtCompact, fmtDate, fmtMoney, fmtNumber, fmtShortDate, n, relativeDays } from "@/lib/format";
import { SECTORS, contractStatus, leadStatus, sectorOf } from "@/lib/domain";
import { durationLabel } from "@/lib/schedule";
import { Card, Chip, Empty, OptChip, PageHead, Progress, SectorTag, Stat, sectorIcon } from "@/components/ui";
import { ColumnChart, Donut, HBars, Legend } from "@/components/charts";
import { Icon } from "@/components/Icon";
import { QuickActions } from "@/components/QuickActions";
import { RenewButton, TaskToggle } from "@/components/row-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "لوحة التحكم" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ sector?: string }> }) {
  const sp = await searchParams;
  const sector = sp.sector ?? "all";
  const [dash, team, settings, clientOpts, logs] = await Promise.all([
    getDashboard(sector),
    getTeam(),
    ensureSettings(),
    getClientOptions(),
    recentLogs(8),
  ]);

  const isEmpty = dash.counts.contracts === 0 && dash.counts.clients === 0;
  const active = SECTORS.filter((s) => sector === "all" || s.id === sector);
  const lastMonth = dash.months[dash.months.length - 2];
  const thisMonth = dash.months[dash.months.length - 1]!;
  const momPct = lastMonth && lastMonth.collected > 0 ? Math.round(((thisMonth.collected - lastMonth.collected) / lastMonth.collected) * 100) : 0;

  return (
    <div className="mx-auto max-w-[1500px]">
      <PageHead
        eyebrow={sector === "all" ? "نظرة عامة على المجموعة" : `قطاع ${sectorOf(sector).ar}`}
        title={sector === "all" ? "أداء مجموعة سوا يونايتد" : `أداء قطاع ${sectorOf(sector).ar} — ${sectorOf(sector).brand}`}
        description={`${settings.tagline} · منظومة موحّدة لإدارة النشاط والتعاقدات عبر ${settings.markets}.`}
        meta={
          <>
            {active.map((s) => (
              <span key={s.id} className="chip" style={{ background: s.tint, color: s.color }}>
                <Icon name={sectorIcon(s.id)} className="size-3.5" />
                {s.ar}
                <span className="tabular opacity-70">{dash.bySector.find((x) => x.sector === s.id)?.contracts ?? 0}</span>
              </span>
            ))}
            <span className="chip bg-white text-stone-muted">
              <Icon name="clock" className="size-3.5" />
              {fmtDate(new Date())}
            </span>
          </>
        }
        actions={<QuickActions team={team} clients={clientOpts} sector={sector} buttons={["contract", "client", "lead"]} />}
      />

      {isEmpty && (
        <Card className="mb-4 border-copper-300/60 bg-copper-100/50">
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-copper-500">
              <Icon name="spark" className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink-900">قاعدة البيانات فارغة</p>
              <p className="mt-0.5 text-[0.8rem] leading-relaxed text-stone-muted">
                ابدأ بإضافة عملائك وعقودك من زر «إضافة» أعلاه. لاستعراض النظام ببيانات نموذجية يمكن لمدير المنظومة تحميلها من صفحة «النظام».
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* ============================ المؤشرات الرئيسية ============================ */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="قيمة العقود السارية"
          value={fmtCompact(dash.money.activeValue)}
          icon="contract"
          tone="#1F6F4A"
          tint="#E8F3EC"
          hint={`${dash.counts.activeContracts} عقدًا ساريًا من ${dash.counts.contracts}`}
        />
        <Stat
          label="المحصَّل هذا الشهر"
          value={fmtCompact(dash.money.monthCollected)}
          icon="money"
          tone="#2F5D8C"
          tint="#E7EEF6"
          trend={{ dir: momPct >= 0 ? "up" : "down", text: `${momPct >= 0 ? "+" : ""}${momPct}٪ عن الشهر السابق` }}
        />
        <Stat
          label="مستحقات لم تُحصَّل"
          value={fmtCompact(dash.money.outstanding)}
          icon="payments"
          tone="#B4682F"
          tint="#F7EDE2"
          hint={`منها متأخرة ${fmtCompact(dash.money.overdueValue)}`}
        />
        <Stat
          label="عملاء وشركاء"
          value={fmtNumber(dash.counts.clients)}
          icon="clients"
          tone="#414B5C"
          tint="#EAEDF2"
          hint={`${dash.counts.activeClients} نشط · ${dash.counts.openLeads} طلبًا قيد المتابعة`}
        />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "عقود تنتهي خلال 30 يومًا", value: dash.expiring.length, icon: "calendar" as const, tone: dash.expiring.length ? "#A9761B" : "#6F6A5E", href: "/contracts?status=active" },
          { label: "دفعات متأخرة", value: dash.overdueRows.length, icon: "alert" as const, tone: "#9C2F2F", href: "/payments?scope=overdue" },
          { label: "مهام الأسبوع", value: dash.dueSoonTasks.length, icon: "tasks" as const, tone: "#2F5D8C", href: "/tasks" },
          { label: "بنود الكتالوج والأصول", value: dash.counts.items, icon: "box" as const, tone: "#3F7D3A", href: "/catalog" },
        ].map((m) => (
          <Link
            key={m.label}
            href={sector === "all" ? m.href : `${m.href}&sector=${sector}`}
            className="card flex items-center gap-3 p-3.5 transition hover:-translate-y-0.5 hover:shadow-[0_10px_26px_rgba(14,21,18,0.08)]"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-[10px]" style={{ background: `${m.tone}18`, color: m.tone }}>
              <Icon name={m.icon} className="size-[17px]" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="tabular block text-lg font-semibold leading-none text-ink-900">{m.value}</span>
              <span className="mt-1 block truncate text-[0.72rem] text-stone-muted">{m.label}</span>
            </span>
            <Icon name="chevron" className="size-4 shrink-0 rotate-180 text-sand-400" />
          </Link>
        ))}
      </div>

      {/* ============================ التحصيل + الحالات ============================ */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card
          className="lg:col-span-2"
          eyebrow="التحصيل النقدي"
          title="المستحق مقابل المحصَّل — آخر 6 أشهر"
          subtitle={`إجمالي المحصَّل ${fmtMoney(dash.money.collected, "EGP")} من ${fmtMoney(dash.money.scheduled, "EGP")} مستحقات مجدولة`}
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
          />
          <div className="mt-4 grid grid-cols-3 gap-3 border-t border-sand-200 pt-3.5">
            {[
              { l: "نسبة التحصيل", v: `${dash.money.scheduled > 0 ? Math.round((dash.money.collected / dash.money.scheduled) * 100) : 0}٪`, c: "#1F6F4A" },
              { l: "متأخرات", v: fmtCompact(dash.money.overdueValue), c: "#9C2F2F" },
              { l: "متبقٍ للتحصيل", v: fmtCompact(dash.money.outstanding), c: "#B4682F" },
            ].map((x) => (
              <div key={x.l}>
                <p className="text-[0.7rem] text-stone-muted">{x.l}</p>
                <p className="tabular mt-0.5 text-base font-semibold" style={{ color: x.c }}>
                  {x.v}
                </p>
              </div>
            ))}
          </div>
        </Card>

        <Card eyebrow="المحفظة" title="حالات التعاقدات" subtitle={`${dash.counts.contracts} عقدًا في المنظومة`}>
          <Donut
            slices={dash.byStatus
              .filter((s) => s.count > 0)
              .map((s) => ({ label: contractStatus(s.status).ar, value: s.count, color: contractStatus(s.status).color ?? "#6F6A5E" }))}
            centerLabel="قيمة المحفظة الكلية"
            centerValue={fmtCompact(dash.money.totalValue)}
          />
          <Link href={sector === "all" ? "/contracts" : `/contracts?sector=${sector}`} className="btn btn-ghost btn-sm mt-4 w-full">
            عرض كل التعاقدات
            <Icon name="chevron" className="size-3.5 rotate-180" />
          </Link>
        </Card>
      </div>

      {/* ================================ القطاعات ================================ */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {dash.bySector
          .filter((s) => sector === "all" || s.sector === sector)
          .map((s) => {
            const meta = sectorOf(s.sector);
            const ratio = s.value > 0 ? Math.round((s.collected / s.value) * 100) : 0;
            return (
              <Link
                key={s.sector}
                href={`/dashboard?sector=${s.sector}`}
                className="card group relative overflow-hidden p-4 transition hover:-translate-y-0.5 hover:shadow-[0_12px_30px_rgba(14,21,18,0.1)]"
              >
                <span className="absolute inset-x-0 top-0 h-1" style={{ background: meta.color }} />
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[0.86rem] font-semibold text-ink-900">{meta.ar}</p>
                    <p className="truncate text-[0.68rem] text-stone-muted">
                      {meta.brand} · {meta.site}
                    </p>
                  </div>
                  <span className="grid size-9 shrink-0 place-items-center rounded-[10px]" style={{ background: meta.tint, color: meta.color }}>
                    <Icon name={sectorIcon(s.sector)} className="size-[18px]" />
                  </span>
                </div>
                <p className="tabular mt-3 text-[1.35rem] font-semibold leading-none text-ink-900">{fmtCompact(s.value)}</p>
                <div className="mt-2.5">
                  <div className="mb-1 flex items-center justify-between text-[0.68rem] text-stone-muted">
                    <span>التحصيل</span>
                    <span className="tabular">{ratio}٪</span>
                  </div>
                  <Progress value={ratio} color={meta.color} />
                </div>
                <div className="mt-3 grid grid-cols-4 gap-1 border-t border-sand-200 pt-2.5 text-center">
                  {[
                    { l: "عقود", v: s.contracts },
                    { l: "عملاء", v: s.clients },
                    { l: "طلبات", v: s.leads },
                    { l: "أصول", v: s.items },
                  ].map((x) => (
                    <span key={x.l}>
                      <span className="tabular block text-[0.85rem] font-semibold text-ink-800">{x.v}</span>
                      <span className="block text-[0.63rem] text-stone-muted">{x.l}</span>
                    </span>
                  ))}
                </div>
              </Link>
            );
          })}
      </div>

      {/* ======================= عقود تحتاج إجراء + دفعات ======================= */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card
          className="lg:col-span-2"
          eyebrow="متابعة التجديدات"
          title="عقود تتطلب إجراءً"
          subtitle={`تنتهي خلال ${settings.renewalAlertDays} يومًا أو تجاوزت تاريخ النهاية ولم تُحدَّث حالتها`}
          action={
            <Link href={sector === "all" ? "/contracts?status=active" : `/contracts?status=active&sector=${sector}`} className="btn btn-ghost btn-sm">
              كل العقود
            </Link>
          }
          pad={false}
        >
          {dash.expiring.length + dash.expiredActive.length === 0 ? (
            <Empty title="لا عقود تحتاج إجراءً حاليًا" hint="كل العقود السارية خارج نافذة التنبيه." icon="check" />
          ) : (
            <ul className="divide-y divide-sand-100">
              {[...dash.expiredActive, ...dash.expiring].slice(0, 7).map((c) => {
                const late = c.endDate < new Date().toISOString().slice(0, 10);
                return (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3 transition hover:bg-sand-50">
                    <span className="grid size-9 shrink-0 place-items-center rounded-[10px]" style={{ background: sectorOf(c.sector).tint, color: sectorOf(c.sector).color }}>
                      <Icon name={sectorIcon(c.sector)} className="size-[17px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <Link href={`/contracts/${c.id}`} className="block truncate text-[0.85rem] font-semibold text-ink-900 hover:text-brand-500">
                        {c.title}
                      </Link>
                      <p className="mt-0.5 truncate text-[0.72rem] text-stone-muted">
                        <span className="tabular">{c.code}</span> · {c.clientName} · {fmtMoney(c.totalValue, c.currency)} · {durationLabel(c.startDate, c.endDate)}
                      </p>
                    </div>
                    <Chip color={late ? "#9C2F2F" : "#A9761B"} tint={late ? "#F8E7E7" : "#FBF1DC"}>
                      <Icon name="calendar" className="size-3" />
                      {late ? `انتهى ${relativeDays(c.endDate)}` : relativeDays(c.endDate)}
                    </Chip>
                    <RenewButton contract={{ ...c, description: null }} />
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card
          eyebrow="الخزينة"
          title="دفعات قادمة ومتأخرة"
          subtitle="أقرب الاستحقاقات على مستوى المحفظة"
          action={
            <Link href={sector === "all" ? "/payments" : `/payments?sector=${sector}`} className="btn btn-quiet btn-sm">
              الكل
            </Link>
          }
          pad={false}
        >
          {dash.dueSoon.length === 0 ? (
            <Empty title="لا استحقاقات قريبة" icon="payments" />
          ) : (
            <ul className="divide-y divide-sand-100">
              {dash.dueSoon.map((p) => {
                const overdue = p.dueDate < new Date().toISOString().slice(0, 10);
                const remaining = Math.max(0, n(p.amount) - n(p.paidAmount));
                return (
                  <li key={p.id} className="px-4 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <Link href={`/contracts/${p.contractId}`} className="min-w-0 flex-1 truncate text-[0.8rem] font-medium text-ink-800 hover:text-brand-500">
                        {p.clientName}
                      </Link>
                      <span className="tabular shrink-0 text-[0.82rem] font-semibold" style={{ color: overdue ? "#9C2F2F" : "#1F6F4A" }}>
                        {fmtMoney(remaining, p.currency)}
                      </span>
                    </div>
                    <p className="mt-0.5 flex items-center justify-between text-[0.68rem] text-stone-muted">
                      <span className="truncate">
                        <span className="tabular">{p.contractCode}</span> · {p.label}
                      </span>
                      <span className="tabular shrink-0">{overdue ? `متأخرة ${relativeDays(p.dueDate)}` : fmtShortDate(p.dueDate)}</span>
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {/* ================== أكبر العملاء + الطلبات + المهام + السجل ================== */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card eyebrow="العلاقات" title="أكبر العملاء بقيمة التعاقدات" pad={false}>
          {dash.topClients.length === 0 ? (
            <Empty title="لا عملاء بعد" icon="clients" />
          ) : (
            <div className="p-4">
              <HBars
                rows={dash.topClients.map((t) => ({
                  label: t.client.name,
                  value: t.value,
                  color: sectorOf(t.client.sector).color,
                  sub: `${t.count} عقدًا`,
                }))}
              />
            </div>
          )}
        </Card>

        <Card
          eyebrow="قناة الطلبات"
          title="أحدث الطلبات الواردة"
          subtitle="إنستجرام · تيك توك · واتساب · المواقع"
          action={
            <Link href={sector === "all" ? "/leads" : `/leads?sector=${sector}`} className="btn btn-quiet btn-sm">
              الكل
            </Link>
          }
          pad={false}
        >
          {dash.recentLeads.length === 0 ? (
            <Empty title="لا طلبات واردة" icon="leads" />
          ) : (
            <ul className="divide-y divide-sand-100">
              {dash.recentLeads.map((l) => (
                <li key={l.id} className="px-4 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 flex-1 truncate text-[0.82rem] font-medium text-ink-800">{l.company || l.name}</p>
                    <OptChip opt={leadStatus(l.status)} />
                  </div>
                  <p className="mt-0.5 flex items-center justify-between gap-2 text-[0.68rem] text-stone-muted">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <SectorTag sector={sectorOf(l.sector)} withName={false} />
                      <span className="truncate">{l.name}</span>
                    </span>
                    <span className="tabular shrink-0">{fmtShortDate(l.createdAt)}</span>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card
          eyebrow="التنفيذ"
          title="مهام هذا الأسبوع"
          action={
            <Link href={sector === "all" ? "/tasks" : `/tasks?sector=${sector}`} className="btn btn-quiet btn-sm">
              الكل
            </Link>
          }
          pad={false}
        >
          {dash.dueSoonTasks.length === 0 ? (
            <Empty title="لا مهام مستحقة" hint="كل المتابعات منجزة — عمل ممتاز." icon="check" />
          ) : (
            <ul className="divide-y divide-sand-100">
              {dash.dueSoonTasks.slice(0, 6).map((t) => (
                <li key={t.id} className="flex items-start gap-2.5 px-4 py-2.5">
                  <TaskToggle task={t} compact />
                  <div className="min-w-0 flex-1">
                    <p className={`truncate text-[0.8rem] ${t.status === "done" ? "text-stone-muted line-through" : "text-ink-800"}`}>{t.title}</p>
                    <p className="mt-0.5 flex items-center gap-2 text-[0.68rem] text-stone-muted">
                      <span className="truncate">{t.assignee ?? "غير مسند"}</span>
                      <span className="tabular shrink-0">{relativeDays(t.dueDate)}</span>
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="mt-4" eyebrow="الأثر اليومي" title="سجل نشاط المنظومة" pad={false}>
        {logs.length === 0 ? (
          <Empty title="لا يوجد نشاط مسجَّل بعد" icon="clock" />
        ) : (
          <ul className="grid gap-x-6 gap-y-0 p-4 sm:grid-cols-2">
            {logs.map((l) => (
              <li key={l.id} className="flex items-start gap-2.5 border-b border-sand-100 py-2 last:border-0">
                <span className="mt-1 size-1.5 shrink-0 rounded-full bg-copper-300" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[0.8rem] text-ink-800">{l.description}</p>
                  <p className="mt-0.5 text-[0.68rem] text-stone-muted">
                    {l.actor} · {fmtShortDate(l.createdAt)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
