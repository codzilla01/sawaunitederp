import { readFileSync } from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { Client, Pool } from "pg";
import { runMigrations } from "@/lib/migrate";

/**
 * اختبارات ترحيل القاعدة على قاعدة PostgreSQL حقيقية (تُنشأ لكل اختبار قاعدة مؤقتة وتُحذف).
 * تُتخطى إن تعذّر الاتصال بـ PostgreSQL على عنوان DATABASE_URL.
 */
function adminUrl() {
  const u = new URL(process.env.TEST_PG_ADMIN_URL ?? process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:5432/postgres");
  u.pathname = "/postgres";
  return u.toString();
}
function urlFor(db: string) {
  const u = new URL(adminUrl());
  u.pathname = `/${db}`;
  return u.toString();
}

async function canConnect() {
  const c = new Client({ connectionString: adminUrl(), connectionTimeoutMillis: 3000 });
  try {
    await c.connect();
    await c.end();
    return true;
  } catch {
    return false;
  }
}

const available = await canConnect();
const created: string[] = [];

async function tempDb() {
  const name = `sawa_t_${randomBytes(4).toString("hex")}`;
  const admin = new Client({ connectionString: adminUrl() });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();
  created.push(name);
  return { name, pool: new Pool({ connectionString: urlFor(name), max: 3 }) };
}

afterAll(async () => {
  if (!available) return;
  const admin = new Client({ connectionString: adminUrl() });
  await admin.connect();
  for (const name of created) await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.end();
});

const FOLDER = path.join(process.cwd(), "drizzle");

describe.runIf(available)("ترحيل القاعدة", () => {
  it("قاعدة جديدة: يُنشأ المخطط كاملًا ويُسجَّل الترحيل، وإعادة التشغيل آمنة", async () => {
    const { pool } = await tempDb();
    try {
      const first = await runMigrations(pool, FOLDER);
      expect(first.mode).toBe("fresh");

      const tables = await pool.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY 1`,
      );
      const names = tables.rows.map((r) => r.table_name);
      for (const t of ["users", "clients", "contracts", "contract_payments", "invoices", "login_attempts", "reset_tokens", "backups", "documents"]) {
        expect(names).toContain(t);
      }
      const cols = await pool.query(`SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='sessions_valid_after'`);
      expect(cols.rowCount).toBe(1);

      const second = await runMigrations(pool, FOLDER);
      expect(second.mode).toBe("upgraded");
      const rec = await pool.query(`SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations`);
      expect(rec.rows[0].n).toBe(1);
    } finally {
      await pool.end();
    }
  });

  it("تشغيلان متزامنان لا يتعارضان (قفل استشاري)", async () => {
    const { pool } = await tempDb();
    try {
      const results = await Promise.all([runMigrations(pool, FOLDER), runMigrations(pool, FOLDER), runMigrations(pool, FOLDER)]);
      expect(results).toHaveLength(3);
      const rec = await pool.query(`SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations`);
      expect(rec.rows[0].n).toBe(1);
    } finally {
      await pool.end();
    }
  });

  it("قاعدة قديمة بلا سجل ترحيلات: تُرقّى دون فقد بيانات ويُسجَّل خط الأساس", async () => {
    const { pool } = await tempDb();
    try {
      // نحاكي قاعدة أُنشئت بـ drizzle-kit push في إصدار سابق: نطبّق المخطط ثم نزيل ما أُضيف لاحقًا
      const baseline = readFileSync(path.join(FOLDER, "0000_baseline.sql"), "utf8");
      for (const stmt of baseline.split("--> statement-breakpoint").map((x) => x.trim()).filter(Boolean)) await pool.query(stmt);
      await pool.query(`ALTER TABLE users DROP COLUMN sessions_valid_after`);
      for (const idx of [
        "login_attempts_key_idx", "reset_tokens_token_idx", "contracts_client_idx", "contracts_status_idx", "contracts_end_date_idx",
        "payments_contract_idx", "payments_due_status_idx", "activity_entity_idx", "activity_created_idx", "documents_entity_idx", "notifications_status_idx",
      ])
        await pool.query(`DROP INDEX IF EXISTS "${idx}"`);

      // بيانات «إنتاج» قديمة
      await pool.query(`INSERT INTO users (name,email,password_hash,role) VALUES ('مدير','old@x.com','salt:hash','admin')`);
      await pool.query(`INSERT INTO clients (name,sector) VALUES ('عميل قديم','food')`);
      await pool.query(`INSERT INTO login_attempts (key,attempts) VALUES ('a|1.1.1.1',2),('a|1.1.1.1',3),('b|x',1)`);
      await pool.query(`INSERT INTO reset_tokens (user_id,token,expires_at) VALUES (1,'plaintext-token', now() + interval '1 hour')`);

      const res = await runMigrations(pool, FOLDER);
      expect(res.mode).toBe("legacy-adopted");

      // البيانات سليمة
      expect((await pool.query(`SELECT email FROM users`)).rows[0].email).toBe("old@x.com");
      expect((await pool.query(`SELECT count(*)::int n FROM clients`)).rows[0].n).toBe(1);
      // التكرار دُمج والفهرس الفريد قائم
      expect((await pool.query(`SELECT count(*)::int n FROM login_attempts`)).rows[0].n).toBe(2);
      await expect(pool.query(`INSERT INTO login_attempts (key) VALUES ('b|x')`)).rejects.toMatchObject({ code: "23505" });
      // الرموز النصية الخام أُبطلت
      expect((await pool.query(`SELECT count(*)::int n FROM reset_tokens`)).rows[0].n).toBe(0);
      // العمود الجديد موجود
      expect((await pool.query(`SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='sessions_valid_after'`)).rowCount).toBe(1);
      // التسجيل: صف واحد، والتشغيل التالي «ترقية» عادية
      expect((await pool.query(`SELECT count(*)::int n FROM drizzle.__drizzle_migrations`)).rows[0].n).toBe(1);
      expect((await runMigrations(pool, FOLDER)).mode).toBe("upgraded");
    } finally {
      await pool.end();
    }
  });
});
