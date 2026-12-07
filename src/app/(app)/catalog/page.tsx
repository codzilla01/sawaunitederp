import { countCatalog, listCatalog, sumCatalog } from "@/lib/data";
import { Pager } from "@/components/Pager";
import { pageMeta } from "@/lib/paging";
import { fmtCompact, fmtNumber, n } from "@/lib/format";
import { CATALOG_CATEGORIES, ITEM_STATUSES, SECTORS, sectorOf } from "@/lib/domain";
import { Card, PageHead, Stat } from "@/components/ui";
import { Filters, type FilterDef } from "@/components/Filters";
import { CatalogGrid } from "@/components/panels";
import { Icon } from "@/components/Icon";

export const dynamic = "force-dynamic";
export const metadata = { title: "المنتجات والأصول" };

export default async function CatalogPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; sector?: string; category?: string; status?: string; page?: string; perPage?: string }>;
}) {
  const sp = await searchParams;
  const sector = sp.sector ?? "all";
  const page = Math.max(1, Number(sp.page ?? 1));
  const perPage = Math.min(96, Math.max(12, Number(sp.perPage ?? 24)));
  const filters = { q: sp.q, sector, category: sp.category, status: sp.status };
  const [rows, total, sums] = await Promise.all([
    listCatalog({ ...filters, page, perPage }),
    countCatalog(filters),
    sumCatalog(filters),
  ]);

  // الإحصاءات من تجميعات SQL على كل النتائج المطابقة لا على الصفحة المعروضة
  const stockValue = sums.stockValue;
  const needsAttention = sums.attention;
  const rented = sums.rented;
  const sectorsCount = SECTORS.filter((s) => s.id === sector || sector === "all").length;
  const cats = (sector !== "all" ? CATALOG_CATEGORIES[sector as keyof typeof CATALOG_CATEGORIES] : SECTORS.flatMap((s) => CATALOG_CATEGORIES[s.id])).filter(
    (c, i, arr) => arr.findIndex((x) => x.id === c.id) === i,
  );

  const defs: FilterDef[] = [
    { name: "sector", label: "القطاع", options: [{ value: "all", label: "كل القطاعات" }, ...SECTORS.map((s) => ({ value: s.id, label: s.ar }))] },
    { name: "category", label: "التصنيف", options: [{ value: "all", label: "كل التصنيفات" }, ...cats.map((c) => ({ value: c.id, label: c.ar }))] },
    { name: "status", label: "الحالة", options: [{ value: "all", label: "كل الحالات" }, ...ITEM_STATUSES.map((s) => ({ value: s.id, label: s.ar }))] },
  ];

  return (
    <div className="mx-auto max-w-[1500px]">
      <PageHead
        eyebrow="المخزون والأصول"
        title="المنتجات والأصول"
        description="كتالوج موحّد لأربعة عوالم: علامات ومنتجات غذائية، أسطول سيارات، وحدات عقارية، ومشتقات بترولية."
        meta={
          <>
            <span className="chip bg-white text-stone-muted">
              <Icon name="box" className="size-3.5" />
              {fmtNumber(total)} بندًا · يُعرض {rows.length}
            </span>
            {rows.some((r) => r.sector === "food") && (
              <span className="chip" style={{ background: sectorOf("food").tint, color: sectorOf("food").color }}>
                <Icon name="wheat" className="size-3.5" />
                120+ علامة شريكة · 1,400+ شريك تجزئة
              </span>
            )}
            {rented > 0 && (
              <span className="chip bg-info-100 text-info-500">
                <Icon name="car" className="size-3.5" />
                {rented} أصلًا مؤجَّرًا أو محجوزًا
              </span>
            )}
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="إجمالي البنود" value={fmtNumber(total)} icon="box" hint={`${cats.length} تصنيفًا · يُعرض ${rows.length}`} />
        <Stat label="القيمة التقديرية للمخزون" value={fmtCompact(stockValue)} icon="money" tone="#1F6F4A" tint="#E8F3EC" hint="السعر × الكمية" />
        <Stat label="مؤجَّر / محجوز" value={fmtNumber(rented)} icon="car" tone="#2F5D8C" tint="#E7EEF6" hint="أصول قيد التشغيل" />
        <Stat label="تحتاج انتباهًا" value={fmtNumber(needsAttention)} icon="alert" tone="#9C2F2F" tint="#F8E7E7" hint="مخزون منخفض أو صيانة" />
      </div>

      <Filters defs={defs} placeholder="ابحث بالاسم أو الكود أو العلامة التجارية أو الموقع…" />

      <Card pad={false} className="p-4">
        <CatalogGrid rows={rows} defaultSector={sector} total={total} />
        <Pager meta={pageMeta(total, page, perPage)} label="بندًا" />
      </Card>
    </div>
  );
}
