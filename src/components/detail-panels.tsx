"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Client, Contract, ContractPayment, Task, TeamMember } from "@/db/schema";
import { deleteContract, regenerateSchedule } from "@/server/guarded-actions";
import { fmtDate, fmtMoney, n, relativeDays } from "@/lib/format";
import { PAYMENT_METHODS, labelOf, paymentStatus, sectorOf } from "@/lib/domain";
import { paymentState } from "@/lib/payments";
import { ClientDialog, ContractDialog, PaymentDialog, SettleDialog, TaskDialog } from "./dialogs";
import { InvoiceFromPayment } from "./finance-panels";
import { ContractStatusMenu, RenewButton, RevertPaymentButton, TaskToggle } from "./row-actions";
import { Icon } from "./Icon";
import { OptChip, Progress } from "./ui";
import { useToast } from "./Toast";

type ClientOpt = { id: number; name: string; sector: string };

export function ContractToolbar({
  contract,
  team,
  clients,
}: {
  contract: Contract;
  team: TeamMember[];
  clients: ClientOpt[];
}) {
  const [edit, setEdit] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const { push } = useToast();

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <ContractStatusMenu contract={contract} />
        <RenewButton contract={contract} />
        <button
          type="button"
          disabled={pending}
          className="btn btn-ghost btn-sm"
          onClick={() =>
            start(async () => {
              const r = await regenerateSchedule(contract.id);
              push(r.ok ? (r.message ?? "تم") : (r.error ?? "خطأ"), r.ok ? "ok" : "err");
              router.refresh();
            })
          }
        >
          <Icon name="refresh" className={`size-3.5 ${pending ? "animate-spin" : ""}`} />
          إعادة توليد الجدول
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => window.print()}>
          <Icon name="print" className="size-3.5" />
          طباعة ملخص العقد
        </button>
        <button type="button" className="btn btn-dark btn-sm" onClick={() => setEdit(true)}>
          <Icon name="edit" className="size-3.5" />
          تعديل العقد
        </button>
        <Link href={`/clients/${contract.clientId}`} className="btn btn-ghost btn-sm">
          <Icon name="clients" className="size-3.5" />
          ملف العميل
        </Link>
      </div>
      <ContractDialog open={edit} onClose={() => setEdit(false)} team={team} clientList={clients} initial={contract} />
    </>
  );
}

export function PaymentsPanel({ contract, payments }: { contract: Contract; payments: ContractPayment[] }) {
  const [add, setAdd] = useState(false);
  const [settle, setSettle] = useState<ContractPayment | null>(null);
  const total = n(contract.totalValue);
  const collected = payments.reduce((s, p) => s + n(p.paidAmount), 0);
  const scheduled = payments.filter((p) => p.status !== "cancelled").reduce((s, p) => s + n(p.amount), 0);
  const outstanding = Math.max(0, scheduled - collected);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <div className="card overflow-hidden">
        <header className="card-head">
          <div>
            <p className="eyebrow mb-1">الجدول المالي</p>
            <h2 className="card-title">الدفعات والتحصيل</h2>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdd(true)}>
            <Icon name="plus" className="size-3.5" />
            دفعة إضافية
          </button>
        </header>

        <div className="grid grid-cols-2 gap-3 border-b border-sand-200 p-4 lg:grid-cols-4">
          {[
            { l: "قيمة العقد", v: fmtMoney(total, contract.currency), c: "#0E1512" },
            { l: "المحصَّل", v: fmtMoney(collected, contract.currency), c: "#1F6F4A" },
            { l: "المتبقي", v: fmtMoney(outstanding, contract.currency), c: "#B4682F" },
            { l: "المجدول", v: fmtMoney(scheduled, contract.currency), c: "#2F5D8C" },
          ].map((x) => (
            <div key={x.l}>
              <p className="text-[0.7rem] text-stone-muted">{x.l}</p>
              <p className="tabular mt-0.5 text-[0.98rem] font-semibold" style={{ color: x.c }}>
                {x.v}
              </p>
            </div>
          ))}
          <div className="col-span-2 lg:col-span-4">
            <div className="mb-1 flex items-center justify-between text-[0.72rem] text-stone-muted">
              <span>نسبة التحصيل من قيمة العقد</span>
              <span className="tabular font-semibold text-ink-900">{total > 0 ? Math.round((collected / total) * 100) : 0}٪</span>
            </div>
            <Progress value={total > 0 ? (collected / total) * 100 : 0} height={8} />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse">
            <thead>
              <tr>
                {["الدفعة", "الاستحقاق", "المبلغ", "المحصَّل", "المتبقي", "الحالة", "الوسيلة / المرجع", ""].map((h) => (
                  <th key={h} className="th">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {payments.length === 0 && (
                <tr>
                  <td colSpan={8} className="td py-8 text-center text-xs text-stone-muted">
                    لا دفعات مجدولة — أضف دفعة أو أعد توليد الجدول من شريط الإجراءات.
                  </td>
                </tr>
              )}
              {payments.map((p) => {
                const st = paymentState(p);
                const late = p.dueDate < today && st.key !== "paid" && st.key !== "cancelled";
                return (
                  <tr key={p.id} className="row-hover border-b border-sand-100 last:border-0">
                    <td className="td text-[0.82rem] font-medium text-ink-800">{p.label}</td>
                    <td className="td">
                      <span className="tabular block text-[0.78rem] text-ink-800">{fmtDate(p.dueDate)}</span>
                      <span className={`mt-0.5 block text-[0.66rem] ${late ? "font-medium text-danger-500" : "text-stone-muted"}`}>{relativeDays(p.dueDate)}</span>
                    </td>
                    <td className="td tabular text-[0.82rem]">{fmtMoney(p.amount, p.currency)}</td>
                    <td className="td tabular text-[0.82rem] font-semibold text-brand-500">{fmtMoney(p.paidAmount, p.currency)}</td>
                    <td className="td tabular text-[0.82rem] text-copper-500">{st.remaining > 0 ? fmtMoney(st.remaining, p.currency) : "—"}</td>
                    <td className="td">
                      <OptChip opt={paymentStatus(st.key)} />
                    </td>
                    <td className="td text-[0.72rem] text-stone-muted">
                      {p.method ? labelOf(PAYMENT_METHODS, p.method) : "—"}
                      {p.reference && <span className="tabular block text-[0.66rem]">{p.reference}</span>}
                    </td>
                    <td className="td">
                      <div className="flex items-center justify-end gap-1">
                        {st.key === "paid" ? (
                          <RevertPaymentButton paymentId={p.id} />
                        ) : st.key !== "cancelled" ? (
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => setSettle(p)}>
                            <Icon name="money" className="size-3.5" />
                            تحصيل
                          </button>
                        ) : null}
                        <InvoiceFromPayment paymentId={p.id} label="فاتورة" disabled={st.key === "cancelled"} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <PaymentDialog open={add} onClose={() => setAdd(false)} contract={contract} />
      {settle && <SettleDialog open={!!settle} onClose={() => setSettle(null)} payment={settle} />}
    </>
  );
}

export function ContractDelete({ contract }: { contract: Contract }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const { push } = useToast();
  return (
    <button
      type="button"
      disabled={pending}
      className="btn btn-danger btn-sm"
      onClick={() =>
        start(async () => {
          const r = await deleteContract(contract.id);
          push(r.ok ? (r.message ?? "تم الحذف") : (r.error ?? "خطأ"), r.ok ? "ok" : "err");
          if (r.ok) router.push("/contracts");
        })
      }
    >
      <Icon name="trash" className="size-3.5" />
      حذف العقد
    </button>
  );
}

export function ContractTasks({ contract, team, tasks }: { contract: Contract; team: TeamMember[]; tasks: Task[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="card">
        <header className="card-head">
          <div>
            <p className="eyebrow mb-1">المتابعة</p>
            <h2 className="card-title">مهام مرتبطة بالعقد</h2>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>
            <Icon name="plus" className="size-3.5" />
            مهمة
          </button>
        </header>
        <ul className="divide-y divide-sand-100">
          {tasks.length === 0 && <li className="px-4 py-6 text-center text-xs text-stone-muted">لا مهام مرتبطة بهذا العقد.</li>}
          {tasks.map((t) => (
            <li key={t.id} className="flex items-start gap-2.5 px-4 py-2.5">
              <TaskToggle task={t} compact />
              <div className="min-w-0 flex-1">
                <p className={`truncate text-[0.8rem] ${t.status === "done" ? "text-stone-muted line-through" : "text-ink-800"}`}>{t.title}</p>
                <p className="mt-0.5 text-[0.68rem] text-stone-muted">
                  {t.assignee ?? "غير مسند"} · {t.dueDate ? `${fmtDate(t.dueDate)} (${relativeDays(t.dueDate)})` : "بدون تاريخ"}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <TaskDialog open={open} onClose={() => setOpen(false)} team={team} entityType="contract" entityId={contract.id} defaultSector={contract.sector} />
    </>
  );
}

export function EntityTasks({
  entityType,
  entityId,
  team,
  tasks,
  defaultSector,
  title = "المهام والمتابعة",
}: {
  entityType: string;
  entityId: number;
  team: TeamMember[];
  tasks: Task[];
  defaultSector?: string;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="card">
        <header className="card-head">
          <div>
            <p className="eyebrow mb-1">التنفيذ</p>
            <h2 className="card-title">{title}</h2>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>
            <Icon name="plus" className="size-3.5" />
            مهمة
          </button>
        </header>
        <ul className="divide-y divide-sand-100">
          {tasks.length === 0 && <li className="px-4 py-6 text-center text-xs text-stone-muted">لا مهام مرتبطة — أضف أول مهمة متابعة.</li>}
          {tasks.map((t) => (
            <li key={t.id} className="flex items-start gap-2.5 px-4 py-2.5">
              <TaskToggle task={t} compact />
              <div className="min-w-0 flex-1">
                <p className={`truncate text-[0.8rem] ${t.status === "done" ? "text-stone-muted line-through" : "text-ink-800"}`}>{t.title}</p>
                <p className="mt-0.5 text-[0.68rem] text-stone-muted">
                  {t.assignee ?? "غير مسند"} · {t.dueDate ? relativeDays(t.dueDate) : "بدون تاريخ"}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <TaskDialog open={open} onClose={() => setOpen(false)} team={team} entityType={entityType} entityId={entityId} defaultSector={defaultSector} />
    </>
  );
}

export function ClientToolbar({ client, team, clients }: { client: Client; team: TeamMember[]; clients: ClientOpt[] }) {
  const [edit, setEdit] = useState(false);
  const [nc, setNc] = useState(false);
  const meta = sectorOf(client.sector);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {client.whatsapp && (
          <a href={`https://wa.me/${client.whatsapp.replace(/[^\d]/g, "")}`} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm">
            <Icon name="whatsapp" className="size-3.5" />
            واتساب
          </a>
        )}
        {client.phone && (
          <a href={`tel:${client.phone.replace(/\s/g, "")}`} className="btn btn-ghost btn-sm">
            <Icon name="phone" className="size-3.5" />
            اتصال
          </a>
        )}
        {client.email && (
          <a href={`mailto:${client.email}`} className="btn btn-ghost btn-sm">
            <Icon name="mail" className="size-3.5" />
            بريد
          </a>
        )}
        <button type="button" className="btn btn-dark btn-sm" onClick={() => setNc(true)}>
          <Icon name="plus" className="size-3.5" />
          تعاقد جديد
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEdit(true)}>
          <Icon name="edit" className="size-3.5" />
          تعديل البيانات
        </button>
        <span className="chip" style={{ background: meta.tint, color: meta.color }}>
          <Icon name="layers" className="size-3" />
          {meta.brand}
        </span>
      </div>
      <ClientDialog open={edit} onClose={() => setEdit(false)} team={team} initial={client} />
      <ContractDialog open={nc} onClose={() => setNc(false)} team={team} clientList={clients} initial={undefined} defaultSector={client.sector} defaultClientId={client.id} />
    </>
  );
}


