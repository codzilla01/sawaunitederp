import { NextResponse } from "next/server";
import { count, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { companySettings, users } from "@/db/schema";
import { hashPassword } from "@/lib/auth";
import { ensureSettings, log } from "@/lib/data";
import { passwordPolicyIssues } from "@/lib/ops";
import { emailKey, ipKey, isBlocked, recordHit, SETUP_LIMIT } from "@/lib/rate-limit";
import { isValidEmail } from "@/lib/security";
import { clientIp, isSecureRequest, safeEqual } from "@/lib/server-security";
import { SESSION_COOKIE, SESSION_TTL_MS, createSessionToken } from "@/lib/session";

export const dynamic = "force-dynamic";

function seeOther(location: string) {
  return new NextResponse(null, { status: 303, headers: { Location: location } });
}

class AlreadySetUp extends Error {}

/**
 * الإعداد الأولي: ينشئ مدير المنظومة الأول ويضبط اسم الشركة، ثم يُدخله مباشرة.
 * يعمل مرة واحدة فقط (حين لا يوجد أي مستخدم). إن ضُبط SETUP_TOKEN فهو مطلوب،
 * حمايةً من أن يسبقك غريب إلى صفحة الإعداد على خادم منشور على الإنترنت.
 */
export async function POST(req: Request) {
  const fd = await req.formData().catch(() => null);
  if (!fd) return new Response("طلب غير صالح", { status: 400 });
  const ip = clientIp(req);
  const keys = [emailKey("setup"), ...(ip === "direct" ? [] : [ipKey(ip)])];
  if ((await isBlocked(keys)).blocked) return seeOther("/setup?error=locked");
  await recordHit(keys, SETUP_LIMIT);

  const company = String(fd.get("company") ?? "").trim().slice(0, 120);
  const name = String(fd.get("name") ?? "").trim().slice(0, 120);
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  const confirm = String(fd.get("confirm") ?? "");
  const token = String(fd.get("token") ?? "");
  const demo = fd.get("demo") === "on";

  const required = process.env.SETUP_TOKEN?.trim();
  if (required && !safeEqual(token.trim(), required)) return seeOther("/setup?error=token");
  if (!company || !name) return seeOther("/setup?error=missing");
  if (!isValidEmail(email)) return seeOther("/setup?error=email");
  if (password !== confirm) return seeOther("/setup?error=mismatch");
  if (passwordPolicyIssues(password).length) return seeOther("/setup?error=weak");

  let adminId: number;
  try {
    adminId = await db.transaction(async (tx) => {
      // قفل يمنع إنشاء مديرَين بالتوازي من طلبَي إعداد متزامنين
      await tx.execute(sql`SELECT pg_advisory_xact_lock(727274002)`);
      const [{ n }] = await tx.select({ n: count() }).from(users);
      if (Number(n) > 0) throw new AlreadySetUp();
      const [admin] = await tx
        .insert(users)
        .values({ name, email, passwordHash: hashPassword(password), role: "admin", active: true, lastLoginAt: new Date() })
        .returning({ id: users.id });
      return admin!.id;
    });
  } catch (e) {
    if (e instanceof AlreadySetUp) return seeOther("/login");
    throw e;
  }

  const settings = await ensureSettings();
  await db.update(companySettings).set({ companyName: company }).where(eq(companySettings.id, settings.id));
  await log("user", adminId, "setup", `الإعداد الأولي: تم إنشاء مدير المنظومة ${name} وتسمية المنشأة «${company}»`, name);

  if (demo) {
    try {
      const { seedDatabase } = await import("@/db/seed");
      await seedDatabase();
    } catch (e) {
      console.error("[setup] demo seed skipped:", e instanceof Error ? e.message : e);
    }
  }

  const res = seeOther("/dashboard");
  res.cookies.set(SESSION_COOKIE, await createSessionToken(adminId), {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureRequest(req),
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
  return res;
}
