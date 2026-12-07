import { desc, eq, inArray, sql } from "drizzle-orm";
import { getTableColumns } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { db, pool } from "@/db";
import {
  activityLogs,
  backups,
  catalogItems,
  clients,
  companySettings,
  contractApprovals,
  contractPayments,
  contracts,
  documents,
  errorLogs,
  etaSubmissions,
  exchangeRates,
  invoices,
  leads,
  loginAttempts,
  notifications,
  tasks,
  teamMembers,
  users,
} from "@/db/schema";
import { getObject, putObject, removeObject, type StorageBackend } from "./storage";

/**
 * جدول النسخ الكامل. الترتيب مهم: الجداول الأب قبل الأبناء (يُستعمل عند الاستعادة).
 * أي جدول جديد يُضاف هنا ليُضمَّن تلقائيًا.
 */
export const BACKUP_TABLES = {
  users,
  team_members: teamMembers,
  clients,
  contracts,
  contract_payments: contractPayments,
  contract_approvals: contractApprovals,
  leads,
  catalog_items: catalogItems,
  tasks,
  activity_logs: activityLogs,
  company_settings: companySettings,
  documents,
  invoices,
  eta_submissions: etaSubmissions,
  exchange_rates: exchangeRates,
  notifications,
  error_logs: errorLogs,
  login_attempts: loginAttempts,
  backups,
} as const;

/** جداول لا تُستعاد (حالة تشغيلية لا بيانات عمل) */
const RESTORE_SKIP = new Set(["backups", "login_attempts"]);

export type BackupResult = { ok: boolean; id?: number; name?: string; rows?: number; tables?: number; storage?: string; size?: number; error?: string };

export const BACKUP_RETENTION_COUNT = Math.max(3, Number(process.env.BACKUP_RETENTION_COUNT) || 30);

/**
 * إنشاء نسخة احتياطية كاملة (JSON) وحفظها في طبقة التخزين المعتمدة.
 * تُستدعى من إجراء المستخدم، ومن نقطة cron، ومن المُجدوِل التلقائي داخل التطبيق.
 */
export async function performBackup(actor = "النظام"): Promise<BackupResult> {
  try {
    const dump: Record<string, unknown[]> = {};
    let rows = 0;
    // لقطة متسقة: كل الجداول داخل معاملة واحدة بعزل REPEATABLE READ
    await db.transaction(
      async (tx) => {
        for (const [name, table] of Object.entries(BACKUP_TABLES)) {
          if (name === "backups") continue; // تجنّب تضخّم متتالٍ
          const data = await tx.select().from(table as never);
          dump[name] = data as unknown[];
          rows += data.length;
        }
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
    const tables = Object.keys(dump).length;
    const payload = JSON.stringify({ version: 2, createdAt: new Date().toISOString(), actor, tables, rows, dump });
    const bytes = new TextEncoder().encode(payload);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    const key = `backups/sawa-${stamp}.json`;
    const stored = await putObject(key, bytes, "application/json");
    const [row] = await db
      .insert(backups)
      .values({ name: key.split("/").pop()!, storage: stored.storage, path: stored.path, size: bytes.length, tables, rows, createdBy: actor })
      .returning();
    await pruneBackups().catch((e) => console.error("[backup] retention failed:", e instanceof Error ? e.message : e));
    return { ok: true, id: row?.id, name: row?.name, rows, tables, storage: stored.storage, size: bytes.length };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "فشل إنشاء النسخة" };
  }
}

/** يحذف أقدم النسخ ويُبقي آخر BACKUP_RETENTION_COUNT */
export async function pruneBackups(keep = BACKUP_RETENTION_COUNT) {
  const all = await db.select().from(backups).orderBy(desc(backups.createdAt), desc(backups.id));
  const stale = all.slice(keep);
  if (!stale.length) return 0;
  for (const b of stale) {
    await removeObject(b.storage as StorageBackend, b.path).catch(() => undefined);
  }
  await db.delete(backups).where(
    inArray(
      backups.id,
      stale.map((b) => b.id),
    ),
  );
  return stale.length;
}

/* ================================== الاستعادة ================================== */

export type BackupFile = { version: number; createdAt?: string; dump: Record<string, unknown[]> };

export function parseBackupFile(text: string): { ok: true; file: BackupFile } | { ok: false; error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "الملف ليس JSON صالحًا" };
  }
  const obj = raw as { version?: unknown; dump?: unknown; createdAt?: unknown };
  if (!obj || typeof obj !== "object" || typeof obj.version !== "number" || !obj.dump || typeof obj.dump !== "object") {
    return { ok: false, error: "صيغة النسخة غير معروفة (يجب أن تحوي version وdump)" };
  }
  if (obj.version > 2) return { ok: false, error: `نسخة من إصدار أحدث (v${obj.version}) لا يدعمها هذا الإصدار` };
  const dump = obj.dump as Record<string, unknown>;
  if (!Array.isArray(dump.users) || !Array.isArray(dump.company_settings)) {
    return { ok: false, error: "النسخة ناقصة: جدول المستخدمين أو الإعدادات غير موجود" };
  }
  for (const [name, rows] of Object.entries(dump)) {
    if (!Array.isArray(rows)) return { ok: false, error: `جدول ${name} في النسخة ليس قائمة` };
  }
  if (!(dump.users as unknown[]).some((u) => (u as { role?: string; active?: boolean })?.role === "admin" && (u as { active?: boolean }).active !== false)) {
    return { ok: false, error: "النسخة لا تحوي أي مدير نظام فعّال — الاستعادة ستقفلك خارج المنظومة" };
  }
  return { ok: true, file: { version: obj.version, createdAt: typeof obj.createdAt === "string" ? obj.createdAt : undefined, dump: dump as Record<string, unknown[]> } };
}

/** يعيد الأعمدة الزمنية من نص ISO إلى Date (JSON لا يحفظ نوع Date) */
function reviveRows(table: PgTable, rows: unknown[]): Record<string, unknown>[] {
  const cols = getTableColumns(table);
  const tsKeys = Object.entries(cols)
    .filter(([, c]) => (c as { columnType: string }).columnType === "PgTimestamp")
    .map(([k]) => k);
  return rows.map((r) => {
    const row = { ...(r as Record<string, unknown>) };
    for (const k of tsKeys) {
      const v = row[k];
      if (typeof v === "string") row[k] = new Date(v);
    }
    return row;
  });
}

const CHUNK = 400;

export type RestoreResult = { ok: boolean; tables?: number; rows?: number; safetyBackup?: string; error?: string };

/**
 * استعادة كاملة داخل معاملة واحدة: إمّا ينجح كل شيء أو تبقى البيانات كما كانت.
 * تُؤخذ نسخة أمان تلقائية قبل البدء.
 */
export async function restoreFromBackup(file: BackupFile, actor: string): Promise<RestoreResult> {
  const safety = await performBackup(`قبل الاستعادة — ${actor}`);
  if (!safety.ok) return { ok: false, error: `تعذّر أخذ نسخة أمان قبل الاستعادة: ${safety.error}` };

  const entries = Object.entries(BACKUP_TABLES).filter(([name]) => !RESTORE_SKIP.has(name));
  let totalRows = 0;
  try {
    await db.transaction(async (tx) => {
      // نفرّغ كل الجداول المستعادة دفعة واحدة (CASCADE يشمل reset_tokens وغيرها المرتبطة)
      const names = entries.map(([n]) => `"${n}"`).join(", ");
      await tx.execute(sql.raw(`TRUNCATE ${names} RESTART IDENTITY CASCADE`));
      for (const [name, table] of entries) {
        const rows = file.dump[name];
        if (!rows?.length) continue;
        const revived = reviveRows(table as unknown as PgTable, rows);
        for (let i = 0; i < revived.length; i += CHUNK) {
          await tx.insert(table as never).values(revived.slice(i, i + CHUNK) as never);
        }
        totalRows += revived.length;
      }
      // أعد ضبط المتسلسلات لتبدأ بعد أكبر معرّف مستعاد
      for (const [name, table] of entries) {
        const cols = getTableColumns(table as unknown as PgTable);
        const hasSerialId = "id" in cols && (cols.id as { dataType: string }).dataType === "number";
        if (!hasSerialId) continue;
        await tx.execute(
          sql.raw(`SELECT setval(pg_get_serial_sequence('"${name}"', 'id'), COALESCE((SELECT MAX(id) FROM "${name}"), 0) + 1, false)`),
        );
      }
    });
  } catch (e) {
    return { ok: false, error: `فشلت الاستعادة وتم التراجع عنها دون أي تغيير: ${e instanceof Error ? e.message.split("\n")[0] : "خطأ"}` };
  }
  // الجلسات القديمة لم تعد مرتبطة بنفس المستخدمين — نبطلها جميعًا
  await pool.query(`UPDATE users SET sessions_valid_after = now()`).catch(() => undefined);
  return { ok: true, tables: entries.length, rows: totalRows, safetyBackup: safety.name };
}

/** قراءة نسخة مخزَّنة بمعرّفها */
export async function loadBackupById(id: number): Promise<{ ok: true; text: string; name: string } | { ok: false; error: string }> {
  const [row] = await db.select().from(backups).where(eq(backups.id, id));
  if (!row) return { ok: false, error: "النسخة غير موجودة" };
  const bytes = await getObject(row.storage as StorageBackend, row.path);
  if (!bytes) return { ok: false, error: "ملف النسخة غير موجود في التخزين" };
  return { ok: true, text: new TextDecoder().decode(bytes), name: row.name };
}
