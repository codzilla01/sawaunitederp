import Link from "next/link";
import { contractAggByClient, countClients, getClientCountries, getClientOptions, getTeam, listClients } from "@/lib/data";
import { Pager } from "@/components/Pager";
import { pageMeta } from "@/lib/paging";
import { fmtCompact, fmtDate, fmtMoney, fmtNumber, n } from "@/lib/format";
import { CLIENT_KINDS, SECTORS, clientStatus, labelOf, sectorOf } from "@/lib/domain";
import { Card, Empty, OptChip, PageHead, SectorTag, TableShell } from "@/components/ui";
import { Filters, type FilterDef } from "@/components/Filters";
import { Icon } from "@/components/Icon";
import { QuickActions } from "@/components/QuickActions";

export const dynamic = "force-dynamic";
export const metadata = { title: "العملاء والشركاء" };

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; sector?: string; status?: string; kind?: string; country?: string; sort?: string; dir?: string; page?: string; perPage?: string }>;
}) {
  const sp = await searchParams;
  const sector = sp.sector ?? "all";
  const page = Math.max(1, Number(sp.page ?? 1));
  const perPage = Math.min(100, Math.max(10, Number(sp.perPage ?? 25)));
  const filters = { q: sp.q, sector, status: sp.status, kind: sp.kind, country: sp.country, page, perPage };
  const [rows, team, countries, clientOpts, total] = await Promise.all([
    listClients(filters),
    getTeam(),
    getClientCountries(),
    getClientOptions(),
    countClients(filters),
  ]);

  // تجميع عقود العملاء المعروضين في هذه الصفحة فقط (استعلام واحد مجمّع)
  const agg = await contractAggByClient(rows.map((r) => r.id));

  const enriched = rows.map((c) => ({ ...c, stats: agg.get(c.id) ?? { count: 0, value: 0, active: 0 } }));
  const dir = sp.dir === "asc" ? 1 : -1;
  const sorted = [...enriched].sort((a, b) => {
    if (sp.sort === "value") return (a.stats.value - b.stats.value) * dir;
    if (sp.sort === "contracts") return (a.stats.count - b.stats.count) * dir;
    if (sp.sort === "name") return a.name.localeCompare(b.name, "ar") * dir;
    return (b.createdAt.getTime() - a.createdAt.getTime()) * dir;
  });

  const totalValue = sorted.reduce((s, c) => s + c.stats.value, 0);
  const defs: FilterDef[] = [
    { name: "sector", label: "القطاع", options: [{ value: "all", label: "كل القطاعات" }, ...SECTORS.map((s) => ({ value: s.id, label: s.ar }))] },
    { name: "status", label: "الحالة", options: [{ value: "all", label: "كل الحالات" }, ...["prospect", "active", "paused", "blocked"].map((v) => ({ value: v, label: clientStatus(v).ar }))] },
    { name: "kind", label: "التصنيف", options: [{ value: "all", label: "كل التصنيفات" }, ...CLIENT_KINDS.map((k) => ({ value: k.id, label: k.ar }))] },
    { name: "country", label: "الدولة", options: [{ value: "all", label: "كل الدول" }, ...countries.map((c) => ({ value: c, label: c }))] },
    {
      name: "sort",
      label: "الترتيب",
      options: [
        { value: "recent", label: "الأحدث إضافة" },
        { value: "value", label: "الأعلى قيمة تعاقدات" },
        { value: "contracts", label: "الأكثر تعاقدات" },
        { value: "name", label: "الاسم (أ-ي)" },
      ],
    },
  ];

  return (
    <div className="mx-auto max-w-[1500px]">
      <PageHead
        eyebrow="إدارة العلاقات"
        title="العملاء والشركاء"
        description="قاعدة موحّدة لجهات التعاقد في القطاعات الأربعة: تجار التجزئة، الموزعون، الشركات، الجهات الحكومية والأفراد."
        meta={
          <>
            <span className="chip bg-white text-stone-muted">
              <Icon name="clients" className="size-3.5" />
              {fmtNumber(total)} جهة · يُعرض {sorted.length}
            </span>
            <span className="chip bg-brand-50 text-brand-500">
              <Icon name="contract" className="size-3.5" />
              قيمة تعاقدات الصفحة {fmtCompact(totalValue)}
            </span>
            <span className="chip bg-white text-stone-muted">
              <Icon name="globe" className="size-3.5" />
              {countries.length} سوقًا
            </span>
          </>
        }
        actions={<QuickActions team={team} clients={clientOpts} sector={sector} buttons={["client", "contract"]} />}
      />

      <Filters defs={defs} placeholder="ابحث بالاسم أو الهاتف أو البريد أو المدينة…" />

      <Card pad={false}>
        {sorted.length === 0 ? (
          <Empty title="لا نتائج مطابقة" hint="جرّب توسيع نطاق البحث أو تغيير القطاع المحدد." icon="clients" />
        ) : (
          <TableShell
            head={[
              "العميل / الجهة",
              "القطاع والتصنيف",
              "التواصل",
              "مسؤول الحساب",
              <span key="s">العقود</span>,
              <span key="v">قيمة التعاقدات</span>,
              "الحالة",
              <span key="a">إجراءات</span>,
            ]}
          >
            {sorted.map((c) => {
              const owner = team.find((t) => t.id === c.ownerId);
              return (
                <tr key={c.id} className="row-hover border-b border-sand-100 last:border-0">
                  <td className="td">
                    <div className="flex items-start gap-2.5">
                      <span
                        className="grid size-9 shrink-0 place-items-center rounded-[10px] text-[0.72rem] font-bold"
                        style={{ background: sectorOf(c.sector).tint, color: sectorOf(c.sector).color }}
                      >
                        {c.name.slice(0, 2)}
                      </span>
                      <span className="min-w-0">
                        <Link href={`/clients/${c.id}`} className="block truncate text-[0.855rem] font-semibold text-ink-900 hover:text-brand-500">
                          {c.name}
                        </Link>
                        <span className="mt-0.5 block truncate text-[0.7rem] text-stone-muted">
                          {c.legalName || c.city || "—"} · {labelOf(CLIENT_KINDS, c.kind)}
                          {c.grade === "A" && <span className="mr-1.5 font-semibold text-copper-500">★ استراتيجي</span>}
                        </span>
                      </span>
                    </div>
                  </td>
                  <td className="td">
                    <SectorTag sector={sectorOf(c.sector)} />
                    <p className="mt-1 text-[0.7rem] text-stone-muted">{c.city || "—"}، {c.country}</p>
                  </td>
                  <td className="td">
                    <div className="flex flex-col gap-1 text-[0.74rem]">
                      {c.phone && (
                        <a href={`tel:${c.phone.replace(/\s/g, "")}`} className="tabular flex items-center gap-1.5 text-ink-800 hover:text-brand-500">
                          <Icon name="phone" className="size-3.5 text-stone-muted" />
                          {c.phone}
                        </a>
                      )}
                      {c.email && (
                        <a href={`mailto:${c.email}`} className="flex items-center gap-1.5 truncate text-stone-muted hover:text-brand-500">
                          <Icon name="mail" className="size-3.5" />
                          <span className="truncate">{c.email}</span>
                        </a>
                      )}
                    </div>
                  </td>
                  <td className="td text-[0.78rem]">
                    <span className="text-ink-800">{owner?.name ?? "—"}</span>
                    {owner && <span className="mt-0.5 block truncate text-[0.68rem] text-stone-muted">{owner.role}</span>}
                  </td>
                  <td className="td tabular text-[0.82rem]">
                    <span className="font-semibold text-ink-800">{c.stats.count}</span>
                    <span className="mt-0.5 block text-[0.68rem] text-stone-muted">{c.stats.active} ساري</span>
                  </td>
                  <td className="td">
                    <span className="tabular text-[0.855rem] font-semibold text-ink-900">{fmtMoney(c.stats.value, "EGP")}</span>
                  </td>
                  <td className="td">
                    <OptChip opt={clientStatus(c.status)} />
                  </td>
                  <td className="td">
                    <div className="flex items-center justify-end gap-1">
                      {c.whatsapp && (
                        <a
                          href={`https://wa.me/${c.whatsapp.replace(/[^\d]/g, "")}`}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-quiet btn-sm size-7 p-0"
                          title="مراسلة واتساب"
                        >
                          <Icon name="whatsapp" className="size-4 text-brand-500" />
                        </a>
                      )}
                      <Link href={`/clients/${c.id}`} className="btn btn-ghost btn-sm" title="الملف الكامل">
                        الملف
                        <Icon name="chevron" className="size-3.5 rotate-180" />
                      </Link>
                    </div>
                  </td>
                </tr>
              );
            })}
          </TableShell>
        )}
        <Pager meta={pageMeta(total, page, perPage)} label="جهة" />
      </Card>

      <p className="mt-3 text-[0.72rem] text-stone-muted">
        آخر إضافة: {sorted[0] ? fmtDate(sorted[0].createdAt) : "—"} · تُحتسب قيمة التعاقدات من كل العقود المرتبطة بالجهة بغضّ النظر عن حالتها.
      </p>
    </div>
  );
}
