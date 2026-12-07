/**
 * أدوات أمنية نقية — لا تعتمد على Node ولا على قاعدة البيانات،
 * فتصلح في الخادم والـ middleware والعميل وتُختبر آليًا بسهولة.
 */

/** صفحات المنظومة التي لا يجوز التوجيه إليها بعد الدخول (تفاديًا للحلقات) */
const NO_REDIRECT = /^\/(login|setup|reset|api\/(login|logout|setup|password-reset))(\/|\?|#|$)/;

/**
 * يقبل مسارًا داخليًا واحدًا فقط كوجهة بعد الدخول.
 * يرفض: الروابط المطلقة، "//host"، "/\host" (تُفسَّر كـ //host في المتصفحات)،
 * أي شرطة مائلة عكسية، ومحارف التحكم (حقن ترويسات).
 */
export function safeNext(raw: unknown, fallback = "/dashboard"): string {
  if (typeof raw !== "string") return fallback;
  const value = raw.trim();
  if (!value.startsWith("/")) return fallback;
  if (value.startsWith("//") || value.startsWith("/\\")) return fallback;
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return fallback;
  if (value.length > 2000) return fallback;
  if (NO_REDIRECT.test(value)) return fallback;
  return value;
}

/** ترميز آمن للنصوص المُدرجة داخل HTML (رسائل البريد) */
export function escapeHtml(input: unknown): string {
  return String(input ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** بريد إلكتروني بصيغة معقولة (ليس تحققًا كاملًا من RFC) */
export function isValidEmail(value: string): boolean {
  return value.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);
}

/** يعيد قاعدة عنوان التطبيق (APP_URL) بلا شرطة مائلة أخيرة، أو null إن لم تُضبط/لم تصح */
export function appBaseUrl(env: Record<string, string | undefined> = process.env): string | null {
  const raw = env.APP_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}

/** هل يعمل التطبيق خلف وكيل عكسي موثوق (Caddy/Nginx)؟ عندها فقط نثق بترويسات X-Forwarded-* */
export function trustProxy(env: Record<string, string | undefined> = process.env): boolean {
  return ["1", "true", "yes", "on"].includes((env.TRUST_PROXY ?? "").trim().toLowerCase());
}
