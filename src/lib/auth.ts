import { randomBytes, scrypt as scryptCb, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { count, eq } from "drizzle-orm";
import { db } from "@/db";
import { users, type User } from "@/db/schema";
import { SESSION_COOKIE, readSessionToken } from "./session";
import { canEdit, roleOf } from "./domain";

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 32).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const a = Buffer.from(hash, "hex");
  const b = scryptSync(password, salt, 32);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** نسخة غير حاجبة للحلقة الرئيسية — تُستعمل في مسار الدخول حيث تتكرر المحاولات */
export function verifyPasswordAsync(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return Promise.resolve(false);
  const a = Buffer.from(hash, "hex");
  return new Promise((resolve) => {
    scryptCb(password, salt, 32, (err, derived) => {
      resolve(!err && a.length === derived.length && timingSafeEqual(a, derived));
    });
  });
}

/** تجزئة وهمية ثابتة: نتحقق منها عند عدم وجود الحساب فيتساوى زمن الاستجابة (لا يُكشف وجود البريد) */
export const DUMMY_HASH = hashPassword(randomBytes(12).toString("hex"));

/** هل يوجد أي مستخدم؟ (false ⇒ المنظومة بانتظار الإعداد الأولي) */
export async function hasAnyUser(): Promise<boolean> {
  const [row] = await db.select({ n: count() }).from(users);
  return Number(row?.n ?? 0) > 0;
}

export async function getCurrentUser(): Promise<User | null> {
  try {
    const jar = await cookies();
    const claims = await readSessionToken(jar.get(SESSION_COOKIE)?.value);
    if (!claims) return null;
    const [user] = await db.select().from(users).where(eq(users.id, claims.userId));
    if (!user || !user.active) return null;
    // جلسات صدرت قبل آخر تغيير كلمة مرور/تعطيل/استعادة لم تعد صالحة
    if (user.sessionsValidAfter && claims.issuedAt < user.sessionsValidAfter.getTime()) return null;
    return user;
  } catch {
    return null;
  }
}

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) return { ok: false as const, error: "انتهت الجلسة — سجّل الدخول مرة أخرى" };
  if (!canEdit(user.role)) return { ok: false as const, error: `صلاحية «${roleOf(user.role).ar}» للاطلاع فقط` };
  return { ok: true as const, user };
}

export function describeRole(user: User | null) {
  if (!user) return { name: "زائر", role: "غير مسجّل" };
  return { name: user.name, role: roleOf(user.role).ar };
}
