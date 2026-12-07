// وحدة تنفيذ داخلية — لا تُصدَّر كإجراءات مباشرة.
// كل الاستدعاءات من الواجهة تمرّ عبر "@/server/guarded-actions" التي تفرض الأدوار.
import { revalidatePath } from "next/cache";
import { and, count, eq, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import {
  activityLogs,
  catalogItems,
  clients,
  companySettings,
  contractApprovals,
  contractPayments,
  contracts,
  documents,
  invoices,
  leads,
  tasks,
  teamMembers,
} from "@/db/schema";
import { APPROVAL_STEPS, chainStatus } from "@/lib/approvals";
import { log, nextContractCode } from "@/lib/data";
import { isoDate, n } from "@/lib/format";
import { buildSchedule } from "@/lib/schedule";
import { CLIENT_KINDS, CLIENT_STATUSES, CONTRACT_STATUSES, PAYMENT_TERMS, SECTORS, sectorOf } from "@/lib/domain";
import { isUniqueViolation } from "@/lib/db-errors";
import { removeObject } from "@/lib/storage";

export type ActionResult = { ok: boolean; message?: string; error?: string; id?: number };

const PATHS = ["/", "/clients", "/contracts", "/payments", "/leads", "/catalog", "/tasks", "/reports"];

function refresh(extra: string[] = []) {
  for (const p of [...PATHS, ...extra]) revalidatePath(p);
}

const s = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v.trim() : "";
};
const num = (fd: FormData, key: string, fallback = 0) => {
  const v = s(fd, key).replace(/,/g, "");
  const parsed = Number(v);
  return v === "" || !Number.isFinite(parsed) ? fallback : parsed;
};
const intOrNull = (fd: FormData, key: string) => {
  const v = s(fd, key);
  const parsed = Number(v);
  return v !== "" && Number.isFinite(parsed) ? Math.round(parsed) : null;
};
const bool = (fd: FormData, key: string) => s(fd, key) === "on" || s(fd, key) === "true";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_MONEY = 1e13;
const isDate = (v: string) => ISO_DATE.test(v) && !Number.isNaN(Date.parse(v));
const isCurrency = (v: string) => /^[A-Z]{3}$/.test(v);
const isSector = (v: string) => SECTORS.some((x) => x.id === v);
const inList = (list: readonly { id: string }[], v: string) => list.some((x) => x.id === v);
const CONTRACT_STATUS_IDS: string[] = CONTRACT_STATUSES.map((x) => x.id);
const dateOr = (fd: FormData, key: string, fallback: Date = new Date()) => s(fd, key) || isoDate(fallback);

/* ================================ العملاء ================================ */

export async function createClient(fd: FormData): Promise<ActionResult> {
  try {
    const name = s(fd, "name").slice(0, 200);
    if (!name) return { ok: false, error: "اسم العميل مطلوب" };
    const sector = s(fd, "sector") || "food";
    if (!isSector(sector)) return { ok: false, error: "القطاع غير صالح" };
    const kind = s(fd, "kind") || "company";
    if (!inList(CLIENT_KINDS, kind)) return { ok: false, error: "نوع العميل غير صالح" };
    const status = s(fd, "status") || "active";
    if (!inList(CLIENT_STATUSES, status)) return { ok: false, error: "حالة العميل غير صالحة" };
    const [row] = await db
      .insert(clients)
      .values({
        name,
        legalName: s(fd, "legalName") || null,
        kind,
        sector,
        country: s(fd, "country") || "مصر",
        city: s(fd, "city") || null,
        address: s(fd, "address") || null,
        phone: s(fd, "phone") || null,
        whatsapp: s(fd, "whatsapp") || null,
        email: s(fd, "email") || null,
        website: s(fd, "website") || null,
        taxNumber: s(fd, "taxNumber") || null,
        commercialRegister: s(fd, "commercialRegister") || null,
        status,
        grade: s(fd, "grade") || "B",
        source: s(fd, "source") || "direct",
        ownerId: intOrNull(fd, "ownerId"),
        notes: s(fd, "notes") || null,
      })
      .returning();
    await log("client", row.id, "create", `تم إضافة عميل جديد: ${name} — قطاع ${sectorOf(row.sector).ar}`);
    refresh([`/clients/${row.id}`]);
    return { ok: true, id: row.id, message: `تم إضافة العميل «${name}»` };
  } catch (e) {
    // drizzle يغلّف خطأ pg فتكون رسالته «Failed query» — الرمز الحقيقي 23505 في cause
    return { ok: false, error: isUniqueViolation(e) ? "يوجد عميل بنفس الاسم في نفس القطاع" : "تعذّر حفظ العميل" };
  }
}

export async function updateClient(id: number, fd: FormData): Promise<ActionResult> {
  try {
    const name = s(fd, "name").slice(0, 200);
    if (!name) return { ok: false, error: "اسم العميل مطلوب" };
    if (!isSector(s(fd, "sector"))) return { ok: false, error: "القطاع غير صالح" };
    if (!inList(CLIENT_KINDS, s(fd, "kind"))) return { ok: false, error: "نوع العميل غير صالح" };
    if (!inList(CLIENT_STATUSES, s(fd, "status"))) return { ok: false, error: "حالة العميل غير صالحة" };
    const updated = await db
      .update(clients)
      .set({
        name,
        legalName: s(fd, "legalName") || null,
        kind: s(fd, "kind"),
        sector: s(fd, "sector"),
        country: s(fd, "country") || "مصر",
        city: s(fd, "city") || null,
        address: s(fd, "address") || null,
        phone: s(fd, "phone") || null,
        whatsapp: s(fd, "whatsapp") || null,
        email: s(fd, "email") || null,
        website: s(fd, "website") || null,
        taxNumber: s(fd, "taxNumber") || null,
        commercialRegister: s(fd, "commercialRegister") || null,
        status: s(fd, "status"),
        grade: s(fd, "grade"),
        source: s(fd, "source"),
        ownerId: intOrNull(fd, "ownerId"),
        notes: s(fd, "notes") || null,
        updatedAt: new Date(),
      })
      .where(eq(clients.id, id))
      .returning({ id: clients.id });
    if (!updated.length) return { ok: false, error: "العميل غير موجود" };
    await log("client", id, "update", "تم تحديث بيانات العميل");
    refresh([`/clients/${id}`]);
    return { ok: true, message: "تم تحديث بيانات العميل" };
  } catch (e) {
    return { ok: false, error: isUniqueViolation(e) ? "يوجد عميل بنفس الاسم في نفس القطاع" : "تعذّر تحديث العميل" };
  }
}

export async function deleteClient(id: number): Promise<ActionResult> {
  const [c] = await db.select().from(clients).where(eq(clients.id, id));
  if (!c) return { ok: false, error: "العميل غير موجود" };
  const owned = await db.select({ id: contracts.id }).from(contracts).where(eq(contracts.clientId, id));
  const contractIds = owned.map((r) => r.id);
  // لا نحذف عميلًا لعقوده فواتير صادرة/مدفوعة — هي مستندات محاسبية يجب أن تبقى
  if (contractIds.length) {
    const [inv] = await db
      .select({ n: count() })
      .from(invoices)
      .where(and(inArray(invoices.contractId, contractIds), inArray(invoices.status, ["issued", "paid"])));
    if (Number(inv?.n ?? 0) > 0) return { ok: false, error: "لا يمكن حذف العميل: لعقوده فواتير صادرة. غيّر حالته إلى «غير نشط» بدل الحذف" };
  }
  // ملفات المستندات (العميل وعقوده) تُحذف مع السجل، وسجل النشاط يُحذف بحسب نوع الكيان (لا بالمعرّف وحده)
  const docRows = await db
    .select()
    .from(documents)
    .where(
      or(
        and(eq(documents.entityType, "client"), eq(documents.entityId, id)),
        contractIds.length ? and(eq(documents.entityType, "contract"), inArray(documents.entityId, contractIds)) : undefined,
      ),
    );
  await db.transaction(async (tx) => {
    for (const d of docRows) await tx.delete(documents).where(eq(documents.id, d.id));
    await tx.delete(activityLogs).where(and(eq(activityLogs.entityType, "client"), eq(activityLogs.entityId, id)));
    if (contractIds.length) await tx.delete(activityLogs).where(and(eq(activityLogs.entityType, "contract"), inArray(activityLogs.entityId, contractIds)));
    await tx.delete(clients).where(eq(clients.id, id));
  });
  for (const d of docRows) await removeObject(d.storage === "s3" ? "s3" : "local", d.path).catch(() => undefined);
  refresh();
  return { ok: true, message: `تم حذف العميل «${c?.name ?? ""}» وكل ما يتعلق به` };
}

/* ================================ التعاقدات ================================ */

export async function createContract(fd: FormData): Promise<ActionResult> {
  try {
    const clientId = intOrNull(fd, "clientId");
    if (!clientId) return { ok: false, error: "اختر العميل المرتبط بالعقد" };
    const startDate = dateOr(fd, "startDate");
    const endDate = dateOr(fd, "endDate", new Date(Date.now() + 365 * 86_400_000));
    if (endDate < startDate) return { ok: false, error: "تاريخ النهاية يجب أن يكون بعد تاريخ البداية" };
    if (!isDate(startDate) || !isDate(endDate)) return { ok: false, error: "تاريخ البداية أو النهاية غير صالح" };
    const sector = s(fd, "sector") || "food";
    if (!isSector(sector)) return { ok: false, error: "القطاع غير صالح" };
    const currency = (s(fd, "currency") || "EGP").toUpperCase();
    if (!isCurrency(currency)) return { ok: false, error: "رمز العملة غير صالح" };
    const totalValue = num(fd, "totalValue");
    if (totalValue < 0 || totalValue > MAX_MONEY) return { ok: false, error: "قيمة العقد غير صالحة" };
    const paymentTerms = s(fd, "paymentTerms") || "monthly";
    if (!inList(PAYMENT_TERMS, paymentTerms)) return { ok: false, error: "شروط الدفع غير صالحة" };
    const installments = Math.min(360, Math.max(1, Math.round(num(fd, "installments", 12))));
    // لا يُنشأ عقد «ساريًا» مباشرة: التفعيل يمرّ بمسار الاعتماد البشري من صفحة العقد
    const requested = s(fd, "status") || "draft";
    if (!CONTRACT_STATUS_IDS.includes(requested)) return { ok: false, error: "حالة العقد غير صالحة" };
    if (requested !== "draft" && requested !== "pending_approval")
      return { ok: false, error: "يُنشأ العقد كمسودة؛ فعّله بعد اكتمال مسار الاعتماد من صفحة العقد" };
    const manualCode = s(fd, "code").slice(0, 40);

    let row: typeof contracts.$inferSelect | undefined;
    let code = manualCode;
    for (let attempt = 0; attempt < 5 && !row; attempt++) {
      if (!manualCode) code = await nextContractCode();
      try {
        [row] = await db
          .insert(contracts)
          .values({
            code,
            clientId,
            sector,
            kind: s(fd, "kind") || "supply",
            title: (s(fd, "title") || "عقد جديد").slice(0, 300),
            description: s(fd, "description") || null,
            status: requested,
            currency,
            totalValue: totalValue.toFixed(2),
            startDate,
            endDate,
            signedDate: s(fd, "signedDate") || null,
            autoRenew: bool(fd, "autoRenew"),
            noticeDays: Math.min(3650, Math.max(0, Math.round(num(fd, "noticeDays", 30)))),
            paymentTerms,
            installments,
            priority: s(fd, "priority") || "normal",
            ownerId: intOrNull(fd, "ownerId"),
            documentUrl: s(fd, "documentUrl") || null,
          })
          .returning();
      } catch (e) {
        if (!isUniqueViolation(e)) throw e;
        if (manualCode) return { ok: false, error: `رقم العقد «${manualCode}» مستخدم من قبل` };
        // تصادم رقم تلقائي مع طلب متزامن ⇒ نعيد الحساب
      }
    }
    if (!row) return { ok: false, error: "تعذّر توليد رقم عقد فريد — أعد المحاولة" };
    if (requested === "pending_approval")
      await db.insert(contractApprovals).values(APPROVAL_STEPS.map((st) => ({ contractId: row!.id, step: st.id, decision: "pending", requiresDocument: Boolean(st.requiresDocument) })));

    const schedule = buildSchedule({ totalValue, paymentTerms, installments, startDate, endDate, currency });
    if (schedule.length) await db.insert(contractPayments).values(schedule.map((r) => ({ ...r, contractId: row.id })));
    await log("contract", row.id, "create", `عقد جديد ${code} بقيمة ${totalValue.toLocaleString("en")} ${currency} — ${schedule.length} دفعة`);
    refresh([`/contracts/${row.id}`, `/clients/${clientId}`]);
    return { ok: true, id: row.id, message: `تم إنشاء العقد ${code} مع ${schedule.length} دفعة` };
  } catch (e) {
    return { ok: false, error: isUniqueViolation(e) ? "رقم العقد مستخدم من قبل" : "تعذّر إنشاء العقد — تحقق من البيانات" };
  }
}

export async function updateContract(id: number, fd: FormData): Promise<ActionResult> {
  try {
    const [prev] = await db.select().from(contracts).where(eq(contracts.id, id));
    if (!prev) return { ok: false, error: "العقد غير موجود" };
    const startDate = dateOr(fd, "startDate", new Date(prev.startDate));
    const endDate = dateOr(fd, "endDate", new Date(prev.endDate));
    if (endDate < startDate) return { ok: false, error: "تاريخ النهاية يجب أن يكون بعد تاريخ البداية" };
    if (!isDate(startDate) || !isDate(endDate)) return { ok: false, error: "تاريخ البداية أو النهاية غير صالح" };
    const currency = (s(fd, "currency") || prev.currency).toUpperCase();
    if (!isCurrency(currency)) return { ok: false, error: "رمز العملة غير صالح" };
    const totalValue = num(fd, "totalValue", n(prev.totalValue));
    if (totalValue < 0 || totalValue > MAX_MONEY) return { ok: false, error: "قيمة العقد غير صالحة" };
    const paymentTerms = s(fd, "paymentTerms") || prev.paymentTerms;
    if (!inList(PAYMENT_TERMS, paymentTerms)) return { ok: false, error: "شروط الدفع غير صالحة" };
    const installments = Math.min(360, Math.max(1, Math.round(num(fd, "installments", prev.installments))));
    const sector = s(fd, "sector") || prev.sector;
    if (!isSector(sector)) return { ok: false, error: "القطاع غير صالح" };
    const requestedStatus = s(fd, "status") || prev.status;
    if (!CONTRACT_STATUS_IDS.includes(requestedStatus)) return { ok: false, error: "حالة العقد غير صالحة" };
    await db
      .update(contracts)
      .set({
        code: s(fd, "code") || prev.code,
        clientId: intOrNull(fd, "clientId") ?? prev.clientId,
        sector,
        kind: s(fd, "kind") || prev.kind,
        title: (s(fd, "title") || prev.title).slice(0, 300),
        description: s(fd, "description") || null,
        // الحالة لا تتغيّر من هنا: تمرّ بـ setContractStatus (مسار الاعتماد) — كانت تتيح تفعيل عقد بتجاوزه
        currency,
        totalValue: totalValue.toFixed(2),
        startDate,
        endDate,
        signedDate: s(fd, "signedDate") || null,
        autoRenew: bool(fd, "autoRenew"),
        noticeDays: Math.max(0, Math.round(num(fd, "noticeDays", prev.noticeDays))),
        paymentTerms,
        installments,
        priority: s(fd, "priority") || prev.priority,
        ownerId: intOrNull(fd, "ownerId"),
        documentUrl: s(fd, "documentUrl") || null,
        updatedAt: new Date(),
      })
      .where(eq(contracts.id, id));
    await log("contract", id, "update", `تم تحديث بيانات العقد ${prev.code}`);
    refresh([`/contracts/${id}`, `/clients/${prev.clientId}`]);
    if (requestedStatus !== prev.status) {
      const res = await setContractStatus(id, requestedStatus);
      if (!res.ok) return { ok: false, error: `حُفظت البيانات لكن لم تتغيّر الحالة: ${res.error}` };
    }
    return { ok: true, message: "تم تحديث العقد" };
  } catch (e) {
    return { ok: false, error: isUniqueViolation(e) ? "رقم العقد مستخدم من قبل" : "تعذّر تحديث العقد" };
  }
}

export async function setContractStatus(id: number, status: string): Promise<ActionResult> {
  if (!CONTRACT_STATUS_IDS.includes(status)) return { ok: false, error: "حالة العقد غير صالحة" };
  const [c] = await db.select().from(contracts).where(eq(contracts.id, id));
  if (!c) return { ok: false, error: "العقد غير موجود" };

  // التفعيل مشروط باكتمال مسار الاعتماد البشري (قانوني ← مالي ← إدارة ← أرشفة)
  if (status === "active") {
    const approvals = await db.select().from(contractApprovals).where(eq(contractApprovals.contractId, id));
    const docs = await db
      .select()
      .from(documents)
      .where(and(eq(documents.entityType, "contract"), eq(documents.entityId, id)));
    const chain = chainStatus(approvals, docs.length);
    if (!chain.complete)
      return {
        ok: false,
        error: approvals.length
          ? `لا يمكن تفعيل العقد قبل اكتمال مسار الاعتماد (${chain.approved}/${chain.total})${chain.current ? ` — المحطة الحالية: ${chain.current.ar}` : ""}`
          : "افتح مسار الاعتماد البشري من صفحة العقد واعتمد محطاته قبل التفعيل",
      };
  }

  // نقل العقد إلى «بانتظار الاعتماد» يفتح مسار الاعتماد تلقائيًا
  if (status === "pending_approval") {
    const existing = await db.select().from(contractApprovals).where(eq(contractApprovals.contractId, id));
    const missing = APPROVAL_STEPS.filter((s) => !existing.some((e) => e.step === s.id));
    if (missing.length)
      await db.insert(contractApprovals).values(
        missing.map((s) => ({ contractId: id, step: s.id, decision: "pending", requiresDocument: Boolean(s.requiresDocument) })),
      );
  }

  await db.update(contracts).set({ status, updatedAt: new Date() }).where(eq(contracts.id, id));
  if (status === "active" && !c.signedDate) await db.update(contracts).set({ signedDate: isoDate(new Date()) }).where(eq(contracts.id, id));
  const labels: Record<string, string> = {
    draft: "مسودة",
    pending_approval: "بانتظار الاعتماد",
    active: "ساري",
    on_hold: "موقوف مؤقتًا",
    expired: "منتهي",
    terminated: "مفسوخ",
  };
  await log("contract", id, "status", `تغيير حالة العقد ${c.code} إلى «${labels[status] ?? status}»`);
  refresh([`/contracts/${id}`, `/clients/${c.clientId}`]);
  return { ok: true, message: `تم تحديث حالة العقد إلى «${labels[status] ?? status}»` };
}

export async function renewContract(id: number): Promise<ActionResult> {
  const [c] = await db.select().from(contracts).where(eq(contracts.id, id));
  if (!c) return { ok: false, error: "العقد غير موجود" };
  const start = new Date(c.startDate + "T00:00:00");
  const end = new Date(c.endDate + "T00:00:00");
  const span = Math.max(1, Math.round((end.getTime() - start.getTime()) / (30.44 * 86_400_000)));
  const newStart = isoDate(addMonthsSafe(end, 1));
  const newEnd = isoDate(addMonthsSafe(end, 1 + span));
  await db
    .update(contracts)
    .set({ startDate: newStart, endDate: newEnd, status: "pending_approval", signedDate: null, updatedAt: new Date() })
    .where(eq(contracts.id, id));

  // التجديد فترة تعاقدية جديدة ⇒ يُعاد فتح مسار الاعتماد البشري بكامل محطاته
  const prior = await db.select().from(contractApprovals).where(eq(contractApprovals.contractId, id));
  if (prior.length) await db.delete(contractApprovals).where(eq(contractApprovals.contractId, id));
  await db.insert(contractApprovals).values(
    APPROVAL_STEPS.map((s) => ({ contractId: id, step: s.id, decision: "pending", requiresDocument: Boolean(s.requiresDocument) })),
  );
  const schedule = buildSchedule({
    totalValue: n(c.totalValue),
    paymentTerms: c.paymentTerms,
    installments: c.installments,
    startDate: newStart,
    endDate: newEnd,
    currency: c.currency,
  });
  if (schedule.length) await db.insert(contractPayments).values(schedule.map((r) => ({ ...r, contractId: id })));
  await log("contract", id, "renew", `تجديد العقد ${c.code} للفترة ${newStart} → ${newEnd} مع ${schedule.length} دفعة جديدة`);
  await log(
    "contract",
    id,
    "approval_reset",
    `إعادة فتح مسار الاعتماد للفترة الجديدة (${APPROVAL_STEPS.length} محطات) — العقد «بانتظار الاعتماد» حتى اكتمالها`,
  );
  refresh([`/contracts/${id}`, `/clients/${c.clientId}`]);
  return { ok: true, message: `تمديد العقد حتى ${newEnd} — أُعيد فتح مسار الاعتماد (${APPROVAL_STEPS.length} محطات)` };
}

function addMonthsSafe(d: Date, months: number) {
  const copy = new Date(d);
  const day = copy.getDate();
  copy.setMonth(copy.getMonth() + months);
  if (copy.getDate() < day) copy.setDate(0);
  return copy;
}

export async function regenerateSchedule(id: number): Promise<ActionResult> {
  const [c] = await db.select().from(contracts).where(eq(contracts.id, id));
  if (!c) return { ok: false, error: "العقد غير موجود" };
  const existing = await db.select().from(contractPayments).where(eq(contractPayments.contractId, id));
  const unpaid = existing.filter((p) => n(p.paidAmount) <= 0 && p.status !== "paid");
  if (unpaid.length) await db.delete(contractPayments).where(inArray(contractPayments.id, unpaid.map((p) => p.id)));
  const schedule = buildSchedule({
    totalValue: n(c.totalValue),
    paymentTerms: c.paymentTerms,
    installments: c.installments,
    startDate: c.startDate,
    endDate: c.endDate,
    currency: c.currency,
  }).filter((row) => !existing.some((p) => p.dueDate === row.dueDate && n(p.paidAmount) > 0));
  if (schedule.length) await db.insert(contractPayments).values(schedule.map((r) => ({ ...r, contractId: id })));
  await log("contract", id, "schedule", `إعادة توليد جدول الدفعات (${schedule.length} دفعة)`);
  refresh([`/contracts/${id}`]);
  return { ok: true, message: `تم إعادة توليد الجدول: ${schedule.length} دفعة` };
}

export async function deleteContract(id: number): Promise<ActionResult> {
  const [c] = await db.select().from(contracts).where(eq(contracts.id, id));
  if (!c) return { ok: false, error: "العقد غير موجود" };
  const [inv] = await db
    .select({ n: count() })
    .from(invoices)
    .where(and(eq(invoices.contractId, id), inArray(invoices.status, ["issued", "paid"])));
  if (Number(inv?.n ?? 0) > 0) return { ok: false, error: "لا يمكن حذف عقد له فواتير صادرة — غيّر حالته إلى «مفسوخ» أو «منتهي» بدل الحذف" };
  const docRows = await db.select().from(documents).where(and(eq(documents.entityType, "contract"), eq(documents.entityId, id)));
  await db.transaction(async (tx) => {
    await tx.delete(documents).where(and(eq(documents.entityType, "contract"), eq(documents.entityId, id)));
    await tx.delete(contracts).where(eq(contracts.id, id));
  });
  for (const d of docRows) await removeObject(d.storage === "s3" ? "s3" : "local", d.path).catch(() => undefined);
  await log("contract", id, "delete", `حذف العقد ${c.code}`);
  refresh([`/clients/${c.clientId}`]);
  return { ok: true, message: `تم حذف العقد ${c.code}` };
}

/* ================================= الدفعات ================================= */

export async function addPayment(contractId: number, fd: FormData): Promise<ActionResult> {
  const amount = num(fd, "amount");
  if (!(amount > 0) || amount > MAX_MONEY) return { ok: false, error: "أدخل قيمة صحيحة للدفعة" };
  const [c] = await db.select().from(contracts).where(eq(contracts.id, contractId));
  if (!c) return { ok: false, error: "العقد غير موجود" };
  const paidNow = bool(fd, "paidNow");
  const dueDate = dateOr(fd, "dueDate");
  const paidDate = paidNow ? dateOr(fd, "paidDate") : null;
  if (!isDate(dueDate) || (paidDate && !isDate(paidDate))) return { ok: false, error: "تاريخ غير صالح" };
  const payCurrency = (s(fd, "currency") || c.currency).toUpperCase();
  if (!isCurrency(payCurrency)) return { ok: false, error: "رمز العملة غير صالح" };
  await db.insert(contractPayments).values({
    contractId,
    label: (s(fd, "label") || "دفعة إضافية").slice(0, 200),
    dueDate,
    amount: amount.toFixed(2),
    currency: payCurrency,
    status: paidNow ? "paid" : "pending",
    paidAmount: paidNow ? amount.toFixed(2) : "0",
    paidDate,
    method: s(fd, "method") || null,
    reference: s(fd, "reference") || null,
    notes: s(fd, "notes") || null,
  });
  await log("contract", contractId, "payment_add", `إضافة دفعة بقيمة ${amount.toLocaleString("en")}`);
  refresh([`/contracts/${contractId}`]);
  return { ok: true, message: "تم إضافة الدفعة" };
}

export async function settlePayment(paymentId: number, fd: FormData): Promise<ActionResult> {
  const [p] = await db.select().from(contractPayments).where(eq(contractPayments.id, paymentId));
  if (!p) return { ok: false, error: "الدفعة غير موجودة" };
  if (p.status === "cancelled") return { ok: false, error: "الدفعة ملغاة — لا يمكن تسجيل سداد عليها" };
  const remaining = n(p.amount) - n(p.paidAmount);
  if (remaining <= 0) return { ok: false, error: "الدفعة مسددة بالكامل" };
  const amount = num(fd, "amount", remaining);
  // سداد صفري أو سالب كان يمرّ ويغيّر الحالة/التاريخ بلا أي تحصيل
  if (!(amount > 0)) return { ok: false, error: "أدخل مبلغًا أكبر من صفر" };
  const paidDate = dateOr(fd, "paidDate");
  if (!isDate(paidDate)) return { ok: false, error: "تاريخ السداد غير صالح" };
  const paidTotal = Math.min(n(p.amount), n(p.paidAmount) + amount);
  const status = paidTotal >= n(p.amount) ? "paid" : paidTotal > 0 ? "partial" : "pending";
  await db
    .update(contractPayments)
    .set({
      paidAmount: paidTotal.toFixed(2),
      paidDate,
      method: s(fd, "method") || p.method,
      reference: s(fd, "reference") || p.reference,
      notes: s(fd, "notes") || p.notes,
      status,
    })
    .where(eq(contractPayments.id, paymentId));
  await log("contract", p.contractId, "payment", `تحصيل ${amount.toLocaleString("en")} — ${status === "paid" ? "اكتملت الدفعة" : "سداد جزئي"}`);
  refresh([`/contracts/${p.contractId}`]);
  return { ok: true, message: status === "paid" ? "تم تسجيل السداد كاملًا" : "تم تسجيل سداد جزئي" };
}

export async function revertPayment(paymentId: number): Promise<ActionResult> {
  const [p] = await db.select().from(contractPayments).where(eq(contractPayments.id, paymentId));
  if (!p) return { ok: false, error: "الدفعة غير موجودة" };
  await db
    .update(contractPayments)
    .set({ paidAmount: "0", paidDate: null, status: p.dueDate < isoDate(new Date()) ? "overdue" : "pending" })
    .where(eq(contractPayments.id, paymentId));
  await log("contract", p.contractId, "payment_revert", "إلغاء تسجيل سداد الدفعة");
  refresh([`/contracts/${p.contractId}`]);
  return { ok: true, message: "تم إرجاع الدفعة إلى حالة الاستحقاق" };
}

export async function deletePayment(paymentId: number): Promise<ActionResult> {
  const [p] = await db.select().from(contractPayments).where(eq(contractPayments.id, paymentId));
  if (!p) return { ok: false, error: "الدفعة غير موجودة" };
  await db.delete(contractPayments).where(eq(contractPayments.id, paymentId));
  await log("contract", p.contractId, "payment_delete", "حذف دفعة من الجدول");
  refresh([`/contracts/${p.contractId}`]);
  return { ok: true, message: "تم حذف الدفعة" };
}

/* ================================== الفرص ================================== */

export async function createLead(fd: FormData): Promise<ActionResult> {
  const name = s(fd, "name");
  if (!name) return { ok: false, error: "اسم صاحب الطلب مطلوب" };
  const [row] = await db
    .insert(leads)
    .values({
      name,
      company: s(fd, "company") || null,
      phone: s(fd, "phone") || null,
      whatsapp: s(fd, "whatsapp") || null,
      email: s(fd, "email") || null,
      sector: s(fd, "sector") || "food",
      source: s(fd, "source") || "direct",
      kind: s(fd, "kind") || "request",
      status: s(fd, "status") || "new",
      estimatedValue: num(fd, "estimatedValue").toFixed(2),
      currency: s(fd, "currency") || "EGP",
      ownerId: intOrNull(fd, "ownerId"),
      message: s(fd, "message") || null,
      followUpDate: s(fd, "followUpDate") || null,
    })
    .returning();
  await log("lead", row.id, "create", `طلب جديد من ${name} عبر ${s(fd, "source") || "direct"}`);
  refresh();
  return { ok: true, id: row.id, message: "تم تسجيل الطلب الجديد" };
}

export async function updateLead(id: number, fd: FormData): Promise<ActionResult> {
  await db
    .update(leads)
    .set({
      name: s(fd, "name"),
      company: s(fd, "company") || null,
      phone: s(fd, "phone") || null,
      whatsapp: s(fd, "whatsapp") || null,
      email: s(fd, "email") || null,
      sector: s(fd, "sector"),
      source: s(fd, "source"),
      kind: s(fd, "kind"),
      status: s(fd, "status"),
      estimatedValue: num(fd, "estimatedValue").toFixed(2),
      currency: s(fd, "currency") || "EGP",
      ownerId: intOrNull(fd, "ownerId"),
      message: s(fd, "message") || null,
      followUpDate: s(fd, "followUpDate") || null,
      updatedAt: new Date(),
    })
    .where(eq(leads.id, id));
  await log("lead", id, "update", "تحديث بيانات الطلب");
  refresh();
  return { ok: true, message: "تم تحديث الطلب" };
}

export async function setLeadStatus(id: number, status: string): Promise<ActionResult> {
  await db.update(leads).set({ status, updatedAt: new Date() }).where(eq(leads.id, id));
  await log("lead", id, "status", `نقل الطلب إلى مرحلة «${status}»`);
  refresh();
  return { ok: true, message: "تم تحديث مرحلة الطلب" };
}

export async function convertLead(id: number, withContract: boolean): Promise<ActionResult> {
  const [lead] = await db.select().from(leads).where(eq(leads.id, id));
  if (!lead) return { ok: false, error: "الطلب غير موجود" };
  if (lead.convertedClientId) return { ok: false, error: "تم تحويل هذا الطلب سابقًا" };
  const [client] = await db
    .insert(clients)
    .values({
      name: lead.company || lead.name,
      legalName: lead.company || null,
      kind: lead.kind === "partnership" || lead.kind === "distribution" ? "partner" : "company",
      sector: lead.sector,
      country: "مصر",
      phone: lead.phone,
      whatsapp: lead.whatsapp,
      email: lead.email,
      status: "prospect",
      grade: "B",
      source: lead.source,
      ownerId: lead.ownerId,
      notes: lead.message,
    })
    .returning();
  await db.update(leads).set({ status: "won", convertedClientId: client.id, updatedAt: new Date() }).where(eq(leads.id, id));
  await log("client", client.id, "create", `تحويل الطلب رقم ${id} إلى عميل: ${client.name}`);
  if (withContract) {
    const code = await nextContractCode();
    const start = isoDate(new Date());
    const end = isoDate(new Date(Date.now() + 365 * 86_400_000));
    const [ct] = await db
      .insert(contracts)
      .values({
        code,
        clientId: client.id,
        sector: lead.sector,
        kind: lead.sector === "food" ? "distribution" : lead.sector === "automotive" ? "rental" : lead.sector === "real_estate" ? "lease" : "fuel_supply",
        title: `عقد مبدئي — ${lead.company || lead.name}`,
        description: lead.message,
        status: "draft",
        currency: lead.currency,
        totalValue: n(lead.estimatedValue).toFixed(2),
        startDate: start,
        endDate: end,
        paymentTerms: "monthly",
        installments: 12,
        ownerId: lead.ownerId,
      })
      .returning();
    const schedule = buildSchedule({
      totalValue: n(lead.estimatedValue),
      paymentTerms: "monthly",
      installments: 12,
      startDate: start,
      endDate: end,
      currency: lead.currency,
    });
    if (schedule.length) await db.insert(contractPayments).values(schedule.map((r) => ({ ...r, contractId: ct.id })));
    await log("contract", ct.id, "create", `إنشاء عقد مسودة ${code} من الطلب رقم ${id}`);
    refresh([`/contracts/${ct.id}`, `/clients/${client.id}`]);
  } else {
    refresh([`/clients/${client.id}`]);
  }
  return { ok: true, id: client.id, message: `تم تحويل الطلب إلى عميل: ${client.name}` };
}

export async function deleteLead(id: number): Promise<ActionResult> {
  await db.delete(leads).where(eq(leads.id, id));
  refresh();
  return { ok: true, message: "تم حذف الطلب" };
}

/* ============================== المنتجات/الأصول ============================== */

export async function saveCatalogItem(fd: FormData, id?: number): Promise<ActionResult> {
  const name = s(fd, "name");
  if (!name) return { ok: false, error: "اسم البند مطلوب" };
  const values = {
    sector: s(fd, "sector") || "food",
    category: s(fd, "category") || "product",
    name,
    code: s(fd, "code") || null,
    brand: s(fd, "brand") || null,
    unit: s(fd, "unit") || null,
    price: num(fd, "price").toFixed(2),
    cost: num(fd, "cost").toFixed(2),
    currency: s(fd, "currency") || "EGP",
    quantity: Math.round(num(fd, "quantity")),
    status: s(fd, "status") || "available",
    location: s(fd, "location") || null,
    supplier: s(fd, "supplier") || null,
    specs: s(fd, "specs") || null,
    updatedAt: new Date(),
  };
  if (id) {
    await db.update(catalogItems).set(values).where(eq(catalogItems.id, id));
    refresh();
    return { ok: true, message: `تم تحديث «${name}»` };
  }
  const [row] = await db.insert(catalogItems).values(values).returning();
  await log("catalog", row.id, "create", `إضافة بند جديد: ${name} (${sectorOf(row.sector).ar})`);
  refresh();
  return { ok: true, id: row.id, message: `تم إضافة «${name}»` };
}

export async function deleteCatalogItem(id: number): Promise<ActionResult> {
  await db.delete(catalogItems).where(eq(catalogItems.id, id));
  refresh();
  return { ok: true, message: "تم حذف البند" };
}

/* ================================== المهام ================================== */

export async function saveTask(fd: FormData, id?: number): Promise<ActionResult> {
  const title = s(fd, "title");
  if (!title) return { ok: false, error: "عنوان المهمة مطلوب" };
  const values = {
    title,
    description: s(fd, "description") || null,
    dueDate: s(fd, "dueDate") || null,
    priority: s(fd, "priority") || "normal",
    status: s(fd, "status") || "todo",
    assignee: s(fd, "assignee") || null,
    sector: s(fd, "sector") || null,
    entityType: s(fd, "entityType") || "general",
    entityId: intOrNull(fd, "entityId"),
  };
  if (id) {
    await db.update(tasks).set(values).where(eq(tasks.id, id));
    refresh();
    return { ok: true, message: "تم تحديث المهمة" };
  }
  const [row] = await db.insert(tasks).values(values).returning();
  await log("task", row.id, "create", `مهمة جديدة: ${title}`);
  refresh();
  return { ok: true, id: row.id, message: "تم إضافة المهمة" };
}

export async function cycleTask(id: number): Promise<ActionResult> {
  const [t] = await db.select().from(tasks).where(eq(tasks.id, id));
  if (!t) return { ok: false, error: "المهمة غير موجودة" };
  const next = t.status === "todo" ? "in_progress" : t.status === "in_progress" ? "done" : "todo";
  await db.update(tasks).set({ status: next, completedAt: next === "done" ? new Date() : null }).where(eq(tasks.id, id));
  refresh();
  return { ok: true, message: next === "done" ? "أحسنت — تم إنجاز المهمة" : `تم نقل المهمة إلى «${next === "in_progress" ? "قيد التنفيذ" : "لم تبدأ"}»` };
}

export async function deleteTask(id: number): Promise<ActionResult> {
  await db.delete(tasks).where(eq(tasks.id, id));
  refresh();
  return { ok: true, message: "تم حذف المهمة" };
}

/* ============================ الفريق والإعدادات ============================ */

export async function saveSettings(fd: FormData): Promise<ActionResult> {
  const current = await db.select().from(companySettings);
  const values = {
    companyName: s(fd, "companyName") || "مجموعة سوا يونايتد",
    companyNameEn: s(fd, "companyNameEn") || "SAWA UNITED GROUP",
    tagline: s(fd, "tagline"),
    phone: s(fd, "phone"),
    whatsapp: s(fd, "whatsapp"),
    email: s(fd, "email"),
    website: s(fd, "website"),
    instagram: s(fd, "instagram"),
    tiktok: s(fd, "tiktok"),
    domains: s(fd, "domains"),
    address: s(fd, "address"),
    markets: s(fd, "markets"),
    defaultCurrency: s(fd, "defaultCurrency") || "EGP",
    vatRate: num(fd, "vatRate", 14).toFixed(2),
    renewalAlertDays: Math.max(1, Math.round(num(fd, "renewalAlertDays", 45))),
    updatedAt: new Date(),
  };
  if (current[0]) await db.update(companySettings).set(values).where(eq(companySettings.id, current[0].id));
  else await db.insert(companySettings).values(values);
  await log("settings", 1, "update", "تحديث إعدادات المجموعة");
  refresh();
  return { ok: true, message: "تم حفظ إعدادات المجموعة" };
}

export async function addTeamMember(fd: FormData): Promise<ActionResult> {
  const name = s(fd, "name");
  if (!name) return { ok: false, error: "اسم العضو مطلوب" };
  await db.insert(teamMembers).values({
    name,
    role: s(fd, "role") || "عضو فريق",
    email: s(fd, "email") || null,
    phone: s(fd, "phone") || null,
    sector: s(fd, "sector") || null,
  });
  refresh();
  return { ok: true, message: `تم إضافة ${name} إلى الفريق` };
}

export async function removeTeamMember(id: number): Promise<ActionResult> {
  await db.delete(teamMembers).where(eq(teamMembers.id, id));
  refresh();
  return { ok: true, message: "تم حذف عضو الفريق" };
}

export async function toggleTeamMember(id: number, active: boolean): Promise<ActionResult> {
  await db.update(teamMembers).set({ active }).where(eq(teamMembers.id, id));
  refresh();
  return { ok: true, message: active ? "تم تفعيل العضو" : "تم إيقاف العضو" };
}

export const SECTOR_LIST = SECTORS;
