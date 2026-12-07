"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Backup, Contract, ExchangeRate, Invoice, Notification } from "@/db/schema";
import {
  clearErrorLogs,
  clearNotifications,
  createBackup,
  createInvoiceFromPayment,
  createManualInvoice,
  dedupeNotifications,
  deleteBackup,
  deleteInvoice,
  markNotification,
  runNotifications,
  saveRate,
  setInvoiceStatus,
  submitLegalReview,
} from "@/server/ops-actions";
import { CURRENCIES, SECTORS } from "@/lib/domain";
import { checksFor, legalStatus } from "@/lib/compliance";
import { fmtDate, fmtMoney, fmtShortDate, n } from "@/lib/format";
import { fmtEgp, toEGP } from "@/lib/money";
import { useToast } from "./Toast";
import { Icon } from "./Icon";
import { Card, Chip, Empty, OptChip, Progress } from "./ui";
import { FormDialog, type Field } from "./FormDialog";
import { RestoreButton } from "./RestoreDialog";

function useRun() {
  const [pending, start] = useTransition();
  const router = useRouter();
  const { push } = useToast();
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    start(async () => {
      const r = await fn();
      push(r.ok ? (r.message ?? "تم") : (r.error ?? "حدث خطأ"), r.ok ? "ok" : "err");
      router.refresh();
    });
  return { pending, run };
}

// حالات الفواتير والإشعارات معرّفة في "@/lib/domain" لتكون صالحة للخادم والعميل معًا
import { INVOICE_STATUSES, invoiceStatus, notificationStatus } from "@/lib/domain";
export { INVOICE_STATUSES, invoiceStatus, notificationStatus };

/* ============================== المراجعة القانونية ============================== */

export function LegalReviewPanel({ contract, canReview }: { contract: Contract; canReview: boolean }) {
  const items = checksFor(contract.sector);
  const done = contract.compliance.split(",").map((x) => x.trim()).filter(Boolean);
  const [notes, setNotes] = useState(contract.legalNotes ?? "");
  const [checked, setChecked] = useState<string[]>(done);
  const [status, setStatus] = useState(contract.legalStatus);
  const { pending, run } = useRun();
  const st = legalStatus(status);
  const ratio = items.length ? Math.round((checked.length / items.length) * 100) : 0;

  const submit = () => {
    const fd = new FormData();
    fd.append("legalStatus", status);
    fd.append("legalNotes", notes);
    for (const id of checked) fd.append(`check_${id}`, "on");
    run(() => submitLegalReview(contract.id, fd));
  };

  return (
    <Card
      eyebrow="الامتثال"
      title="المراجعة القانونية للعقد"
      subtitle={`${items.length} بندًا · ${contract.sector === "petroleum" ? "يشمل تراخيص الهيئة والسلامة" : contract.sector === "automotive" ? "يشمل التأمين والرخص" : contract.sector === "real_estate" ? "يشمل سند الملكية والإيجار" : "يشمل الشهادات وسلسلة التبريد"}`}
      action={<OptChip opt={st} />}
    >
      <div className="mb-3">
        <div className="mb-1 flex items-center justify-between text-[0.72rem] text-stone-muted">
          <span>اكتمال القائمة</span>
          <span className="tabular font-semibold text-ink-900">
            {checked.length}/{items.length} · {ratio}٪
          </span>
        </div>
        <Progress value={ratio} color={ratio === 100 ? "#1F6F4A" : "#A9761B"} height={7} />
      </div>

      <ul className="grid max-h-[300px] gap-1.5 overflow-y-auto pl-1 sm:grid-cols-2">
        {items.map((it) => {
          const on = checked.includes(it.id);
          return (
            <li key={it.id}>
              <label
                className={`flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2 transition ${
                  on ? "border-brand-300 bg-brand-50/60" : "border-sand-200 bg-white hover:border-sand-300"
                } ${canReview ? "" : "pointer-events-none opacity-70"}`}
              >
                <input
                  type="checkbox"
                  className="mt-0.5 size-3.5 shrink-0 accent-[#1F6F4A]"
                  checked={on}
                  onChange={() => setChecked((c) => (on ? c.filter((x) => x !== it.id) : [...c, it.id]))}
                />
                <span className="min-w-0">
                  <span className="block text-[0.76rem] font-medium leading-snug text-ink-800">{it.ar}</span>
                  <span className="mt-0.5 block text-[0.66rem] leading-relaxed text-stone-muted">{it.hint}</span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-[1fr_190px]">
        <div>
          <label className="label" htmlFor="legal-notes">
            ملاحظات المراجع القانوني
          </label>
          <textarea
            id="legal-notes"
            className="input min-h-[70px] resize-y text-[0.8rem] leading-relaxed"
            disabled={!canReview}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="تحفظات، تعديلات مطلوبة، مراجع قانونية…"
          />
        </div>
        <div>
          <label className="label" htmlFor="legal-status">
            قرار المراجعة
          </label>
          <select id="legal-status" className="input" disabled={!canReview} value={status} onChange={(e) => setStatus(e.target.value)}>
            {[
              { id: "pending_review", ar: "بانتظار المراجعة" },
              { id: "approved", ar: "معتمد قانونيًا" },
              { id: "needs_revision", ar: "يحتاج تعديل" },
              { id: "not_required", ar: "لا يلزم مراجعة" },
            ].map((s) => (
              <option key={s.id} value={s.id}>
                {s.ar}
              </option>
            ))}
          </select>
          {canReview && (
            <button type="button" className="btn btn-primary btn-sm mt-2 w-full" disabled={pending} onClick={submit}>
              {pending ? <Icon name="refresh" className="size-3.5 animate-spin" /> : <Icon name="check" className="size-3.5" />}
              حفظ المراجعة
            </button>
          )}
        </div>
      </div>

      <p className="mt-2.5 text-[0.68rem] text-stone-muted">
        {contract.reviewedBy ? `آخر مراجعة: ${contract.reviewedBy} — ${fmtShortDate(contract.reviewedAt)}` : "لم تُسجَّل مراجعة بعد"} · لا يُقبل «معتمد قانونيًا» قبل استكمال كل البنود.
      </p>
    </Card>
  );
}

/* ================================== الفواتير ================================== */

export function InvoiceActions({ invoice, canEdit, canDelete }: { invoice: Invoice; canEdit: boolean; canDelete: boolean }) {
  const { pending, run } = useRun();
  return (
    <div className="flex items-center justify-end gap-1">
      {canEdit &&
        INVOICE_STATUSES.filter((s) => s.id !== invoice.status).map((s) => (
          <button key={s.id} type="button" disabled={pending} className="btn btn-quiet btn-sm" onClick={() => run(() => setInvoiceStatus(invoice.id, s.id))}>
            <span className="size-1.5 rounded-full" style={{ background: s.color }} />
            {s.ar}
          </button>
        ))}
      {canDelete && (
        <button type="button" disabled={pending} className="btn btn-quiet btn-sm size-7 p-0" title="حذف الفاتورة" onClick={() => run(() => deleteInvoice(invoice.id))}>
          <Icon name="trash" className="size-3.5 text-danger-500" />
        </button>
      )}
    </div>
  );
}

export function InvoiceFromPayment({ paymentId, label, disabled }: { paymentId: number; label: string; disabled?: boolean }) {
  const { pending, run } = useRun();
  return (
    <button type="button" disabled={pending || disabled} className="btn btn-ghost btn-sm" onClick={() => run(() => createInvoiceFromPayment(paymentId))}>
      <Icon name="print" className="size-3.5" />
      {label}
    </button>
  );
}

export function ManualInvoiceButton({ contracts }: { contracts: { id: number; code: string; title: string; currency: string }[] }) {
  const [open, setOpen] = useState(false);
  const fields: Field[] = [
    { name: "contractId", label: "العقد", type: "select", required: true, span: 2, options: contracts.map((c) => ({ value: String(c.id), label: `${c.code} — ${c.title}` })) },
    { name: "number", label: "رقم الفاتورة", placeholder: "يُولَّد تلقائيًا" },
    { name: "subtotal", label: "القيمة قبل الضريبة", type: "number", step: "0.01", min: 0, required: true },
    { name: "vatRate", label: "نسبة الضريبة ٪", type: "number", step: "0.01", min: 0 },
    { name: "currency", label: "العملة", type: "select", options: CURRENCIES.map((c) => ({ value: c.id, label: c.id })) },
    { name: "issueDate", label: "تاريخ الإصدار", type: "date" },
    { name: "dueDate", label: "تاريخ الاستحقاق", type: "date" },
    { name: "status", label: "الحالة", type: "select", options: INVOICE_STATUSES.map((s) => ({ value: s.id, label: s.ar })) },
    { name: "notes", label: "بيان الفاتورة", type: "textarea" },
  ];
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpen(true)}>
        <Icon name="plus" className="size-3.5" />
        فاتورة جديدة
      </button>
      <FormDialog
        open={open}
        onClose={() => setOpen(false)}
        title="فاتورة ضريبية جديدة"
        subtitle="تُحتسب ضريبة القيمة المضافة تلقائيًا وفق نسبة الإعدادات"
        icon="print"
        fields={fields}
        submitLabel="إصدار الفاتورة"
        action={(fd) => createManualInvoice(fd)}
        initial={{ vatRate: 14, currency: "EGP", issueDate: today, dueDate: today, status: "issued" }}
      />
    </>
  );
}

/* ================================ أسعار الصرف ================================ */

export function RatesPanel({ rates, canEdit }: { rates: ExchangeRate[]; canEdit: boolean }) {
  const { pending, run } = useRun();
  const [currency, setCurrency] = useState("USD");
  const [rate, setRate] = useState("");
  const known = CURRENCIES.filter((c) => c.id !== "EGP");
  return (
    <Card eyebrow="التوحيد المالي" title="أسعار الصرف مقابل الجنيه" subtitle="تُستخدم لتوحيد قيم العقود والتحصيل عبر العملات في التقارير">
      <ul className="mb-3 grid gap-2 sm:grid-cols-3">
        {known.map((c) => {
          const saved = rates.find((r) => r.currency === c.id);
          return (
            <li key={c.id} className="rounded-xl border border-sand-200 px-3 py-2.5">
              <p className="text-[0.7rem] text-stone-muted">{c.ar}</p>
              <p className="tabular mt-0.5 text-[0.95rem] font-semibold text-ink-900">
                {saved ? n(saved.rateToEgp).toFixed(2) : "—"} <span className="text-[0.7rem] font-normal text-stone-muted">ج.م</span>
              </p>
              <p className="mt-0.5 text-[0.64rem] text-stone-muted">{saved ? `${saved.source} · ${fmtShortDate(saved.updatedAt)}` : "غير محفوظ (يُستخدم التقديري)"}</p>
            </li>
          );
        })}
      </ul>
      {canEdit && (
        <div className="flex flex-wrap items-end gap-2 border-t border-sand-200 pt-3">
          <div>
            <label className="label" htmlFor="rate-cur">
              العملة
            </label>
            <select id="rate-cur" className="input min-w-[130px]" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {known.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id} — {c.ar}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="rate-val">
              السعر مقابل الجنيه
            </label>
            <input id="rate-val" type="number" step="0.0001" min={0} className="input min-w-[140px]" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="48.50" />
          </div>
          <button
            type="button"
            disabled={pending || !rate}
            className="btn btn-dark btn-sm"
            onClick={() => {
              const fd = new FormData();
              fd.append("currency", currency);
              fd.append("rate", rate);
              fd.append("source", "يدوي");
              run(() => saveRate(fd));
            }}
          >
            <Icon name="check" className="size-3.5" />
            حفظ السعر
          </button>
        </div>
      )}
    </Card>
  );
}

/* ================================= الإشعارات ================================= */

const NOTIF_STATUS: Record<string, { ar: string; color: string; tint: string }> = {
  queued: { ar: "في الطابور", color: "#2F5D8C", tint: "#E7EEF6" },
  sent: { ar: "أُرسل", color: "#1F6F4A", tint: "#E3F1E9" },
  manual: { ar: "إرسال يدوي", color: "#A9761B", tint: "#FBF1DC" },
  failed: { ar: "فشل", color: "#9C2F2F", tint: "#F8E7E7" },
};

export function NotificationsControls({ canRun, canClear, duplicates = 0 }: { canRun: boolean; canClear: boolean; duplicates?: number }) {
  const { pending, run } = useRun();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {canRun && (
        <button type="button" className="btn btn-primary btn-sm" disabled={pending} onClick={() => run(runNotifications)}>
          {pending ? <Icon name="refresh" className="size-3.5 animate-spin" /> : <Icon name="spark" className="size-3.5" />}
          توليد إشعارات الاستحقاق والتجديد
        </button>
      )}
      {canClear && duplicates > 0 && (
        <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => run(dedupeNotifications)}>
          <Icon name="layers" className="size-3.5" />
          إزالة {duplicates} مكررة
        </button>
      )}
      {canClear && (
        <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => run(() => clearNotifications("sent"))}>
          <Icon name="trash" className="size-3.5" />
          مسح المُرسَل
        </button>
      )}
    </div>
  );
}

export function NotificationRow({ item, canEdit }: { item: Notification; canEdit: boolean }) {
  const { pending, run } = useRun();
  const st = NOTIF_STATUS[item.status] ?? NOTIF_STATUS.queued!;
  return (
    <li className="flex flex-wrap items-start gap-3 border-b border-sand-100 px-4 py-3 last:border-0">
      <span
        className="grid size-9 shrink-0 place-items-center rounded-[10px]"
        style={{ background: item.channel === "whatsapp" ? "#E3F1E9" : "#E7EEF6", color: item.channel === "whatsapp" ? "#1F6F4A" : "#2F5D8C" }}
      >
        <Icon name={item.channel === "whatsapp" ? "whatsapp" : "mail"} className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[0.83rem] font-semibold text-ink-900">{item.title}</p>
        <p className="mt-0.5 line-clamp-2 whitespace-pre-line text-[0.72rem] leading-relaxed text-stone-muted">{item.body}</p>
        <p className="tabular mt-1 text-[0.66rem] text-stone-muted">
          إلى {item.recipient} · جُهّز {fmtShortDate(item.scheduledAt)}
          {item.sentAt ? ` · أُرسل ${fmtShortDate(item.sentAt)}` : ""}
          {item.error ? ` · ${item.error}` : ""}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        <Chip color={st.color} tint={st.tint}>
          {st.ar}
        </Chip>
        <div className="flex items-center gap-1">
          {item.deepLink && (
            <a href={item.deepLink} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">
              <Icon name={item.channel === "whatsapp" ? "whatsapp" : "mail"} className="size-3.5" />
              إرسال يدوي
            </a>
          )}
          {item.entityType === "contract" && item.entityId && (
            <Link href={`/contracts/${item.entityId}`} className="btn btn-quiet btn-sm size-7 p-0" title="فتح العقد">
              <Icon name="contract" className="size-3.5" />
            </Link>
          )}
          {canEdit && item.status !== "sent" && (
            <button type="button" disabled={pending} className="btn btn-quiet btn-sm" onClick={() => run(() => markNotification(item.id, "sent"))}>
              <Icon name="check" className="size-3.5" />
              تم الإرسال
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

/* ============================== النسخ الاحتياطي ============================== */

export function BackupPanel({ rows, storageLabel, canManage }: { rows: Backup[]; storageLabel: string; canManage: boolean }) {
  const { pending, run } = useRun();
  return (
    <Card
      eyebrow="استمرارية العمل"
      title="النسخ الاحتياطي"
      subtitle={storageLabel}
      pad={false}
      action={
        canManage && (
          <div className="flex items-center gap-2">
            <RestoreButton rows={rows} />
            <button type="button" className="btn btn-primary btn-sm" disabled={pending} onClick={() => run(createBackup)}>
              {pending ? <Icon name="refresh" className="size-3.5 animate-spin" /> : <Icon name="download" className="size-3.5" />}
              إنشاء نسخة الآن
            </button>
          </div>
        )
      }
    >
      {rows.length === 0 ? (
        <Empty title="لا نسخ بعد" hint="تُؤخذ نسخة كاملة (JSON) تلقائيًا كل 24 ساعة، ويمكنك إنشاء نسخة يدوية في أي وقت واستعادتها من هنا." icon="download" />
      ) : (
        <ul className="divide-y divide-sand-100">
          {rows.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-brand-50 text-brand-500">
                <Icon name="layers" className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-mono text-[0.78rem] text-ink-900">{b.name}</p>
                <p className="tabular mt-0.5 text-[0.68rem] text-stone-muted">
                  {b.rows} سجلًا · {b.tables} جداول · {(b.size / 1024).toFixed(0)} ك.ب · {b.storage === "s3" ? "S3" : "قرص محلي"} · {fmtDate(b.createdAt)}
                </p>
              </div>
              <a href={`/api/backups/${b.id}`} className="btn btn-ghost btn-sm">
                <Icon name="download" className="size-3.5" />
                تنزيل
              </a>
              {canManage && (
                <button type="button" disabled={pending} className="btn btn-quiet btn-sm size-7 p-0" title="حذف النسخة" onClick={() => run(() => deleteBackup(b.id))}>
                  <Icon name="trash" className="size-3.5 text-danger-500" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* ============================== الفحوصات والأخطاء ============================== */

export function SelfTestPanel() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; passed: number; failed: number; total: number; cases: { group: string; name: string; ok: boolean; detail?: string }[] } | null>(null);
  const { push } = useToast();

  const runTests = () =>
    start(async () => {
      try {
        const r = await fetch("/api/selftest");
        const data = await r.json();
        setResult(data);
        push(`${data.passed}/${data.total} فحصًا ناجحًا${data.failed ? ` — ${data.failed} فشل` : ""}`, data.failed ? "err" : "ok");
      } catch {
        push("تعذّر تشغيل الفحوصات", "err");
      }
    });

  return (
    <Card
      eyebrow="الجودة"
      title="الفحوصات الآلية للمنظومة"
      subtitle="قواعد الجداول المالية، الضرائب، العملات، الصلاحيات، الأمان، والاتصال بقاعدة البيانات"
      action={
        <button type="button" className="btn btn-dark btn-sm" disabled={pending} onClick={runTests}>
          {pending ? <Icon name="refresh" className="size-3.5 animate-spin" /> : <Icon name="check" className="size-3.5" />}
          تشغيل الفحوصات
        </button>
      }
      pad={false}
    >
      {!result ? (
        <Empty title="لم تُشغَّل الفحوصات بعد" hint="اضغط «تشغيل الفحوصات» للتأكد من سلامة قواعد الحساب والصلاحيات قبل الاعتماد." icon="spark" />
      ) : (
        <div>
          <div className="flex flex-wrap items-center gap-3 border-b border-sand-200 px-4 py-3">
            <span className={`chip ${result.ok ? "bg-brand-50 text-brand-500" : "bg-danger-100 text-danger-500"}`}>
              <Icon name={result.ok ? "check" : "alert"} className="size-3" />
              {result.ok ? "كل الفحوصات ناجحة" : `${result.failed} فحصًا فاشلًا`}
            </span>
            <span className="tabular text-[0.72rem] text-stone-muted">
              {result.passed}/{result.total} · {fmtShortDate(new Date())}
            </span>
          </div>
          <ul className="max-h-[280px] divide-y divide-sand-100 overflow-y-auto">
            {result.cases.map((c, i) => (
              <li key={i} className="flex items-center gap-2.5 px-4 py-2">
                <span className={`grid size-5 shrink-0 place-items-center rounded-full ${c.ok ? "bg-brand-50 text-brand-500" : "bg-danger-100 text-danger-500"}`}>
                  <Icon name={c.ok ? "check" : "x"} className="size-3" strokeWidth={2.4} />
                </span>
                <span className="min-w-0 flex-1 truncate text-[0.78rem] text-ink-800">{c.name}</span>
                <span className="shrink-0 text-[0.66rem] text-stone-muted">{c.group}</span>
                {c.detail && <span className="max-w-[180px] shrink-0 truncate font-mono text-[0.64rem] text-danger-500">{c.detail}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

export function ErrorLogPanel({ rows, canClear }: { rows: { id: number; message: string; path: string | null; actor: string | null; createdAt: Date }[]; canClear: boolean }) {
  const { pending, run } = useRun();
  return (
    <Card
      eyebrow="المراقبة"
      title="سجل الأخطاء"
      subtitle="الأخطاء الظاهرة للمستخدمين والمسجّلة تلقائيًا من حدود الأخطاء"
      pad={false}
      action={
        canClear &&
        rows.length > 0 && (
          <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => run(clearErrorLogs)}>
            <Icon name="trash" className="size-3.5" />
            مسح السجل
          </button>
        )
      }
    >
      {rows.length === 0 ? (
        <Empty title="لا أخطاء مسجّلة" hint="يعمل النظام دون أخطاء ظاهرة — وهذا هو المطلوب." icon="check" />
      ) : (
        <ul className="max-h-[260px] divide-y divide-sand-100 overflow-y-auto">
          {rows.map((e) => (
            <li key={e.id} className="px-4 py-2.5">
              <p className="truncate font-mono text-[0.74rem] text-danger-500">{e.message}</p>
              <p className="tabular mt-0.5 text-[0.66rem] text-stone-muted">
                {e.path ?? "—"} · {e.actor ?? "—"} · {fmtDate(e.createdAt)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function EgpSummary({ rows, rates }: { rows: Invoice[]; rates: Record<string, number> }) {
  const totalEgp = rows.filter((r) => r.status !== "void").reduce((s, r) => s + toEGP(r.total, r.currency, rates), 0);
  const vatEgp = rows.filter((r) => r.status !== "void").reduce((s, r) => s + toEGP(r.vatAmount, r.currency, rates), 0);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="chip bg-brand-50 text-brand-500">
        <Icon name="money" className="size-3" />
        الإجمالي الموحّد {fmtEgp(totalEgp)}
      </span>
      <span className="chip bg-white text-stone-muted">
        <Icon name="layers" className="size-3" />
        ضريبة القيمة المضافة {fmtEgp(vatEgp)}
      </span>
      <span className="chip bg-white text-stone-muted">
        <Icon name="refresh" className="size-3" />
        الأسعار: {Object.keys(rates)
          .filter((k) => k !== "EGP")
          .map((k) => `${k}=${rates[k]}`)
          .join(" · ")}
      </span>
    </div>
  );
}

export const SECTOR_OPTIONS = SECTORS;
