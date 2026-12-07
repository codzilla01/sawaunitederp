import { createHash, timingSafeEqual } from "node:crypto";
import { trustProxy } from "./security";

/** مقارنة نصوص بزمن ثابت (لا تكشف طول السر ولا مكان أول اختلاف) */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** رمز الاستعادة يُخزَّن مجزّأً (SHA-256) فلا يكشف تسرّب القاعدة روابط صالحة */
export function hashResetToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

/** هل الطلب قادم من مُجدوِل خارجي يحمل CRON_SECRET الصحيح؟ */
export function isCronRequest(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const provided = req.headers.get("x-cron-secret");
  return Boolean(provided) && safeEqual(provided!, secret);
}

/**
 * عنوان العميل لأغراض تحديد المعدّل.
 * بلا وكيل موثوق (TRUST_PROXY) لا نقرأ X-Forwarded-For لأن أي عميل يستطيع تزويرها
 * للتهرّب من حدّ المحاولات — فنُرجع "direct" ويبقى الحدّ مبنيًّا على الحساب.
 */
export function clientIp(req: Request): string {
  if (!trustProxy()) return "direct";
  const forwarded = req.headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  if (first) return first.slice(0, 64);
  const real = req.headers.get("x-real-ip")?.trim();
  return real ? real.slice(0, 64) : "direct";
}

/**
 * هل نضع علامة Secure على كوكي الجلسة؟
 * الاعتماد على NODE_ENV وحده يكسر الدخول على الشبكة الداخلية عبر HTTP،
 * لذا نقرّر من بروتوكول الطلب الفعلي، مع إمكانية الفرض بـ COOKIE_SECURE=true|false.
 */
/** نسخة لا ترى كائن الطلب (إجراءات الخادم): تعتمد COOKIE_SECURE أو APP_URL */
export function isSecureRequestFromEnv(): boolean {
  const override = (process.env.COOKIE_SECURE ?? "").trim().toLowerCase();
  if (override === "true" || override === "1") return true;
  if (override === "false" || override === "0") return false;
  return (process.env.APP_URL ?? "").trim().toLowerCase().startsWith("https://");
}

export function isSecureRequest(req: Request): boolean {
  const override = (process.env.COOKIE_SECURE ?? "").trim().toLowerCase();
  if (override === "true" || override === "1") return true;
  if (override === "false" || override === "0") return false;
  if (trustProxy()) {
    const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
    if (proto) return proto === "https";
  }
  try {
    return new URL(req.url).protocol === "https:";
  } catch {
    return false;
  }
}
