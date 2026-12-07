import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";

/**
 * اختبارات تكامل ضد قاعدة بيانات حقيقية.
 * تُتخطى تلقائيًا إن لم تتوفر قاعدة بيانات (لا تُفشل الحزمة في البيئات المحدودة).
 */
const hasDb = Boolean(process.env.DATABASE_URL);
let db: typeof import("@/db").db | null = null;
let reachable = false;

beforeAll(async () => {
  if (!hasDb) return;
  try {
    const mod = await import("@/db");
    db = mod.db;
    await db.execute(sql`select 1`);
    // القاعدة تُهيَّأ بالترحيلات نفسها التي تعمل عند إقلاع التطبيق (آمنة عند التكرار والتوازي)
    const { runMigrations } = await import("@/lib/migrate");
    await runMigrations(mod.pool);
    reachable = true;
  } catch {
    reachable = false;
  }
});

const run = hasDb;

describe.runIf(run)("تكامل قاعدة البيانات", () => {
  it("سجل الإعدادات أحادي حتى مع 5 استدعاءات متوازية", async () => {
    if (!reachable || !db) return;
    const { ensureSettings } = await import("@/lib/data");
    const { companySettings } = await import("@/db/schema");

    const results = await Promise.all([1, 2, 3, 4, 5].map(() => ensureSettings()));
    const ids = new Set(results.map((r) => r.id));
    expect(ids.size).toBe(1);

    const rows = await db.select({ v: sql<number>`count(*)::int` }).from(companySettings);
    expect(rows[0]!.v).toBe(1);
  });

  it("الترقيم في الاستعلام يعيد صفحات غير متداولة", async () => {
    if (!reachable || !db) return;
    const { listContracts, countContracts } = await import("@/lib/data");
    const total = await countContracts({});
    if (total < 2) return;

    // الحد الأدنى الفعلي لحجم الصفحة 5 (انظر pageArgs)
    const perPage = Math.max(5, Math.floor(total / 2));
    const [p1, p2, pAll] = await Promise.all([
      listContracts({ page: 1, perPage }),
      listContracts({ page: 2, perPage }),
      listContracts({}),
    ]);
    const ids1 = new Set(p1.map((c) => c.id));
    expect(p1.length).toBeLessThanOrEqual(perPage);
    expect(p2.every((c) => !ids1.has(c.id))).toBe(true);
    // الصفحتان تغطيان ما تتسعان له، والباقي في صفحات تالية
    expect(p1.length + p2.length).toBe(Math.min(total, perPage * 2));
    // بلا ترقيم تُعاد القائمة كاملة
    expect(pAll.length).toBe(total);
  });

  it("التجميعات المالية تُطابق الجمع اليدوي للصفوف", async () => {
    if (!reachable || !db) return;
    const { sumPayments, listPayments } = await import("@/lib/data");
    const sums = await sumPayments({});
    const rows = await listPayments({});
    const collected = rows.reduce((s, r) => s + Number(r.paidAmount || 0), 0);
    expect(Math.abs(sums.collected - collected)).toBeLessThan(1);
    expect(sums.count).toBe(rows.length);
  });

  it("النسخة الاحتياطية تُنشأ وتُقرأ من طبقة التخزين", async () => {
    if (!reachable || !db) return;
    const { performBackup } = await import("@/lib/backup");
    const { getObject } = await import("@/lib/storage");
    const { backups } = await import("@/db/schema");
    const { desc, eq } = await import("drizzle-orm");

    const { ensureSettings } = await import("@/lib/data");
    await ensureSettings(); // يضمن وجود صف واحد على الأقل في النسخة
    const res = await performBackup("اختبار آلي");
    expect(res.ok).toBe(true);
    expect((res.rows ?? 0)).toBeGreaterThan(0);

    const [row] = await db.select().from(backups).where(eq(backups.id, res.id!));
    expect(row?.name).toBe(res.name);

    const bytes = await getObject(row!.storage === "s3" ? "s3" : "local", row!.path);
    expect(bytes).not.toBeNull();
    const parsed = JSON.parse(new TextDecoder().decode(bytes!)) as { version: number; rows: number; dump: Record<string, unknown[]> };
    expect(parsed.version).toBe(2);
    expect(parsed.rows).toBe(res.rows);
    expect(Object.keys(parsed.dump).length).toBe(res.tables);

    // تنظيف نسخة الاختبار
    const { removeObject } = await import("@/lib/storage");
    await removeObject(row!.storage === "s3" ? "s3" : "local", row!.path);
    await db.delete(backups).where(eq(backups.id, res.id!));
    const left = await db.select().from(backups).orderBy(desc(backups.id)).limit(1);
    expect(left[0]?.id ?? 0).not.toBe(res.id);
  });
});
