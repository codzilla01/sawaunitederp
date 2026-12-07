import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import type { Pool } from "pg";

/**
 * ترحيلات قاعدة البيانات عند الإقلاع.
 * - قاعدة جديدة: تُطبَّق كل الترحيلات من `drizzle/`.
 * - قاعدة قديمة أُنشئت سابقًا بـ `drizzle-kit push` (جداول موجودة بلا سجل ترحيلات): نُطبّق أولًا ترقية
 *   idempotent تُلحق بها ما استجدّ، ثم نسجّل خط الأساس كمُطبَّق فلا يُعاد إنشاء الجداول ولا تُفقد بيانات.
 * - قفل استشاري يمنع تشغيل الترحيل من نسختين في آنٍ واحد.
 */
const LOCK_ID = 727_274_001;

/** ترقية القواعد القديمة — كل أمر آمن عند التكرار */
export const LEGACY_UPGRADE_SQL: string[] = [
  `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "sessions_valid_after" timestamp`,
  // دمج مفاتيح محاولات الدخول المتكررة قبل فرض الفرادة
  `DELETE FROM "login_attempts" a USING "login_attempts" b WHERE a."key" = b."key" AND a."id" < b."id"`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "login_attempts_key_idx" ON "login_attempts" ("key")`,
  // الرموز القديمة كانت نصًا خامًا — تُبطَل لأن الجديدة تُخزَّن مجزّأة
  `DELETE FROM "reset_tokens"`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "reset_tokens_token_idx" ON "reset_tokens" ("token")`,
  `CREATE INDEX IF NOT EXISTS "contracts_client_idx" ON "contracts" ("client_id")`,
  `CREATE INDEX IF NOT EXISTS "contracts_status_idx" ON "contracts" ("status")`,
  `CREATE INDEX IF NOT EXISTS "contracts_end_date_idx" ON "contracts" ("end_date")`,
  `CREATE INDEX IF NOT EXISTS "payments_contract_idx" ON "contract_payments" ("contract_id")`,
  `CREATE INDEX IF NOT EXISTS "payments_due_status_idx" ON "contract_payments" ("due_date","status")`,
  `CREATE INDEX IF NOT EXISTS "activity_entity_idx" ON "activity_logs" ("entity_type","entity_id")`,
  `CREATE INDEX IF NOT EXISTS "activity_created_idx" ON "activity_logs" ("created_at")`,
  `CREATE INDEX IF NOT EXISTS "documents_entity_idx" ON "documents" ("entity_type","entity_id")`,
  `CREATE INDEX IF NOT EXISTS "notifications_status_idx" ON "notifications" ("status","scheduled_at")`,
];

export function migrationsFolder() {
  return process.env.MIGRATIONS_DIR || path.join(process.cwd(), "drizzle");
}

export type MigrationResult = { mode: "fresh" | "legacy-adopted" | "upgraded"; applied: boolean };

export async function runMigrations(pool: Pool, folder = migrationsFolder()): Promise<MigrationResult> {
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [LOCK_ID]);

    const probe = await client.query<{ users: string | null; mig: string | null }>(
      `SELECT to_regclass('public.users') AS users, to_regclass('drizzle.__drizzle_migrations') AS mig`,
    );
    const hasUsers = Boolean(probe.rows[0]?.users);
    let hasRecords = false;
    if (probe.rows[0]?.mig) {
      const c = await client.query<{ n: string }>(`SELECT count(*)::text AS n FROM drizzle.__drizzle_migrations`);
      hasRecords = Number(c.rows[0]?.n ?? 0) > 0;
    }

    let mode: MigrationResult["mode"] = hasRecords ? "upgraded" : "fresh";

    if (hasUsers && !hasRecords) {
      // قاعدة قديمة بلا سجل ترحيلات
      const files = readMigrationFiles({ migrationsFolder: folder });
      const baseline = files[0];
      if (!baseline) throw new Error(`لا توجد ملفات ترحيل في ${folder}`);
      await client.query("BEGIN");
      try {
        for (const stmt of LEGACY_UPGRADE_SQL) await client.query(stmt);
        await client.query(`CREATE SCHEMA IF NOT EXISTS "drizzle"`);
        await client.query(
          `CREATE TABLE IF NOT EXISTS "drizzle"."__drizzle_migrations" (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint)`,
        );
        await client.query(`INSERT INTO "drizzle"."__drizzle_migrations" ("hash","created_at") VALUES ($1,$2)`, [
          baseline.hash,
          baseline.folderMillis,
        ]);
        await client.query("COMMIT");
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      }
      mode = "legacy-adopted";
    }

    await migrate(drizzle(client), { migrationsFolder: folder });
    return { mode, applied: true };
  } finally {
    try {
      await client.query("SELECT pg_advisory_unlock($1)", [LOCK_ID]);
    } catch {
      /* الاتصال سيُغلق على أي حال */
    }
    client.release();
  }
}
