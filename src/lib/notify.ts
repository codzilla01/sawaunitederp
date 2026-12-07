import { eq } from "drizzle-orm";
import { db } from "@/db";
import { activityLogs, clients, companySettings, contractPayments, contracts, notifications } from "@/db/schema";
import { n } from "./format";
import { mailtoLink, sendEmail, sendWhatsApp, waLink } from "./mailer";

/**
 * المنطق الأساسي لتوليد إشعارات الاستحقاق والتجديد وإرسالها.
 * بلا حراسة جلسة — يُستدعى من الإجراء (بعد التحقق من الدور) ومن نقاط cron (بالسرّ).
 */

export type NotifyResult = { ok: boolean; queued: number; sent: number; manual: number; skipped: number; message: string };

/**
 * بصمة الرسالة لمنع التكرار: نفس العقد + نفس القناة + نفس المستلم + نفس العنوان
 * ⇒ لا تُنشأ رسالة جديدة ما دامت السابقة لم تفشل.
 */
export function dedupeKey(parts: { entityType: string; entityId: number; channel: string; recipient: string; title: string }) {
  return [parts.entityType, parts.entityId, parts.channel, parts.recipient.replace(/[^\d]/g, ""), parts.title].join("|");
}

export function shouldSkip(existing: Set<string>, key: string) {
  return existing.has(key);
}

/**
 * قوالب الرسائل الرسمية.
 * العنوان يشمل المبلغ/التاريخ حتى تكون لكل دفعة بصمة مستقلة،
 * فلا تبتلع حمايةُ التكرار استحقاقًا ثانيًا على العقد نفسه.
 */
export function templates(kind: string, vars: Record<string, string>, settingsName: string) {
  if (kind === "overdue")
    return {
      title: `متأخرات سداد ${vars.amount} — ${vars.code}`,
      body: `السادة/ ${vars.client} المحترمين،\nتحية طيبة وبعد،\nنودّ التذكير بأن الدفعة المستحقة ${vars.date} بقيمة ${vars.amount} لم تُسدد حتى تاريخه، ونرجو التكرم بالسداد أو موافاتنا بأسباب التأخر.\n${settingsName} — ${vars.phone}`,
    };
  if (kind === "due_soon")
    return {
      title: `دفعة مستحقة ${vars.date} بقيمة ${vars.amount} — ${vars.code}`,
      body: `السادة/ ${vars.client} المحترمين،\nتحية طيبة وبعد،\nنحيط علمكم بأن دفعة بقيمة ${vars.amount} ستستحق في ${vars.date}، ويرجى التكرم باتخاذ اللازم.\n${settingsName} — ${vars.phone}`,
    };
  return {
    title: `تجديد عقد ينتهي ${vars.date} — ${vars.code}`,
    body: `السادة/ ${vars.client} المحترمين،\nتحية طيبة وبعد،\nينتهي العقد ${vars.code} بتاريخ ${vars.date}، ويسعدنا بدء إجراءات التجديد. يرجى موافاتنا بالرد خلال ${vars.days} يومًا.\n${settingsName} — ${vars.phone}`,
  };
}

/**
 * تنظيف الطابور من الرسائل المكررة تاريخيًا (نفس العقد + القناة + المستلم + العنوان)،
 * مع الإبقاء على أقدم رسالة لكل بصمة حفاظًا على تسلسل المتابعة.
 */
export async function dedupeQueue(): Promise<{ removed: number; kept: number }> {
  const rows = await db.select().from(notifications);
  const seen = new Map<string, number>();
  const removeIds: number[] = [];
  for (const r of [...rows].sort((a, b) => a.id - b.id)) {
    const key = dedupeKey({
      entityType: r.entityType ?? "",
      entityId: r.entityId ?? 0,
      channel: r.channel ?? "",
      recipient: r.recipient ?? "",
      title: r.title ?? "",
    });
    if (seen.has(key)) removeIds.push(r.id);
    else seen.set(key, r.id);
  }
  for (const id of removeIds) await db.delete(notifications).where(eq(notifications.id, id));
  return { removed: removeIds.length, kept: rows.length - removeIds.length };
}

export async function generateNotifications(actor = "النظام"): Promise<NotifyResult> {
  const [settings] = await db.select().from(companySettings);
  const today = new Date().toISOString().slice(0, 10);
  const soon = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  const renewWindow = new Date(Date.now() + Number(settings?.renewalAlertDays ?? 45) * 86_400_000).toISOString().slice(0, 10);
  const phone = settings?.phone ?? "";
  const companyName = settings?.companyName ?? "سوا يونايتد";

  const [pays, cts, cls] = await Promise.all([
    db.select().from(contractPayments),
    db.select().from(contracts).where(eq(contracts.status, "active")),
    db.select().from(clients),
  ]);
  const findClient = (id: number | null) => cls.find((c) => c.id === id);
  const clientName = (id: number | null) => findClient(id)?.name ?? "عميلنا الكريم";
  const clientPhone = (id: number | null) => findClient(id)?.whatsapp || findClient(id)?.phone || "";
  const clientEmail = (id: number | null) => findClient(id)?.email || "";

  // بصمات الرسائل القائمة (ما عدا الفاشلة) لمنع إغراق العميل بتكرار عند كل تشغيل
  const existingRows = await db.select().from(notifications).where(eq(notifications.entityType, "contract"));
  const existing = new Set(
    existingRows
      .filter((r) => r.status !== "failed")
      .map((r) =>
        dedupeKey({
          entityType: r.entityType ?? "",
          entityId: r.entityId ?? 0,
          channel: r.channel ?? "",
          recipient: r.recipient ?? "",
          title: r.title ?? "",
        }),
      ),
  );

  const queued: (typeof notifications.$inferSelect)[] = [];
  let skipped = 0;
  const push = async (row: typeof notifications.$inferInsert) => {
    const key = dedupeKey({
      entityType: row.entityType ?? "",
      entityId: row.entityId ?? 0,
      channel: row.channel ?? "whatsapp",
      recipient: row.recipient ?? "",
      title: row.title ?? "",
    });
    if (shouldSkip(existing, key)) {
      skipped++;
      return;
    }
    existing.add(key);
    const [inserted] = await db.insert(notifications).values(row).returning();
    if (inserted) queued.push(inserted);
  };
  const addWa = (recipient: string, t: { title: string; body: string }, entityId: number) =>
    push({ channel: "whatsapp", recipient, title: t.title, body: t.body, entityType: "contract", entityId, status: "queued", deepLink: waLink(recipient, t.body) });

  // ١) الدفعات المتأخرة والمستحقة خلال 3 أيام
  for (const p of pays) {
    const remaining = n(p.amount) - n(p.paidAmount);
    if (p.status === "cancelled" || remaining <= 0) continue;
    const c = cts.find((x) => x.id === p.contractId);
    if (!c) continue;
    const overdue = p.dueDate < today;
    if (!overdue && p.dueDate > soon) continue;
    const t = templates(
      overdue ? "overdue" : "due_soon",
      {
        code: c.code,
        client: clientName(c.clientId),
        amount: `${Math.round(remaining).toLocaleString("en")} ${p.currency}`,
        date: p.dueDate,
        phone,
        days: String(settings?.renewalAlertDays ?? 45),
      },
      companyName,
    );
    const wa = clientPhone(c.clientId);
    if (wa) await addWa(wa, t, c.id);
    const em = clientEmail(c.clientId);
    if (em)
      await push({
        channel: "email",
        recipient: em,
        title: t.title,
        body: t.body,
        entityType: "contract",
        entityId: c.id,
        status: "queued",
        deepLink: mailtoLink(em, t.title, t.body),
      });
  }

  // ٢) العقود داخل نافذة التجديد
  for (const c of cts) {
    if (c.endDate < today || c.endDate > renewWindow) continue;
    const t = templates(
      "renew",
      {
        code: c.code,
        client: clientName(c.clientId),
        amount: `${Math.round(n(c.totalValue)).toLocaleString("en")} ${c.currency}`,
        date: c.endDate,
        phone,
        days: String(settings?.renewalAlertDays ?? 45),
      },
      companyName,
    );
    const wa = clientPhone(c.clientId);
    if (wa) await addWa(wa, t, c.id);
  }

  // ٣) الإرسال الفعلي عبر القنوات المفعّلة
  let sent = 0;
  for (const q of queued) {
    const res = q.channel === "whatsapp" ? await sendWhatsApp(q.recipient, q.body) : await sendEmail(q.recipient, q.title, q.body.replace(/\n/g, "<br/>"));
    if (res.ok) {
      await db.update(notifications).set({ status: "sent", sentAt: new Date(), error: null }).where(eq(notifications.id, q.id));
      sent++;
    } else {
      await db.update(notifications).set({ status: "manual", error: res.error ?? "قناة غير مفعّلة" }).where(eq(notifications.id, q.id));
    }
  }

  await db.insert(activityLogs).values({
    entityType: "settings",
    entityId: 1,
    action: "notifications",
    description: `توليد ${queued.length} إشعارًا جديدًا (${sent} أُرسل آليًا، ${queued.length - sent} للإرسال اليدوي، ${skipped} مكررًا تم تخطيه) بواسطة ${actor}`,
    actor,
  });

  return {
    ok: true,
    queued: queued.length,
    sent,
    manual: queued.length - sent,
    skipped,
    message:
      queued.length === 0
        ? `لا إشعارات جديدة — ${skipped} رسالة قائمة بالفعل (حماية من التكرار)`
        : `تم تجهيز ${queued.length} إشعارًا — أُرسل ${sent} آليًا و${queued.length - sent} للإرسال اليدوي${skipped ? ` (وتخطي ${skipped} مكررًا)` : ""}`,
  };
}
