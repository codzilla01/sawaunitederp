/**
 * قنوات الإرسال الخارجية:
 *  بريد   : RESEND_API_KEY (+ MAIL_FROM اختياري)
 *  واتساب : WHATSAPP_TOKEN + WHATSAPP_PHONE_ID (Cloud API)
 * بدون هذه المفاتيح تُحفظ الرسائل في طابور الإشعارات مع رابط wa.me للإرسال اليدوي.
 */

export function emailConfigured() {
  return Boolean(process.env.RESEND_API_KEY);
}
export function whatsappConfigured() {
  return Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID);
}
export function channelsLabel() {
  return [
    emailConfigured() ? "البريد مفعّل (Resend)" : "البريد غير مفعّل (RESEND_API_KEY)",
    whatsappConfigured() ? "واتساب مفعّل (Cloud API)" : "واتساب غير مفعّل (WHATSAPP_TOKEN/PHONE_ID)",
  ].join(" · ");
}

export async function sendEmail(to: string, subject: string, html: string): Promise<{ ok: boolean; error?: string }> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, error: "RESEND_API_KEY غير مضبوط" };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.MAIL_FROM || "Sawa United <noreply@sawaunited.net>", to: [to], subject, html }),
    });
    if (!res.ok) return { ok: false, error: `Resend ${res.status}` };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "فشل الإرسال" };
  }
}

export async function sendWhatsApp(to: string, text: string): Promise<{ ok: boolean; error?: string }> {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_ID;
  if (!token || !phoneId) return { ok: false, error: "WHATSAPP_TOKEN/PHONE_ID غير مضبوطة" };
  const digits = to.replace(/[^\d]/g, "");
  try {
    const res = await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: digits, type: "text", text: { preview_url: false, body: text } }),
    });
    if (!res.ok) return { ok: false, error: `WhatsApp ${res.status}` };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "فشل الإرسال" };
  }
}

export function waLink(phone: string, text: string) {
  const digits = phone.replace(/[^\d]/g, "");
  const prefix = digits.startsWith("20") ? digits : `2${digits}`;
  return `https://wa.me/${prefix}?text=${encodeURIComponent(text)}`;
}

export function mailtoLink(to: string, subject: string, body: string) {
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
