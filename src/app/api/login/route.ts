import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { DUMMY_HASH, hasAnyUser, verifyPasswordAsync } from "@/lib/auth";
import { roleOf } from "@/lib/domain";
import { log } from "@/lib/data";
import { clearHits, emailKey, ipKey, isBlocked, LOGIN_EMAIL_LIMIT, LOGIN_IP_LIMIT, recordHit } from "@/lib/rate-limit";
import { safeNext } from "@/lib/security";
import { clientIp, isSecureRequest } from "@/lib/server-security";
import { SESSION_COOKIE, SESSION_TTL_MS, createSessionToken } from "@/lib/session";

export const dynamic = "force-dynamic";

function seeOther(location: string) {
  return new NextResponse(null, { status: 303, headers: { Location: location } });
}

export async function POST(req: Request) {
  const fd = await req.formData().catch(() => null);
  if (!fd) return new Response("طلب غير صالح", { status: 400 });
  const email = String(fd.get("email") ?? "").trim().toLowerCase().slice(0, 254);
  const password = String(fd.get("password") ?? "").slice(0, 1024);
  const next = safeNext(fd.get("next"));
  const failTo = (code: string, extra = "") => `/login?error=${code}${extra}&next=${encodeURIComponent(next)}`;

  // لا توجد حسابات بعد ⇒ المنظومة بانتظار الإعداد الأولي
  if (!(await hasAnyUser())) return seeOther("/setup");

  const ip = clientIp(req);
  const emailK = emailKey(email || "unknown");
  // الحدّ على الحساب يعمل دائمًا؛ الحدّ على العنوان فقط حين يكون موثوقًا (خلف وكيل عكسي)
  const keys = ip === "direct" ? [emailK] : [emailK, ipKey(ip)];

  const state = await isBlocked(keys);
  if (state.blocked) return seeOther(failTo("locked", `&minutes=${state.retryAfterMinutes}`));

  const [user] = email ? await db.select().from(users).where(eq(users.email, email)) : [];
  // نتحقق دائمًا من تجزئة (حقيقية أو وهمية) ليتساوى الزمن سواء وُجد الحساب أم لا
  const passwordOk = await verifyPasswordAsync(password, user?.passwordHash ?? DUMMY_HASH);

  if (!email || !password || !user || !user.active || !passwordOk) {
    const blocked =
      (await recordHit([emailK], LOGIN_EMAIL_LIMIT)) || (ip !== "direct" && (await recordHit([ipKey(ip)], LOGIN_IP_LIMIT)));
    if (blocked) {
      const s = await isBlocked(keys);
      return seeOther(failTo("locked", `&minutes=${s.retryAfterMinutes || LOGIN_EMAIL_LIMIT.blockMinutes}`));
    }
    return seeOther(failTo("1"));
  }

  await clearHits([emailK]);
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
  await log("user", user.id, "login", `تسجيل دخول: ${user.name} (${roleOf(user.role).ar})`, user.name);

  const res = seeOther(next);
  res.cookies.set(SESSION_COOKIE, await createSessionToken(user.id), {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureRequest(req),
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
  return res;
}
