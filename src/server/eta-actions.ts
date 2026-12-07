"use server";

import { revalidatePath } from "next/cache";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { activityLogs, clients, companySettings, contracts, etaSubmissions, invoices } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { hasLevel, roleOf, type RoleId } from "@/lib/domain";
import { n } from "@/lib/format";
import { getRates } from "@/lib/rates";
import { buildEtaDocument, buildSubmissionPayload, etaConfig, signPayload, submitDocuments, validateEtaDocument, documentStatus, type EtaDocumentInput } from "@/lib/eta";
import type { ActionResult } from "./actions";

export type { ActionResult };

async function gate(min: RoleId) {
  const user = await getCurrentUser();
  if (!user) return { ok: false as const, error: "انتهت الجلسة — سجّل الدخول مرة أخرى" };
  if (!hasLevel(user.role, min)) return { ok: false as const, error: `دور «${roleOf(user.role).ar}» غير مخوّل لهذا الإجراء` };
  return { ok: true as const, user };
}

/** يبني مستند ETA من فاتورة المنظومة (يُستخدم للإرسال وللمعاينة) */
export async function buildInvoiceEtaInput(invoiceId: number): Promise<EtaDocumentInput | null> {
  const [inv] = await db.select().from(invoices).where(eq(invoices.id, invoiceId));
  if (!inv) return null;
  const [contract] = inv.contractId ? await db.select().from(contracts).where(eq(contracts.id, inv.contractId)) : [];
  const [client] = inv.clientId ? await db.select().from(clients).where(eq(clients.id, inv.clientId)) : [];
  const [settings] = await db.select().from(companySettings);
  const cfg = etaConfig();
  const rates = await getRates();
  const exchangeRate = rates[inv.currency] ?? 1;
  const [city, country] = (client?.address ?? `${client?.city ?? "القاهرة"}، مصر`).split("،").map((x) => x.trim());

  return {
    internalId: inv.number,
    issueDate: inv.issueDate,
    invoiceActivityType: cfg.activityCode || "1060101",
    invoiceType: "E",
    issuer: {
      name: settings?.companyNameEn ?? "SAWA UNITED GROUP",
      tin: cfg.tin || undefined,
      country: "EG",
      governor: "Cairo",
      city: "Cairo",
      street: settings?.address ?? "Cairo",
    },
    receiver: {
      name: client?.legalName || client?.name || "عميل",
      tin: client?.taxNumber || undefined,
      type: client?.taxNumber ? "B" : "P",
      country: (client?.country === "مصر" ? "EG" : (client?.country ?? "EG")).slice(0, 2).toUpperCase(),
      governor: city ?? "Cairo",
      street: country ?? "",
    },
    currency: inv.currency,
    exchangeRate,
    paymentTermsDays: inv.dueDate > inv.issueDate ? Math.max(1, Math.round((new Date(inv.dueDate).getTime() - new Date(inv.issueDate).getTime()) / 86_400_000)) : undefined,
    references: contract ? [contract.code] : undefined,
    lines: [
      {
        internalCode: contract?.code ?? inv.number,
        codeType: "EGS",
        description: (inv.notes || contract?.title || "خدمات/توريدات وفق العقد").slice(0, 200),
        unitType: "EA",
        quantity: 1,
        unitValue: n(inv.subtotal),
        taxRate: n(inv.vatRate),
        taxType: "VAT",
      },
    ],
  };
}

/** معاينة ملف الفاتورة بصيغة ETA قبل الإرسال */
export async function previewEtaDocument(invoiceId: number): Promise<{ ok: boolean; payload?: string; errors?: string[]; error?: string }> {
  const g = await gate("accountant");
  if (!g.ok) return { ok: false, error: g.error };
  const input = await buildInvoiceEtaInput(invoiceId);
  if (!input) return { ok: false, error: "الفاتورة غير موجودة" };
  const errors = validateEtaDocument(input);
  const doc = buildEtaDocument(input);
  return { ok: true, errors, payload: JSON.stringify(buildSubmissionPayload([doc]), null, 2) };
}

/** إرسال الفاتورة إلى منظومة الفاتورة الإلكترونية */
export async function submitInvoiceToEta(invoiceId: number): Promise<ActionResult> {
  const g = await gate("accountant");
  if (!g.ok) return g;
  const cfg = etaConfig();
  const input = await buildInvoiceEtaInput(invoiceId);
  if (!input) return { ok: false, error: "الفاتورة غير موجودة" };

  const errors = validateEtaDocument(input);
  const doc = buildEtaDocument(input);
  const payload = JSON.stringify(buildSubmissionPayload([doc]));

  if (errors.length) {
    await db.insert(etaSubmissions).values({
      invoiceId,
      internalId: input.internalId,
      environment: cfg.environment,
      status: "invalid",
      signed: false,
      payload,
      error: errors.join(" · "),
      submittedBy: g.user.name,
    });
    revalidatePath("/invoices");
    return { ok: false, error: `بيانات غير صالحة: ${errors.join(" · ")}` };
  }

  const signing = cfg.signerUrl ? await signPayload(payload) : { signed: false, error: "خدمة التوقيع غير مضبوطة" };

  if (!cfg.configured) {
    const [row] = await db
      .insert(etaSubmissions)
      .values({
        invoiceId,
        internalId: input.internalId,
        documentUuid: crypto.randomUUID(),
        environment: cfg.environment,
        status: "queued",
        signed: false,
        payload,
        error: `مفاتيح ETA غير مكتملة: ${cfg.missing.join(", ") || "—"} · ${signing.error ?? ""}`,
        submittedBy: g.user.name,
      })
      .returning();
    await db.insert(activityLogs).values({
      entityType: "invoice",
      entityId: invoiceId,
      action: "eta_queue",
      description: `تجهيز الفاتورة ${input.internalId} للإرسال إلى ETA (بانتظار المفاتيح)`,
      actor: g.user.name,
    });
    revalidatePath("/invoices");
    return {
      ok: true,
      id: row?.id,
      message: `تم تجهيز الفاتورة ${input.internalId} وحفظ ملفها بصيغة ETA — أضف مفاتيح ETA_CLIENT_ID/SECRET/TIN للإرسال الفعلي`,
    };
  }

  const res = await submitDocuments(buildSubmissionPayload([doc]), signing.signature);
  const accepted = res.ok;
  const [row] = await db
    .insert(etaSubmissions)
    .values({
      invoiceId,
      internalId: input.internalId,
      documentUuid: crypto.randomUUID(),
      environment: cfg.environment,
      status: accepted ? "submitted" : "failed",
      signed: signing.signed,
      payload,
      responseSummary: ("body" in res ? String(res.body) : "").slice(0, 1800) || undefined,
      error: accepted ? undefined : String(res.error ?? `HTTP ${res.status ?? ""}`),
      submittedBy: g.user.name,
      submittedAt: new Date(),
    })
    .returning();

  await db.insert(activityLogs).values({
    entityType: "invoice",
    entityId: invoiceId,
    action: "eta_submit",
    description: `${accepted ? "إرسال" : "محاولة إرسال فاشلة"} الفاتورة ${input.internalId} إلى ETA (${cfg.environment})${signing.signed ? " — موقّعة" : " — بدون توقيع"}`,
    actor: g.user.name,
  });
  revalidatePath("/invoices");
  return {
    ok: accepted,
    id: row?.id,
    message: accepted ? `أُرسلت الفاتورة ${input.internalId} إلى منظومة ETA` : `فشل الإرسال: ${res.error ?? res.status ?? ""}`,
    error: accepted ? undefined : String(res.error ?? "فشل الإرسال"),
  };
}

/** تحديث حالة مستند من منظومة ETA */
export async function refreshEtaSubmission(id: number): Promise<ActionResult> {
  const g = await gate("accountant");
  if (!g.ok) return g;
  const [sub] = await db.select().from(etaSubmissions).where(eq(etaSubmissions.id, id));
  if (!sub?.etaUuid) return { ok: false, error: "لا يوجد معرّف مستند لدى ETA للتحديث" };
  const res = await documentStatus(sub.etaUuid);
  if (!res.ok) return { ok: false, error: res.error ?? `HTTP ${res.status ?? ""}` };
  let status = sub.status;
  let number = sub.etaNumber;
  try {
    const parsed = JSON.parse(res.body ?? "{}") as { status?: string; number?: number; uuid?: string };
    if (parsed.status === "Valid") status = "accepted";
    else if (parsed.status === "Invalid") status = "rejected";
    else if (parsed.status === "Submitted") status = "submitted";
    if (parsed.number) number = String(parsed.number);
  } catch {
    /* تُترك الحالة كما هي */
  }
  await db.update(etaSubmissions).set({ status, etaNumber: number, responseSummary: (res.body ?? "").slice(0, 1800) }).where(eq(etaSubmissions.id, id));
  revalidatePath("/invoices");
  return { ok: true, message: `تم تحديث الحالة إلى «${status}»` };
}

export async function deleteEtaSubmission(id: number): Promise<ActionResult> {
  const g = await gate("manager");
  if (!g.ok) return g;
  await db.delete(etaSubmissions).where(eq(etaSubmissions.id, id));
  revalidatePath("/invoices");
  return { ok: true, message: "تم حذف سجل الإرسال" };
}
