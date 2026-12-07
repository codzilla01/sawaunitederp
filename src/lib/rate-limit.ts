import { pool } from "@/db";

/**
 * تحديد معدّل محاولات مبني على قاعدة البيانات (يصمد أمام إعادة التشغيل وتعدد النسخ).
 * الزيادة ذرّية عبر INSERT … ON CONFLICT فلا تتجاوز الطلبات المتوازية الحدّ.
 */
export type Limit = { max: number; windowMinutes: number; blockMinutes: number };

export const LOGIN_EMAIL_LIMIT: Limit = { max: 5, windowMinutes: 15, blockMinutes: 15 };
export const LOGIN_IP_LIMIT: Limit = { max: 40, windowMinutes: 15, blockMinutes: 15 };
export const RESET_REQUEST_LIMIT: Limit = { max: 5, windowMinutes: 60, blockMinutes: 60 };
export const SETUP_LIMIT: Limit = { max: 20, windowMinutes: 15, blockMinutes: 15 };

export type BlockState = { blocked: boolean; retryAfterMinutes: number };

/** هل أي من المفاتيح محجوب الآن؟ */
export async function isBlocked(keys: string[]): Promise<BlockState> {
  if (!keys.length) return { blocked: false, retryAfterMinutes: 0 };
  const { rows } = await pool.query<{ wait: string | null }>(
    `SELECT MAX(EXTRACT(EPOCH FROM (blocked_until - now()))) AS wait
       FROM login_attempts WHERE key = ANY($1) AND blocked_until IS NOT NULL AND blocked_until > now()`,
    [keys],
  );
  const wait = Number(rows[0]?.wait ?? 0);
  return wait > 0 ? { blocked: true, retryAfterMinutes: Math.max(1, Math.ceil(wait / 60)) } : { blocked: false, retryAfterMinutes: 0 };
}

/** يسجّل محاولة فاشلة (أو طلبًا محدودًا) على كل مفتاح؛ يعيد true إن أصبح أي منها محجوبًا */
export async function recordHit(keys: string[], limit: Limit): Promise<boolean> {
  let blocked = false;
  for (const key of keys) {
    const { rows } = await pool.query<{ blocked: boolean }>(
      `INSERT INTO login_attempts (key, attempts, last_at, blocked_until)
       VALUES ($1, 1, now(), CASE WHEN $2 <= 1 THEN now() + make_interval(mins => $4) ELSE NULL END)
       ON CONFLICT (key) DO UPDATE SET
         attempts = CASE WHEN login_attempts.last_at < now() - make_interval(mins => $3) THEN 1 ELSE login_attempts.attempts + 1 END,
         last_at = now(),
         blocked_until = CASE
           WHEN (CASE WHEN login_attempts.last_at < now() - make_interval(mins => $3) THEN 1 ELSE login_attempts.attempts + 1 END) >= $2
             THEN now() + make_interval(mins => $4)
           WHEN login_attempts.blocked_until IS NOT NULL AND login_attempts.blocked_until > now() THEN login_attempts.blocked_until
           ELSE NULL END
       RETURNING (blocked_until IS NOT NULL AND blocked_until > now()) AS blocked`,
      [key, limit.max, limit.windowMinutes, limit.blockMinutes],
    );
    if (rows[0]?.blocked) blocked = true;
  }
  return blocked;
}

export async function clearHits(keys: string[]) {
  if (!keys.length) return;
  await pool.query(`DELETE FROM login_attempts WHERE key = ANY($1)`, [keys]);
}

/** تنظيف السجلات القديمة (يُستدعى بين حين وآخر) */
export async function purgeStaleAttempts() {
  await pool.query(`DELETE FROM login_attempts WHERE last_at < now() - interval '2 days' AND (blocked_until IS NULL OR blocked_until < now())`);
}

export const emailKey = (email: string) => `email:${email.trim().toLowerCase()}`;
export const ipKey = (ip: string) => `ip:${ip}`;
