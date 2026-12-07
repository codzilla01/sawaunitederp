"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { log } from "@/lib/data";
import { getCurrentUser, hashPassword, verifyPasswordAsync } from "@/lib/auth";
import { passwordPolicyIssues, passwordStrength } from "@/lib/ops";
import { clearHits, isBlocked, recordHit, type Limit } from "@/lib/rate-limit";
import { isSecureRequestFromEnv } from "@/lib/server-security";
import { SESSION_COOKIE, SESSION_TTL_MS, createSessionToken } from "@/lib/session";
import type { ActionResult } from "./actions";

export type { ActionResult };

const s = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v.trim() : "";
};

// تخمين كلمة المرور الحالية عبر هذا النموذج يخضع لحدّ المحاولات نفسه
const PW_CHANGE_LIMIT: Limit = { max: 5, windowMinutes: 15, blockMinutes: 15 };

/** تغيير ذاتي لكلمة مرور الحساب الحالي — يتطلب الكلمة الحالية ويستوفي السياسة، ويُنهي بقية الجلسات */
export async function changeMyPassword(fd: FormData): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "انتهت الجلسة — سجّل الدخول مرة أخرى" };

  const current = s(fd, "current");
  const next = s(fd, "next");
  const confirm = s(fd, "confirm");

  if (!current) return { ok: false, error: "أدخل كلمة المرور الحالية" };
  const key = [`pwchange:${user.id}`];
  if ((await isBlocked(key)).blocked) return { ok: false, error: "محاولات كثيرة — أعد المحاولة بعد بضع دقائق" };
  if (!(await verifyPasswordAsync(current, user.passwordHash))) {
    await recordHit(key, PW_CHANGE_LIMIT);
    return { ok: false, error: "كلمة المرور الحالية غير صحيحة" };
  }
  if (next !== confirm) return { ok: false, error: "كلمة المرور الجديدة وتأكيدها غير متطابقين" };

  const issues = passwordPolicyIssues(next);
  if (issues.length) return { ok: false, error: `كلمة المرور الجديدة غير مقبولة: ${issues.join(" · ")}` };
  if (await verifyPasswordAsync(next, user.passwordHash)) return { ok: false, error: "اختر كلمة مرور مختلفة عن الحالية" };

  const now = new Date();
  await db.update(users).set({ passwordHash: hashPassword(next), sessionsValidAfter: now }).where(eq(users.id, user.id));
  await clearHits(key);

  // نُصدر جلسة جديدة لهذا الجهاز (الجلسات الأخرى سقطت بسبب sessionsValidAfter)
  const jar = await cookies();
  jar.set(SESSION_COOKIE, await createSessionToken(user.id, now.getTime() + 1), {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureRequestFromEnv(),
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });

  await log("user", user.id, "password", `غيّر ${user.name} كلمة مروره ذاتيًا (قوة ${passwordStrength(next).score}/100)`, user.name);
  revalidatePath("/system");
  revalidatePath("/settings");
  return { ok: true, message: "تم تغيير كلمة المرور وإنهاء بقية الجلسات على الأجهزة الأخرى" };
}
