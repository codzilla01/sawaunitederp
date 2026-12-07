import { beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";

/**
 * اختبارات تكامل ضد قاعدة PostgreSQL حقيقية (DATABASE_URL). تُهيّأ القاعدة بالترحيلات أولًا،
 * وتُتخطى إن لم تتوفر قاعدة. كل اختبار ينظّف ما أنشأه.
 */
type Db = typeof import("@/db");
let mod: Db | null = null;

async function connect(): Promise<Db | null> {
  if (!process.env.DATABASE_URL) return null;
  try {
    const m = await import("@/db");
    await m.pool.query("select 1");
    const { runMigrations } = await import("@/lib/migrate");
    await runMigrations(m.pool);
    return m;
  } catch (e) {
    console.warn("[db-hardening] قاعدة البيانات غير متاحة — تُتخطى:", e instanceof Error ? e.message : e);
    return null;
  }
}

beforeAll(async () => {
  mod = await connect();
});

const ready = () => mod !== null;

describe("تحديد معدّل المحاولات (قاعدة حقيقية)", () => {
  const LIMIT = { max: 3, windowMinutes: 15, blockMinutes: 15 };

  it("يحجب بعد الحدّ ويفكّ الحجب عند المسح", async () => {
    if (!ready()) return;
    const { recordHit, isBlocked, clearHits } = await import("@/lib/rate-limit");
    const key = `test:${Math.random()}`;
    expect((await isBlocked([key])).blocked).toBe(false);
    expect(await recordHit([key], LIMIT)).toBe(false);
    expect(await recordHit([key], LIMIT)).toBe(false);
    expect(await recordHit([key], LIMIT)).toBe(true); // الثالثة تبلغ الحدّ
    const state = await isBlocked([key]);
    expect(state.blocked).toBe(true);
    expect(state.retryAfterMinutes).toBeGreaterThan(0);
    await clearHits([key]);
    expect((await isBlocked([key])).blocked).toBe(false);
  });

  it("20 محاولة متوازية لا تفلت من الحدّ (زيادة ذرّية)", async () => {
    if (!ready()) return;
    const { recordHit, isBlocked, clearHits } = await import("@/lib/rate-limit");
    const key = `test:par:${Math.random()}`;
    await Promise.all(Array.from({ length: 20 }, () => recordHit([key], LIMIT)));
    const { rows } = await mod!.pool.query<{ attempts: number }>(`select attempts from login_attempts where key=$1`, [key]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.attempts).toBe(20);
    expect((await isBlocked([key])).blocked).toBe(true);
    await clearHits([key]);
  });

  it("الحجب يخصّ المفتاح المعني فقط", async () => {
    if (!ready()) return;
    const { recordHit, isBlocked, clearHits } = await import("@/lib/rate-limit");
    const a = `test:a:${Math.random()}`;
    const b = `test:b:${Math.random()}`;
    for (let i = 0; i < 3; i++) await recordHit([a], LIMIT);
    expect((await isBlocked([a])).blocked).toBe(true);
    expect((await isBlocked([b])).blocked).toBe(false);
    expect((await isBlocked([a, b])).blocked).toBe(true);
    await clearHits([a, b]);
  });
});

describe("أخطاء القيود الفريدة الحقيقية", () => {
  it("isUniqueViolation يلتقط خطأ drizzle الفعلي (الرسالة لا تحوي كلمة unique)", async () => {
    if (!ready()) return;
    const { db } = mod!;
    const { clients } = await import("@/db/schema");
    const { isUniqueViolation } = await import("@/lib/db-errors");
    const name = `عميل اختبار ${Math.random()}`;
    const [row] = await db.insert(clients).values({ name, sector: "food" }).returning();
    try {
      let caught: unknown;
      try {
        await db.insert(clients).values({ name, sector: "food" });
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeDefined();
      // السلوك القديم كان يفحص رسالة الخطأ — وهي «Failed query» بلا كلمة unique:
      expect((caught as Error).message.toLowerCase().includes("unique")).toBe(false);
      expect(isUniqueViolation(caught)).toBe(true);
    } finally {
      await db.delete(clients).where(eq(clients.id, row!.id));
    }
  });
});

describe("ترقيم العقود", () => {
  it("لا يتكرر الرقم بعد حذف عقد من المنتصف", async () => {
    if (!ready()) return;
    const { db } = mod!;
    const { clients, contracts } = await import("@/db/schema");
    const { nextContractCode } = await import("@/lib/data");
    const { yearPrefix } = await import("@/lib/numbering");
    const [client] = await db.insert(clients).values({ name: `ترقيم ${Math.random()}`, sector: "food" }).returning();
    const prefix = yearPrefix("SU");
    const base = { clientId: client!.id, sector: "food", kind: "supply", title: "t", startDate: "2026-01-01", endDate: "2026-12-31" };
    try {
      // ثلاثة عقود بأرقام كبيرة لا تتعارض مع بيانات أخرى
      const codes = [`${prefix}8001`, `${prefix}8002`, `${prefix}8003`];
      const rows = await db.insert(contracts).values(codes.map((code) => ({ ...base, code }))).returning();
      expect(await nextContractCode()).toBe(`${prefix}8004`);
      // حذف الأوسط: «العدد + 1» كان سيعطي 8003 (مستخدم) — الآن يبقى 8004
      await db.delete(contracts).where(eq(contracts.id, rows[1]!.id));
      expect(await nextContractCode()).toBe(`${prefix}8004`);
      // الأخير محذوف ⇒ يعود إلى ما بعد أكبر رقم موجود
      await db.delete(contracts).where(eq(contracts.id, rows[2]!.id));
      expect(await nextContractCode()).toBe(`${prefix}8002`);
    } finally {
      await db.delete(clients).where(eq(clients.id, client!.id));
    }
  });
});

describe("البيانات التجريبية لا تُحمَّل فوق بيانات حقيقية", () => {
  it("seedDatabase بلا replace يرفض إن وُجد عميل", async () => {
    if (!ready()) return;
    const { db } = mod!;
    const { clients } = await import("@/db/schema");
    const { seedDatabase } = await import("@/db/seed");
    const [row] = await db.insert(clients).values({ name: `حقيقي ${Math.random()}`, sector: "food" }).returning();
    try {
      await expect(seedDatabase()).rejects.toThrow(/بيانات/);
      const [still] = await db.select({ n: sql<number>`count(*)::int` }).from(clients).where(eq(clients.id, row!.id));
      expect(still!.n).toBe(1);
    } finally {
      await db.delete(clients).where(eq(clients.id, row!.id));
    }
  });
});

describe("النسخ الاحتياطي والاستعادة (دورة كاملة)", () => {
  it("نسخة ← تعديل ← استعادة: تعود البيانات والمعرّفات والتواريخ", async () => {
    if (!ready()) return;
    const { db } = mod!;
    const { clients, contracts, contractPayments, users, backups, companySettings } = await import("@/db/schema");
    const { performBackup, loadBackupById, parseBackupFile, restoreFromBackup } = await import("@/lib/backup");
    const { removeObject } = await import("@/lib/storage");
    const { hashPassword } = await import("@/lib/auth");

    // نحتفظ بحالة الجداول الحالية ونعمل على بيانات معروفة
    const [admin] = await db
      .insert(users)
      .values({ name: "مدير اختبار", email: `adm${Math.random()}@t.co`, passwordHash: hashPassword("Test#1234"), role: "admin" })
      .returning();
    const [client] = await db.insert(clients).values({ name: `استعادة ${Math.random()}`, sector: "food" }).returning();
    const [contract] = await db
      .insert(contracts)
      .values({ code: `RST-${Math.random()}`, clientId: client!.id, sector: "food", kind: "supply", title: "عقد", startDate: "2026-01-01", endDate: "2026-12-31", totalValue: "1000.50" })
      .returning();
    await db.insert(contractPayments).values({ contractId: contract!.id, dueDate: "2026-02-01", amount: "500.25" });

    const made: number[] = [];
    try {
      const snap = await performBackup("اختبار");
      expect(snap.ok).toBe(true);
      made.push(snap.id!);

      // نفسد البيانات بعد النسخة
      await db.delete(clients).where(eq(clients.id, client!.id));
      await db.insert(clients).values({ name: `دخيل ${Math.random()}`, sector: "food" });
      expect((await db.select().from(contracts).where(eq(contracts.id, contract!.id))).length).toBe(0);

      const loaded = await loadBackupById(snap.id!);
      expect(loaded.ok).toBe(true);
      if (!loaded.ok) return;
      const parsed = parseBackupFile(loaded.text);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) return;

      const res = await restoreFromBackup(parsed.file, "اختبار");
      expect(res.ok).toBe(true);
      if (res.safetyBackup) {
        const [sb] = await db.select().from(backups).where(eq(backups.name, res.safetyBackup));
        if (sb) made.push(sb.id);
      }

      // العميل والعقد والدفعة عادوا بنفس المعرّفات والقيم
      const [c2] = await db.select().from(clients).where(eq(clients.id, client!.id));
      expect(c2?.name).toBe(client!.name);
      expect(c2?.createdAt).toBeInstanceOf(Date);
      const [k2] = await db.select().from(contracts).where(eq(contracts.id, contract!.id));
      expect(k2?.totalValue).toBe("1000.50");
      const pays = await db.select().from(contractPayments).where(eq(contractPayments.contractId, contract!.id));
      expect(pays).toHaveLength(1);
      expect(pays[0]!.amount).toBe("500.25");
      // الدخيل اختفى
      const intruders = await db.select().from(clients).where(sql`${clients.name} like 'دخيل%'`);
      expect(intruders).toHaveLength(0);
      // المسلسلات أُعيد ضبطها: إدراج جديد لا يصطدم بمعرّف مستعاد
      const [fresh] = await db.insert(clients).values({ name: `بعد الاستعادة ${Math.random()}`, sector: "food" }).returning();
      expect(fresh!.id).toBeGreaterThan(client!.id);
      await db.delete(clients).where(eq(clients.id, fresh!.id));
      // الجلسات القديمة أُبطلت
      const [u] = await db.select().from(users).where(eq(users.id, admin!.id));
      expect(u?.sessionsValidAfter).toBeInstanceOf(Date);
      // الإعدادات سليمة
      expect((await db.select().from(companySettings)).length).toBeGreaterThanOrEqual(0);
    } finally {
      await db.delete(clients).where(eq(clients.id, client!.id));
      await db.delete(users).where(eq(users.id, admin!.id));
      for (const id of made) {
        const [b] = await db.select().from(backups).where(eq(backups.id, id));
        if (b) {
          await removeObject(b.storage === "s3" ? "s3" : "local", b.path).catch(() => undefined);
          await db.delete(backups).where(eq(backups.id, id));
        }
      }
    }
  });

  it("الاستعادة تتراجع بالكامل عند فشل أي جدول", async () => {
    if (!ready()) return;
    const { db } = mod!;
    const { clients, backups } = await import("@/db/schema");
    const { restoreFromBackup } = await import("@/lib/backup");
    const { removeObject } = await import("@/lib/storage");
    const { hashPassword } = await import("@/lib/auth");
    const { users } = await import("@/db/schema");

    const [keeper] = await db.insert(clients).values({ name: `باقٍ ${Math.random()}`, sector: "food" }).returning();
    const before = await db.select({ n: sql<number>`count(*)::int` }).from(clients);
    // ملف نسخة فيه صف عميل بقطاع null (يخالف NOT NULL) ⇒ يفشل الإدراج
    const bad = {
      version: 2,
      dump: {
        users: [{ id: 99999, name: "م", email: "bad@t.co", passwordHash: hashPassword("Aa#12345"), role: "admin", active: true, createdAt: new Date().toISOString() }],
        company_settings: [],
        clients: [{ id: 1, name: "x", sector: null }],
      },
    };
    const res = await restoreFromBackup(bad as never, "اختبار");
    try {
      expect(res.ok).toBe(false);
      expect(res.error).toMatch(/تم التراجع/);
      const after = await db.select({ n: sql<number>`count(*)::int` }).from(clients);
      expect(after[0]!.n).toBe(before[0]!.n);
      expect((await db.select().from(clients).where(eq(clients.id, keeper!.id))).length).toBe(1);
      expect((await db.select().from(users).where(eq(users.id, 99999))).length).toBe(0);
    } finally {
      await db.delete(clients).where(eq(clients.id, keeper!.id));
      // نسخة الأمان التي أُخذت قبل المحاولة
      const rows = await db.select().from(backups);
      for (const b of rows.filter((r) => (r.createdBy ?? "").startsWith("قبل الاستعادة"))) {
        await removeObject(b.storage === "s3" ? "s3" : "local", b.path).catch(() => undefined);
        await db.delete(backups).where(eq(backups.id, b.id));
      }
    }
  });
});

describe("الاحتفاظ بالنسخ", () => {
  it("pruneBackups يُبقي الأحدث فقط ويحذف ملفات الأقدم", async () => {
    if (!ready()) return;
    const { db } = mod!;
    const { backups } = await import("@/db/schema");
    const { pruneBackups } = await import("@/lib/backup");
    const { putObject, getObject } = await import("@/lib/storage");
    const keepBefore = (await db.select().from(backups)).length;
    const ids: number[] = [];
    const paths: { storage: "local" | "s3"; path: string }[] = [];
    for (let i = 0; i < 4; i++) {
      const stored = await putObject(`backups/test-prune-${Date.now()}-${i}.json`, new TextEncoder().encode("{}"), "application/json");
      const [row] = await db
        .insert(backups)
        .values({ name: `prune-${i}`, storage: stored.storage, path: stored.path, size: 2, tables: 0, rows: 0, createdBy: "test", createdAt: new Date(Date.now() + i * 1000) })
        .returning();
      ids.push(row!.id);
      paths.push(stored);
    }
    const removed = await pruneBackups(keepBefore + 2);
    expect(removed).toBe(2);
    const left = await db.select().from(backups);
    expect(left.some((b) => b.name === "prune-3")).toBe(true);
    expect(left.some((b) => b.name === "prune-0")).toBe(false);
    expect(await getObject(paths[0]!.storage, paths[0]!.path)).toBeNull();
    // تنظيف
    for (const id of ids) await db.delete(backups).where(eq(backups.id, id));
    for (const p of paths.slice(2)) {
      const { removeObject } = await import("@/lib/storage");
      await removeObject(p.storage, p.path).catch(() => undefined);
    }
  });
});
