import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { activityLogs, resetTokens, users } from "@/db/schema";
import { hashPassword } from "@/lib/auth";
import { emailConfigured, sendEmail } from "@/lib/mailer";
import { passwordPolicyIssues } from "@/lib/ops";
import { emailKey, ipKey, isBlocked, recordHit, RESET_REQUEST_LIMIT } from "@/lib/rate-limit";
import { appBaseUrl, escapeHtml } from "@/lib/security";
import { clientIp, hashResetToken } from "@/lib/server-security";

export const dynamic = "force-dynamic";

const TTL_MINUTES = 20;

function seeOther(location: string) {
  return new NextResponse(null, { status: 303, headers: { Location: location } });
}

export async function POST(req: Request) {
  const fd = await req.formData().catch(() => null);
  if (!fd) return new Response("طلب غير صالح", { status: 400 });
  const mode = String(fd.get("mode") ?? "request");
  const ip = clientIp(req);

  /* ------------------------------ طلب الاستعادة ------------------------------ */
  if (mode === "request") {
    const email = String(fd.get("email") ?? "").trim().toLowerCase().slice(0, 254);
    const done = `/login?reset=requested&email=${encodeURIComponent(email)}`;
    // استجابة موحّدة في كل الحالات حتى لا يُكشف وجود الحساب أو حالة الحدّ
    const keys = [`reset:${emailKey(email || "unknown")}`, ...(ip === "direct" ? [] : [`reset:${ipKey(ip)}`])];
    if ((await isBlocked(keys)).blocked) return seeOther(done);
    await recordHit(keys, RESET_REQUEST_LIMIT);

    const [user] = email ? await db.select().from(users).where(eq(users.email, email)) : [];
    if (user && user.active) {
      const token = randomBytes(32).toString("hex");
      // طلب جديد يُبطل ما قبله
      await db.update(resetTokens).set({ usedAt: new Date() }).where(and(eq(resetTokens.userId, user.id), isNull(resetTokens.usedAt)));
      await db.insert(resetTokens).values({
        userId: user.id,
        token: hashResetToken(token),
        expiresAt: new Date(Date.now() + TTL_MINUTES * 60000),
        requestedIp: ip,
      });

      // الرابط مطلق ومبني على APP_URL (لا على ترويسة Host القابلة للتزوير)
      const base = appBaseUrl();
      let sent = false;
      if (emailConfigured() && base) {
        const link = `${base}/reset?token=${token}`;
        const res = await sendEmail(
          user.email,
          "استعادة الدخول",
          `<p>مرحبًا ${escapeHtml(user.name)}،</p><p>اضغط الرابط التالي لتعيين كلمة مرور جديدة (صالح ${TTL_MINUTES} دقيقة):</p><p><a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p><p>إن لم تطلب ذلك، تجاهل هذه الرسالة.</p>`,
        );
        sent = res.ok;
      }
      await db.insert(activityLogs).values({
        entityType: "user",
        entityId: user.id,
        action: "reset_request",
        description: `طلب استعادة كلمة مرور لـ ${user.email} ${sent ? "(أُرسل الرابط بالبريد)" : "(لم يُرسل بريد — البريد أو APP_URL غير مضبوط: يعيّن مدير المنظومة كلمة المرور يدويًا)"}`,
        actor: user.name,
      });
    }
    return seeOther(done);
  }

  /* ------------------------------ تأكيد الاستعادة ------------------------------ */
  const token = String(fd.get("token") ?? "").trim().slice(0, 200);
  const password = String(fd.get("password") ?? "");
  const confirm = String(fd.get("confirm") ?? "");
  const back = (error: string) => `/reset?token=${encodeURIComponent(token)}&error=${error}`;

  const guardKeys = ip === "direct" ? [] : [`reset-confirm:${ipKey(ip)}`];
  if (guardKeys.length && (await isBlocked(guardKeys)).blocked) return seeOther(back("1"));

  if (password !== confirm) return seeOther(back("mismatch"));
  if (passwordPolicyIssues(password).length) return seeOther(back("short"));

  const [record] = await db.select().from(resetTokens).where(eq(resetTokens.token, hashResetToken(token)));
  if (!record || record.usedAt || record.expiresAt.getTime() < Date.now()) {
    if (guardKeys.length) await recordHit(guardKeys, RESET_REQUEST_LIMIT);
    return seeOther(back("1"));
  }

  // نستهلك الرمز ذريًا (UPDATE … WHERE used_at IS NULL) فلا يُستعمل مرتين بالتوازي
  const claimed = await db
    .update(resetTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(resetTokens.id, record.id), isNull(resetTokens.usedAt)))
    .returning({ id: resetTokens.id });
  if (!claimed.length) return seeOther(back("1"));

  // تغيير كلمة المرور يُنهي كل الجلسات القائمة لهذا المستخدم
  await db.update(users).set({ passwordHash: hashPassword(password), sessionsValidAfter: new Date() }).where(eq(users.id, record.userId));
  await db.insert(activityLogs).values({
    entityType: "user",
    entityId: record.userId,
    action: "reset_done",
    description: "تم تعيين كلمة مرور جديدة عبر رابط الاستعادة",
    actor: "استعادة ذاتية",
  });
  return seeOther("/login?reset=done");
}
