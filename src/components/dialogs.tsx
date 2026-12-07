"use client";

import { useMemo } from "react";
import {
  CATALOG_CATEGORIES,
  CLIENT_KINDS,
  CLIENT_STATUSES,
  CONTRACT_KINDS,
  CONTRACT_STATUSES,
  CURRENCIES,
  ITEM_STATUSES,
  LEAD_SOURCES,
  LEAD_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PAYMENT_TERMS,
  PRIORITIES,
  SECTORS,
  TASK_STATUSES,
  sectorOf,
  type SectorId,
} from "@/lib/domain";
import { fmtDate, fmtMoney, n } from "@/lib/format";
import { buildSchedule, durationLabel } from "@/lib/schedule";
import type { CatalogItem, Client, Contract, ContractPayment, Lead, Task, TeamMember } from "@/db/schema";
import {
  addPayment,
  createClient,
  createContract,
  createLead,
  deleteCatalogItem,
  deleteClient,
  deleteContract,
  deleteLead,
  deletePayment,
  deleteTask,
  saveCatalogItem,
  saveTask,
  settlePayment,
  updateClient,
  updateContract,
  updateLead,
} from "@/server/guarded-actions";
import { FormDialog, type Field, type FormState } from "./FormDialog";
import { Icon } from "./Icon";

const sectorOpts = SECTORS.map((s) => ({ value: s.id, label: `${s.ar} — ${s.brand}` }));
const currencyOpts = CURRENCIES.map((c) => ({ value: c.id, label: `${c.ar} (${c.id})` }));
const opt = (list: readonly { id: string; ar: string }[]) => list.map((x) => ({ value: x.id, label: x.ar }));

type Base = { open: boolean; onClose: () => void };

/* --------------------------------- العملاء --------------------------------- */

export function ClientDialog({ open, onClose, team, initial }: Base & { team: TeamMember[]; initial?: Client }) {
  const fields: Field[] = [
    { name: "name", label: "اسم العميل / الجهة", required: true, span: 2, placeholder: "مثال: هايبر وان ماركت" },
    { name: "sector", label: "القطاع", type: "select", options: sectorOpts },
    { name: "legalName", label: "الاسم القانوني", span: 2 },
    { name: "kind", label: "التصنيف", type: "select", options: opt(CLIENT_KINDS) },
    { name: "phone", label: "الهاتف", type: "tel", placeholder: "+20 10 00000000" },
    { name: "whatsapp", label: "واتساب", type: "tel" },
    { name: "email", label: "البريد الإلكتروني", type: "email", span: 2 },
    { name: "country", label: "الدولة" },
    { name: "city", label: "المدينة" },
    { name: "address", label: "العنوان" },
    { name: "taxNumber", label: "الرقم الضريبي" },
    { name: "commercialRegister", label: "السجل التجاري" },
    { name: "website", label: "الموقع الإلكتروني", type: "url" },
    { name: "status", label: "الحالة", type: "select", options: opt(CLIENT_STATUSES) },
    { name: "grade", label: "التقييم", type: "select", options: [
      { value: "A", label: "A — عميل استراتيجي" },
      { value: "B", label: "B — عميل منتظم" },
      { value: "C", label: "C — عميل محدود" },
    ] },
    { name: "source", label: "مصدر التعرّف", type: "select", options: opt(LEAD_SOURCES) },
    { name: "ownerId", label: "مسؤول الحساب", type: "select", options: [{ value: "", label: "— غير محدد —" }, ...team.map((t) => ({ value: String(t.id), label: `${t.name} — ${t.role}` }))] },
    { name: "notes", label: "ملاحظات", type: "textarea", placeholder: "طبيعة النشاط، حجم الفروع، اتفاقات سابقة…" },
  ];

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={initial ? `تعديل: ${initial.name}` : "عميل / شريك جديد"}
      subtitle={initial ? `مسجّل منذ ${fmtDate(initial.createdAt)}` : "أضف جهة تتعاقد معها المجموعة في أي من القطاعات الأربعة"}
      icon="clients"
      fields={fields}
      submitLabel={initial ? "حفظ التعديلات" : "إضافة العميل"}
      action={(fd) => (initial ? updateClient(initial.id, fd) : createClient(fd))}
      dangerAction={initial ? () => deleteClient(initial.id) : undefined}
      initial={{
        sector: "food",
        kind: "company",
        country: "مصر",
        status: "active",
        grade: "B",
        source: "direct",
        ...(initial ?? {}),
        ownerId: initial?.ownerId ?? "",
      }}
    />
  );
}

/* -------------------------------- التعاقدات -------------------------------- */

function schedulePreview(state: FormState) {
  const rows = buildSchedule({
    totalValue: n(state.totalValue as string),
    paymentTerms: (state.paymentTerms as string) || "monthly",
    installments: n(state.installments as string) || 1,
    startDate: (state.startDate as string) || new Date().toISOString().slice(0, 10),
    endDate: state.endDate as string,
    currency: (state.currency as string) || "EGP",
  });
  const currency = (state.currency as string) || "EGP";
  const total = rows.reduce((s, r) => s + n(r.amount), 0);
  return (
    <aside className="rounded-xl border border-sand-200 bg-sand-50 p-3.5">
      <div className="mb-2.5 flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-[0.78rem] font-semibold text-ink-800">
          <Icon name="payments" className="size-4 text-brand-500" />
          معاينة جدول الدفعات
        </p>
        <span className="chip bg-white text-stone-muted">{rows.length} دفعة</span>
      </div>
      {rows.length === 0 ? (
        <p className="text-xs leading-relaxed text-stone-muted">أدخل قيمة العقد وتواريخ البداية والنهاية لتوليد الجدول تلقائيًا.</p>
      ) : (
        <>
          <ul className="max-h-[220px] space-y-1.5 overflow-y-auto pl-1">
            {rows.slice(0, 24).map((r) => (
              <li key={r.dueDate + r.label} className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-[0.75rem]">
                <span className="truncate text-stone-muted">{r.label}</span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="tabular text-ink-800">{fmtMoney(r.amount, currency)}</span>
                  <span className="tabular text-[0.68rem] text-sand-400">{r.dueDate}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2.5 flex items-center justify-between border-t border-sand-200 pt-2 text-[0.75rem]">
            <span className="text-stone-muted">إجمالي الجدول</span>
            <span className="tabular font-semibold text-ink-900">{fmtMoney(total, currency)}</span>
          </p>
        </>
      )}
    </aside>
  );
}

export function ContractDialog({
  open,
  onClose,
  team,
  clientList,
  initial,
  defaultSector,
  defaultClientId,
}: Base & {
  team: TeamMember[];
  clientList: { id: number; name: string; sector: string }[];
  initial?: Contract;
  defaultSector?: string;
  defaultClientId?: number;
}) {
  const fieldsFn = (state: FormState): Field[] => {
    const sector = (state.sector as SectorId) || "food";
    const list = clientList.filter((c) => c.sector === sector);
    const others = clientList.filter((c) => c.sector !== sector);
    return [
      { name: "clientId", label: "العميل / الطرف الثاني", type: "select", required: true, span: 2, options: [
        { value: "", label: "— اختر العميل —" },
        ...(list.length ? [{ value: "", label: `— عملاء قطاع ${sectorOf(sector).ar} —`, disabled: true }] : []),
        ...list.map((c) => ({ value: String(c.id), label: c.name })),
        ...(others.length ? [{ value: "", label: "— بقية العملاء —", disabled: true }] : []),
        ...others.map((c) => ({ value: String(c.id), label: `${c.name} (${sectorOf(c.sector).ar})` })),
      ] },
      { name: "sector", label: "القطاع", type: "select", options: sectorOpts },
      { name: "title", label: "موضوع العقد", required: true, span: 2, placeholder: "مثال: عقد توريد منتجات غذائية" },
      { name: "kind", label: "نوع التعاقد", type: "select", options: CONTRACT_KINDS[sector].map((k) => ({ value: k.id, label: k.ar })) },
      { name: "code", label: "رقم العقد", placeholder: "يُولَّد تلقائيًا إن تُرك فارغًا", span: 2 },
      { name: "status", label: "الحالة", type: "select", options: opt(CONTRACT_STATUSES) },
      { name: "totalValue", label: "قيمة العقد", type: "number", required: true, step: "0.01", min: 0, span: 2 },
      { name: "currency", label: "العملة", type: "select", options: currencyOpts },
      { name: "startDate", label: "تاريخ البداية", type: "date", required: true },
      { name: "endDate", label: "تاريخ النهاية", type: "date", required: true },
      { name: "signedDate", label: "تاريخ التوقيع", type: "date" },
      { name: "paymentTerms", label: "شروط السداد", type: "select", options: opt(PAYMENT_TERMS) },
      { name: "installments", label: "عدد الدفعات", type: "number", min: 1, max: 120 },
      { name: "priority", label: "الأولوية", type: "select", options: opt(PRIORITIES) },
      { name: "ownerId", label: "مسؤول العقد", type: "select", options: [{ value: "", label: "— غير محدد —" }, ...team.map((t) => ({ value: String(t.id), label: `${t.name} — ${t.role}` }))] },
      { name: "noticeDays", label: "مهلة إخطار التجديد (يوم)", type: "number", min: 0 },
      { name: "autoRenew", label: "تجديد تلقائي", type: "checkbox" },
      { name: "documentUrl", label: "رابط نسخة العقد (PDF/Drive)", type: "url", span: 2 },
      { name: "description", label: "نطاق الأعمال والوصف", type: "textarea", placeholder: "البنود الرئيسية، الالتزامات، مدة التنفيذ، شروط الجزاء…" },
    ];
  };

  const start = new Date();
  const yearEnd = new Date(start.getFullYear() + 1, start.getMonth(), start.getDate());
  const iso = (dt: Date) => dt.toISOString().slice(0, 10);

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      wide
      title={initial ? `تعديل العقد ${initial.code}` : "تعاقد جديد"}
      subtitle={initial ? `${initial.title} — ${durationLabel(initial.startDate, initial.endDate)}` : "ينشئ النظام جدول الدفعات تلقائيًا وفق شروط السداد المختارة"}
      icon="contract"
      fields={fieldsFn}
      submitLabel={initial ? "حفظ التعديلات" : "إنشاء العقد"}
      action={(fd) => (initial ? updateContract(initial.id, fd) : createContract(fd))}
      dangerAction={initial ? () => deleteContract(initial.id) : undefined}
      aside={schedulePreview}
      initial={{
        sector: initial?.sector ?? defaultSector ?? "food",
        clientId: initial?.clientId ?? defaultClientId ?? "",
        kind: initial?.kind ?? "supply",
        code: initial?.code ?? "",
        status: initial?.status ?? "draft",
        currency: initial?.currency ?? "EGP",
        totalValue: initial?.totalValue ?? "",
        startDate: initial?.startDate ?? iso(start),
        endDate: initial?.endDate ?? iso(yearEnd),
        signedDate: initial?.signedDate ?? "",
        paymentTerms: initial?.paymentTerms ?? "monthly",
        installments: initial?.installments ?? 12,
        priority: initial?.priority ?? "normal",
        ownerId: initial?.ownerId ?? "",
        noticeDays: initial?.noticeDays ?? 30,
        autoRenew: initial?.autoRenew ?? false,
        title: initial?.title ?? "",
        description: initial?.description ?? "",
        documentUrl: initial?.documentUrl ?? "",
      }}
    />
  );
}

/* ---------------------------------- الفرص ---------------------------------- */

export function LeadDialog({ open, onClose, team, initial, defaultSector }: Base & { team: TeamMember[]; initial?: Lead; defaultSector?: string }) {
  const fields: Field[] = [
    { name: "name", label: "اسم صاحب الطلب", required: true, span: 2 },
    { name: "sector", label: "القطاع المطلوب", type: "select", options: sectorOpts },
    { name: "company", label: "الجهة / الشركة", span: 2 },
    { name: "kind", label: "نوع الطلب", type: "select", options: [
      { value: "request", label: "طلب خدمة / منتج" },
      { value: "distribution", label: "طلب توزيع" },
      { value: "partnership", label: "طلب شراكة" },
      { value: "complaint", label: "شكوى / ملاحظة" },
      { value: "other", label: "أخرى" },
    ] },
    { name: "phone", label: "الهاتف", type: "tel" },
    { name: "whatsapp", label: "واتساب", type: "tel" },
    { name: "email", label: "البريد الإلكتروني", type: "email" },
    { name: "source", label: "مصدر الطلب", type: "select", options: opt(LEAD_SOURCES), span: 2 },
    { name: "status", label: "المرحلة", type: "select", options: opt(LEAD_STATUSES) },
    { name: "estimatedValue", label: "القيمة التقديرية", type: "number", step: "0.01", min: 0 },
    { name: "currency", label: "العملة", type: "select", options: currencyOpts },
    { name: "followUpDate", label: "تاريخ المتابعة", type: "date" },
    { name: "ownerId", label: "المسؤول", type: "select", options: [{ value: "", label: "— غير محدد —" }, ...team.map((t) => ({ value: String(t.id), label: t.name }))] },
    { name: "message", label: "تفاصيل الطلب", type: "textarea" },
  ];

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={initial ? `تعديل الطلب: ${initial.name}` : "طلب / فرصة جديدة"}
      subtitle="الطلبات الواردة من إنستجرام، تيك توك، واتساب والمواقع الأربعة"
      icon="leads"
      fields={fields}
      submitLabel={initial ? "حفظ" : "تسجيل الطلب"}
      action={(fd) => (initial ? updateLead(initial.id, fd) : createLead(fd))}
      dangerAction={initial ? () => deleteLead(initial.id) : undefined}
      initial={{
        sector: initial?.sector ?? defaultSector ?? "food",
        kind: "request",
        source: "whatsapp",
        status: "new",
        currency: "EGP",
        ...(initial ?? {}),
        ownerId: initial?.ownerId ?? "",
      }}
    />
  );
}

/* ------------------------------ المنتجات/الأصول ------------------------------ */

export function ItemDialog({ open, onClose, initial, defaultSector }: Base & { initial?: CatalogItem; defaultSector?: string }) {
  const fieldsFn = (state: FormState): Field[] => {
    const sector = (state.sector as SectorId) || "food";
    return [
      { name: "name", label: "اسم البند", required: true, span: 2 },
      { name: "sector", label: "القطاع", type: "select", options: sectorOpts },
      { name: "category", label: "التصنيف", type: "select", options: CATALOG_CATEGORIES[sector].map((c) => ({ value: c.id, label: c.ar })), span: 2 },
      { name: "status", label: "الحالة", type: "select", options: opt(ITEM_STATUSES) },
      { name: "code", label: "الكود" },
      { name: "brand", label: "العلامة التجارية" },
      { name: "unit", label: "الوحدة" },
      { name: "price", label: "السعر / القيمة", type: "number", step: "0.01", min: 0 },
      { name: "cost", label: "التكلفة", type: "number", step: "0.01", min: 0 },
      { name: "currency", label: "العملة", type: "select", options: currencyOpts },
      { name: "quantity", label: "الكمية / العدد", type: "number", min: 0 },
      { name: "location", label: "الموقع / المخزن" },
      { name: "supplier", label: "المورّد / الشريك" },
      { name: "specs", label: "المواصفات", type: "textarea" },
    ];
  };
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      wide
      title={initial ? `تعديل: ${initial.name}` : "بند جديد في الكتالوج"}
      subtitle="منتجات غذائية، أسطول سيارات، وحدات عقارية، مشتقات بترولية"
      icon="box"
      fields={fieldsFn}
      submitLabel={initial ? "حفظ" : "إضافة البند"}
      action={(fd) => saveCatalogItem(fd, initial?.id)}
      dangerAction={initial ? () => deleteCatalogItem(initial.id) : undefined}
      initial={{ sector: defaultSector ?? "food", category: "product", status: "available", currency: "EGP", ...(initial ?? {}) }}
    />
  );
}

/* ---------------------------------- المهام ---------------------------------- */

export function TaskDialog({ open, onClose, team, initial, entityType, entityId, defaultSector }: Base & { team: TeamMember[]; initial?: Task; entityType?: string; entityId?: number; defaultSector?: string }) {
  const fields: Field[] = [
    { name: "title", label: "عنوان المهمة", required: true, span: 3 },
    { name: "dueDate", label: "تاريخ الاستحقاق", type: "date" },
    { name: "priority", label: "الأولوية", type: "select", options: opt(PRIORITIES) },
    { name: "status", label: "الحالة", type: "select", options: opt(TASK_STATUSES) },
    { name: "assignee", label: "المسند إليه", type: "select", options: [{ value: "", label: "— غير محدد —" }, ...team.map((t) => ({ value: t.name, label: `${t.name} — ${t.role}` }))] },
    { name: "sector", label: "القطاع", type: "select", options: [{ value: "", label: "عام" }, ...sectorOpts] },
    { name: "description", label: "التفاصيل", type: "textarea" },
  ];
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={initial ? "تعديل المهمة" : "مهمة / متابعة جديدة"}
      icon="tasks"
      fields={fields}
      submitLabel={initial ? "حفظ" : "إضافة المهمة"}
      action={(fd) => saveTask(fd, initial?.id)}
      dangerAction={initial ? () => deleteTask(initial.id) : undefined}
      initial={{
        priority: "normal",
        status: "todo",
        sector: defaultSector ?? "",
        entityType: entityType ?? "general",
        entityId: entityId ?? "",
        ...(initial ?? {}),
      }}
    />
  );
}

/* --------------------------------- الدفعات --------------------------------- */

export function PaymentDialog({ open, onClose, contract }: Base & { contract: Contract }) {
  const fields: Field[] = [
    { name: "label", label: "وصف الدفعة", span: 2, placeholder: "مثال: دفعة إضافية — أعمال إضافية" },
    { name: "amount", label: "المبلغ", type: "number", required: true, step: "0.01", min: 0 },
    { name: "dueDate", label: "تاريخ الاستحقاق", type: "date", required: true },
    { name: "currency", label: "العملة", type: "select", options: currencyOpts },
    { name: "method", label: "وسيلة السداد", type: "select", options: [{ value: "", label: "— لاحقًا —" }, ...opt(PAYMENT_METHODS)] },
    { name: "reference", label: "المرجع / رقم الشيك" },
    { name: "paidNow", label: "مسددة الآن", type: "checkbox" },
    { name: "notes", label: "ملاحظات", type: "textarea" },
  ];
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={`إضافة دفعة — ${contract.code}`}
      subtitle={`${contract.title} · عملة العقد ${contract.currency}`}
      icon="payments"
      fields={fields}
      submitLabel="إضافة الدفعة"
      action={(fd) => addPayment(contract.id, fd)}
      initial={{ currency: contract.currency, dueDate: new Date().toISOString().slice(0, 10), method: "bank_transfer" }}
    />
  );
}

export function SettleDialog({ open, onClose, payment }: Base & { payment: ContractPayment & { clientName?: string } }) {
  const remaining = Math.max(0, n(payment.amount) - n(payment.paidAmount));
  const fields: Field[] = [
    { name: "amount", label: "المبلغ المحصَّل", type: "number", required: true, step: "0.01", min: 0, span: 2 },
    { name: "paidDate", label: "تاريخ التحصيل", type: "date", required: true },
    { name: "method", label: "وسيلة السداد", type: "select", options: opt(PAYMENT_METHODS), span: 2 },
    { name: "reference", label: "المرجع / رقم الشيك" },
    { name: "notes", label: "ملاحظات", type: "textarea" },
  ];
  const aside = () => (
    <aside className="rounded-xl border border-sand-200 bg-sand-50 p-3.5 text-[0.8rem]">
      <p className="mb-2 flex items-center gap-1.5 font-semibold text-ink-800">
        <Icon name="money" className="size-4 text-brand-500" />
        ملخص الدفعة
      </p>
      <ul className="space-y-1.5">
        <li className="flex justify-between"><span className="text-stone-muted">الوصف</span><span className="truncate font-medium">{payment.label}</span></li>
        <li className="flex justify-between"><span className="text-stone-muted">قيمة الدفعة</span><span className="tabular font-medium">{fmtMoney(payment.amount, payment.currency)}</span></li>
        <li className="flex justify-between"><span className="text-stone-muted">المحصَّل</span><span className="tabular font-medium text-brand-500">{fmtMoney(payment.paidAmount, payment.currency)}</span></li>
        <li className="flex justify-between border-t border-sand-200 pt-1.5"><span className="text-stone-muted">المتبقي</span><span className="tabular font-semibold text-copper-500">{fmtMoney(remaining, payment.currency)}</span></li>
        <li className="flex justify-between"><span className="text-stone-muted">الاستحقاق</span><span className="tabular">{fmtDate(payment.dueDate)}</span></li>
      </ul>
      <button
        type="button"
        className="btn btn-ghost btn-sm mt-3 w-full"
        onClick={() => {
          /* يُملأ الحقل تلقائيًا بالمتبقي عبر النموذج */
        }}
      >
        المتبقي {fmtMoney(remaining, payment.currency)}
      </button>
    </aside>
  );
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title="تسجيل تحصيل دفعة"
      subtitle={payment.clientName ? `${payment.clientName}` : "سداد كلي أو جزئي"}
      icon="money"
      fields={fields}
      submitLabel="تسجيل التحصيل"
      action={(fd) => settlePayment(payment.id, fd)}
      aside={aside}
      dangerAction={() => deletePayment(payment.id)}
      dangerLabel="حذف الدفعة"
      initial={{ amount: remaining, paidDate: new Date().toISOString().slice(0, 10), method: payment.method ?? "bank_transfer", reference: payment.reference ?? "" }}
    />
  );
}

export function useContractTotals(contract: Contract, payments: ContractPayment[]) {
  return useMemo(() => {
    const total = n(contract.totalValue);
    const collected = payments.reduce((s, p) => s + n(p.paidAmount), 0);
    const scheduled = payments.filter((p) => p.status !== "cancelled").reduce((s, p) => s + n(p.amount), 0);
    const outstanding = Math.max(0, scheduled - collected);
    return { total, collected, scheduled, outstanding, ratio: total > 0 ? (collected / total) * 100 : 0, currency: contract.currency, paymentStatuses: PAYMENT_STATUSES };
  }, [contract, payments]);
}
