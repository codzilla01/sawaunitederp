/**
 * جلسة دخول موقّعة (HMAC-SHA256) — Web Crypto فقط فتعمل في Node وEdge.
 * الصيغة: <انتهاء>.<معرّف المستخدم>.<وقت الإصدار>.<توقيع>
 *
 * SESSION_SECRET إلزامي (16 حرفًا فأكثر). لا يوجد سرّ افتراضي ولا اشتقاق من أي قيمة معروفة؛
 * يتولى startup.ts توليده وحفظه في مجلد البيانات عند أول تشغيل إن لم يُضبط صراحةً.
 */

export const SESSION_COOKIE = "sawa_session";
export const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 ساعة

export type SessionClaims = { userId: number; issuedAt: number; expiresAt: number };

export function hasExplicitSecret() {
  return Boolean(process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16);
}

function secretKey(): string {
  if (!hasExplicitSecret()) {
    throw new Error("SESSION_SECRET غير مضبوط (16 حرفًا على الأقل) — شغّل التطبيق عبر startup أو اضبطه في البيئة");
  }
  return process.env.SESSION_SECRET!.trim();
}

const enc = new TextEncoder();

function toB64url(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sign(payload: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secretKey()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toB64url(await crypto.subtle.sign("HMAC", key, enc.encode(payload)));
}

export async function createSessionToken(userId: number | string, now = Date.now()) {
  const payload = `${now + SESSION_TTL_MS}.${userId}.${now}`;
  return `${payload}.${await sign(payload)}`;
}

/** يتحقق من التوقيع والانتهاء ويعيد بيانات الجلسة، أو null */
export async function readSessionToken(token?: string | null, now = Date.now()): Promise<SessionClaims | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 4) return null;
  const [exp, user, iat, sig] = parts;
  if (!exp || !user || !iat || !sig) return null;
  let expected: string;
  try {
    expected = await sign(`${exp}.${user}.${iat}`);
  } catch {
    return null;
  }
  if (expected.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  if (diff !== 0) return null;
  const expiresAt = Number(exp);
  const userId = Number(user);
  const issuedAt = Number(iat);
  if (!Number.isFinite(expiresAt) || !Number.isInteger(userId) || userId <= 0 || !Number.isFinite(issuedAt)) return null;
  if (expiresAt <= now) return null;
  return { userId, issuedAt, expiresAt };
}

export async function verifySessionToken(token?: string | null): Promise<boolean> {
  return (await readSessionToken(token)) !== null;
}
