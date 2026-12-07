/**
 * قراءة أخطاء PostgreSQL بصورة موثوقة.
 * drizzle-orm (0.4x) يغلّف خطأ pg داخل DrizzleQueryError فتكون الرسالة «Failed query…»
 * ويبقى رمز SQLSTATE الحقيقي في error.cause.code — فالبحث في نص الرسالة عن "unique" لا يعمل.
 */

type PgLikeError = { code?: unknown; constraint?: unknown; detail?: unknown; cause?: unknown; message?: unknown };

function pgError(e: unknown): PgLikeError | null {
  let current: unknown = e;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth++) {
    const err = current as PgLikeError;
    if (typeof err.code === "string") return err;
    current = err.cause;
  }
  return null;
}

export function pgCode(e: unknown): string | null {
  const err = pgError(e);
  return typeof err?.code === "string" ? err.code : null;
}

/** 23505 — انتهاك قيد فريد (اختياريًا: اسم القيد/الفهرس يحتوي نصًا معينًا) */
export function isUniqueViolation(e: unknown, constraintHint?: string): boolean {
  const err = pgError(e);
  if (!err || err.code !== "23505") return false;
  if (!constraintHint) return true;
  return typeof err.constraint === "string" && err.constraint.includes(constraintHint);
}

/** 23503 — انتهاك مفتاح أجنبي (سجل مرتبط بسجلات أخرى) */
export function isForeignKeyViolation(e: unknown): boolean {
  return pgCode(e) === "23503";
}

/** رسالة مختصرة صالحة للسجل دون كشف تفاصيل الاستعلام للمستخدم */
export function describeError(e: unknown): string {
  const err = pgError(e);
  if (err?.code) return `PG ${String(err.code)}${err.constraint ? ` (${String(err.constraint)})` : ""}`;
  if (e instanceof Error) return e.message.split("\n")[0]!.slice(0, 300);
  return "خطأ غير معروف";
}
