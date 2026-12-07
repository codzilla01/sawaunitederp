"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { CatalogItem, ContractPayment, Lead, Task, TeamMember } from "@/db/schema";
import type { LeadRow, PaymentRow } from "@/lib/data";
import { isOverdue, paymentState } from "@/lib/payments";
import {
  ITEM_STATUSES,
  LEAD_SOURCES,
  LEAD_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PRIORITIES,
  TASK_STATUSES,
  categoryLabel,
  itemStatus,
  labelOf,
  leadStatus,
  paymentStatus,
  priorityOpt,
  sectorOf,
  taskStatus,
} from "@/lib/domain";
import { fmtCompact, fmtDate, fmtMoney, fmtShortDate, n, relativeDays } from "@/lib/format";
import { Icon, type IconName } from "./Icon";
import { Card, Chip, Empty, OptChip, Progress, SectorTag, sectorIcon } from "./ui";
import { ItemDialog, LeadDialog, PaymentDialog, SettleDialog, TaskDialog } from "./dialogs";
import { LeadStageMenu, RevertPaymentButton, TaskToggle } from "./row-actions";

/* ================================= الدفعات ================================= */

export function PaymentsTable({ rows, currencyNote }: { rows: PaymentRow[]; currencyNote?: string }) {
  const [settle, setSettle] = useState<PaymentRow | null>(null);
  const today = new Date().toISOString().slice(0, 10);

  if (rows.length === 0) return <Empty title="لا دفعات مطابقة" hint="عدّل عوامل التصفية أو أضف دفعات من صفحة العقد." icon="payments" />;

  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] border-collapse">
          <thead>
            <tr>
              {["العقد / العميل", "الدفعة", "الاستحقاق", "المبلغ", "المحصَّل", "المتبقي", "الحالة", "الوسيلة", "إجراء"].map((h) => (
                <th key={h} className="th">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const st = paymentState(p);
              const late = p.dueDate < today && st.key !== "paid" && st.key !== "cancelled";
              const meta = sectorOf(p.sector);
              return (
                <tr key={p.id} className="row-hover border-b border-sand-100 last:border-0">
                  <td className="td">
                    <div className="flex items-center gap-2.5">
                      <span className="grid size-8 shrink-0 place-items-center rounded-[9px]" style={{ background: meta.tint, color: meta.color }}>
                        <Icon name={sectorIcon(p.sector)} className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <Link href={`/contracts/${p.contractId}`} className="block max-w-[220px] truncate text-[0.83rem] font-semibold text-ink-900 hover:text-brand-500">
                          {p.clientName}
                        </Link>
                        <span className="tabular mt-0.5 block text-[0.68rem] text-stone-muted">
                          {p.contractCode} · {p.contractTitle}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="td text-[0.8rem] text-ink-800">{p.label}</td>
                  <td className="td">
                    <span className="tabular block text-[0.78rem] text-ink-800">{fmtShortDate(p.dueDate)}</span>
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
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {settle && <SettleDialog open onClose={() => setSettle(null)} payment={settle} />}
      {currencyNote && <p className="border-t border-sand-100 px-4 py-2.5 text-[0.72rem] text-stone-muted">{currencyNote}</p>}
    </>
  );
}

/* ================================== الفرص ================================== */

export function LeadBoard({ rows, team }: { rows: LeadRow[]; team: TeamMember[] }) {
  const [editing, setEditing] = useState<Lead | null>(null);
  const [adding, setAdding] = useState(false);

  const groups = useMemo(
    () =>
      LEAD_STATUSES.map((s) => ({
        ...s,
        items: rows.filter((r) => r.status === s.id),
      })),
    [rows],
  );

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[0.75rem] text-stone-muted">
          {rows.length} طلبًا · حدّث مرحلة أي طلب من قائمته لتحويله إلى عميل أو عقد مسودة
        </p>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>
          <Icon name="plus" className="size-3.5" />
          طلب جديد
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        {groups.map((g) => {
          const value = g.items.reduce((s, l) => s + n(l.estimatedValue), 0);
          return (
            <div key={g.id} className="flex min-w-0 flex-col rounded-xl border border-sand-200 bg-white/70">
              <div className="flex items-center justify-between gap-2 border-b border-sand-200 px-3 py-2.5">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="size-2 shrink-0 rounded-full" style={{ background: g.color }} />
                  <span className="truncate text-[0.78rem] font-semibold text-ink-900">{g.ar}</span>
                </span>
                <span className="tabular chip bg-sand-100 text-stone-muted">{g.items.length}</span>
              </div>
              {value > 0 && (
                <p className="tabular border-b border-sand-100 px-3 py-1.5 text-[0.68rem] text-stone-muted">قيمة تقديرية {fmtCompact(value)}</p>
              )}
              <ul className="flex min-h-[80px] flex-col gap-2 p-2">
                {g.items.length === 0 && <li className="rounded-lg border border-dashed border-sand-300 px-2 py-4 text-center text-[0.68rem] text-sand-400">فارغ</li>}
                {g.items.map((l) => {
                  const meta = sectorOf(l.sector);
                  const stale = Date.now() - l.createdAt.getTime() > 3 * 86_400_000 && !["won", "lost"].includes(l.status);
                  return (
                    <li key={l.id} className="animate-rise rounded-xl border border-sand-200 bg-white p-2.5 shadow-[0_1px_2px_rgba(14,21,18,0.04)] transition hover:shadow-[0_8px_20px_rgba(14,21,18,0.08)]">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-[0.8rem] font-semibold text-ink-900">{l.company || l.name}</p>
                          <p className="mt-0.5 truncate text-[0.68rem] text-stone-muted">{l.name}</p>
                        </div>
                        <span className="grid size-7 shrink-0 place-items-center rounded-lg" style={{ background: meta.tint, color: meta.color }}>
                          <Icon name={sectorIcon(l.sector)} className="size-3.5" />
                        </span>
                      </div>
                      {l.message && <p className="mt-2 line-clamp-2 text-[0.7rem] leading-relaxed text-stone-muted">{l.message}</p>}
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <Chip color="#6F6A5E" tint="#EFEDE6" dot={false}>
                          {labelOf(LEAD_SOURCES, l.source)}
                        </Chip>
                        {n(l.estimatedValue) > 0 && (
                          <span className="tabular chip bg-brand-50 text-brand-500">{fmtCompact(l.estimatedValue, l.currency)}</span>
                        )}
                        {stale && (
                          <span className="chip bg-warn-100 text-warn-500">
                            <Icon name="clock" className="size-3" />
                            بانتظار المتابعة
                          </span>
                        )}
                      </div>
                      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-sand-100 pt-2">
                        <span className="truncate text-[0.66rem] text-stone-muted">{l.ownerName ?? "غير مسند"} · {relativeDays(l.createdAt)}</span>
                        <span className="flex shrink-0 items-center gap-1">
                          <button type="button" className="btn btn-quiet btn-sm size-7 p-0" onClick={() => setEditing(l)} title="تعديل">
                            <Icon name="edit" className="size-3.5" />
                          </button>
                          <LeadStageMenu lead={l} />
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>

      <LeadDialog open={adding} onClose={() => setAdding(false)} team={team} />
      {editing && <LeadDialog open onClose={() => setEditing(null)} team={team} initial={editing} />}
    </>
  );
}

/* ================================= الكتالوج ================================= */

export function CatalogGrid({ rows, defaultSector, total }: { rows: CatalogItem[]; defaultSector?: string; total?: number }) {
  const [editing, setEditing] = useState<CatalogItem | null>(null);
  const [adding, setAdding] = useState(false);
  const [cat, setCat] = useState("all");

  const filtered = cat === "all" ? rows : rows.filter((r) => r.category === cat);
  const cats = Array.from(new Set(rows.map((r) => r.category)));
  const totalValue = rows.reduce((s, r) => s + n(r.price) * Math.max(1, r.quantity || 0), 0);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCat("all")}
            className={`btn btn-sm ${cat === "all" ? "btn-dark" : "btn-ghost"}`}
          >
            الكل ({rows.length})
          </button>
          {cats.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCat(c)}
              className={`btn btn-sm ${cat === c ? "btn-dark" : "btn-ghost"}`}
            >
              {categoryLabel(defaultSector === "all" ? rows[0]?.sector : defaultSector, c)} ({rows.filter((r) => r.category === c).length})
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="chip bg-white text-stone-muted">قيمة تقديرية للمخزون {fmtCompact(totalValue)}</span>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>
            <Icon name="plus" className="size-3.5" />
            بند جديد
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <Empty title="لا بنود مطابقة" hint="أضف بندًا جديدًا أو غيّر القطاع من الشريط العلوي." icon="box" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {filtered.map((it) => {
            const meta = sectorOf(it.sector);
            const status = itemStatus(it.status);
            const icon: IconName = it.category === "vehicle" ? "car" : it.category === "property" ? "building" : it.category === "fuel" ? "fuel" : it.category === "brand" ? "spark" : "box";
            const margin = n(it.price) > 0 && n(it.cost) > 0 ? Math.round(((n(it.price) - n(it.cost)) / n(it.price)) * 100) : null;
            return (
              <article key={it.id} className="card group relative flex flex-col overflow-hidden p-4 transition hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(14,21,18,0.09)]">
                <span className="absolute inset-x-0 top-0 h-[3px]" style={{ background: meta.color }} />
                <header className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl" style={{ background: meta.tint, color: meta.color }}>
                    <Icon name={icon} className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-[0.87rem] font-semibold text-ink-900">{it.name}</h3>
                    <p className="tabular mt-0.5 truncate text-[0.68rem] text-stone-muted">
                      {it.code || "بدون كود"}
                      {it.brand ? ` · ${it.brand}` : ""}
                    </p>
                  </div>
                  <button type="button" className="btn btn-quiet btn-sm size-7 p-0 opacity-0 transition group-hover:opacity-100" onClick={() => setEditing(it)} title="تعديل">
                    <Icon name="edit" className="size-3.5" />
                  </button>
                </header>

                {it.specs && <p className="mt-2.5 line-clamp-2 text-[0.72rem] leading-relaxed text-stone-muted">{it.specs}</p>}

                <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-sand-200 pt-3 text-[0.72rem]">
                  <div>
                    <dt className="text-stone-muted">السعر / القيمة</dt>
                    <dd className="tabular mt-0.5 font-semibold text-ink-900">{n(it.price) > 0 ? fmtMoney(it.price, it.currency) : "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-stone-muted">الكمية / العدد</dt>
                    <dd className="tabular mt-0.5 font-semibold text-ink-900">
                      {it.quantity} {it.unit ? <span className="text-[0.66rem] font-normal text-stone-muted">{it.unit}</span> : null}
                    </dd>
                  </div>
                  {margin !== null && (
                    <div>
                      <dt className="text-stone-muted">هامش الربح</dt>
                      <dd className="tabular mt-0.5 font-semibold text-brand-500">{margin}٪</dd>
                    </div>
                  )}
                  {(it.location || it.supplier) && (
                    <div className="min-w-0">
                      <dt className="text-stone-muted">{it.location ? "الموقع" : "المورّد"}</dt>
                      <dd className="mt-0.5 truncate font-medium text-ink-800">{it.location || it.supplier}</dd>
                    </div>
                  )}
                </dl>

                <footer className="mt-3 flex items-center justify-between gap-2 border-t border-sand-200 pt-2.5">
                  <OptChip opt={status} />
                  <span className="flex items-center gap-1.5">
                    <SectorTag sector={meta} withName={false} />
                    <span className="text-[0.66rem] text-stone-muted">{categoryLabel(it.sector, it.category)}</span>
                  </span>
                </footer>
              </article>
            );
          })}
        </div>
      )}

      <ItemDialog open={adding} onClose={() => setAdding(false)} defaultSector={defaultSector === "all" ? undefined : defaultSector} />
      {editing && <ItemDialog open onClose={() => setEditing(null)} initial={editing} />}
    </>
  );
}

/* ================================== المهام ================================== */

export function TaskBoard({ rows, team, defaultSector }: { rows: Task[]; team: TeamMember[]; defaultSector?: string }) {
  const [editing, setEditing] = useState<Task | null>(null);
  const [adding, setAdding] = useState(false);
  const today = new Date().toISOString().slice(0, 10);

  const buckets = [
    { key: "overdue", label: "متأخرة", color: "#9C2F2F", tint: "#F8E7E7", items: rows.filter((t) => t.status !== "done" && t.status !== "cancelled" && t.dueDate && t.dueDate < today) },
    { key: "today", label: "اليوم وغدًا", color: "#A9761B", tint: "#FBF1DC", items: rows.filter((t) => t.status !== "done" && t.status !== "cancelled" && t.dueDate && t.dueDate >= today && t.dueDate <= new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)) },
    { key: "open", label: "قادمة ومفتوحة", color: "#2F5D8C", tint: "#E7EEF6", items: rows.filter((t) => (t.status === "todo" || t.status === "in_progress") && (!t.dueDate || t.dueDate > new Date(Date.now() + 86_400_000).toISOString().slice(0, 10))) },
    { key: "done", label: "مكتملة وملغاة", color: "#1F6F4A", tint: "#E3F1E9", items: rows.filter((t) => t.status === "done" || t.status === "cancelled") },
  ];

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {TASK_STATUSES.map((s) => (
            <span key={s.id} className="chip" style={{ background: s.tint, color: s.color }}>
              {s.ar}
              <span className="tabular">{rows.filter((r) => r.status === s.id).length}</span>
            </span>
          ))}
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>
          <Icon name="plus" className="size-3.5" />
          مهمة جديدة
        </button>
      </div>

      {rows.length === 0 ? (
        <Empty title="لا مهام" hint="أضف مهام المتابعة لربطها بالعقود والعملاء." icon="tasks" />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {buckets.map((b) => (
            <Card key={b.key} pad={false} className="min-w-0">
              <header className="card-head">
                <span className="flex items-center gap-2">
                  <span className="size-2 rounded-full" style={{ background: b.color }} />
                  <h2 className="card-title">{b.label}</h2>
                </span>
                <span className="tabular chip" style={{ background: b.tint, color: b.color }}>
                  {b.items.length}
                </span>
              </header>
              <ul className="divide-y divide-sand-100">
                {b.items.length === 0 && <li className="px-4 py-5 text-center text-xs text-stone-muted">لا مهام في هذه المجموعة.</li>}
                {b.items.map((t) => {
                  const pr = priorityOpt(t.priority);
                  return (
                    <li key={t.id} className="flex items-start gap-2.5 px-4 py-3">
                      <TaskToggle task={t} compact />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className={`min-w-0 flex-1 text-[0.83rem] leading-snug ${t.status === "done" ? "text-stone-muted line-through" : "font-medium text-ink-900"}`}>{t.title}</p>
                          <span className="flex shrink-0 items-center gap-1">
                            <OptChip opt={taskStatus(t.status)} />
                            <button type="button" className="btn btn-quiet btn-sm size-7 p-0" onClick={() => setEditing(t)} title="تعديل">
                              <Icon name="edit" className="size-3.5" />
                            </button>
                          </span>
                        </div>
                        {t.description && <p className="mt-1 line-clamp-2 text-[0.72rem] leading-relaxed text-stone-muted">{t.description}</p>}
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <Chip color={pr.color ?? "#6F6A5E"} tint={pr.tint ?? "#EFEDE6"} dot={false}>
                            {pr.ar}
                          </Chip>
                          {t.sector && <SectorTag sector={sectorOf(t.sector)} />}
                          <span className="chip bg-sand-100 text-stone-muted">
                            <Icon name="clock" className="size-3" />
                            {t.dueDate ? `${fmtShortDate(t.dueDate)} · ${relativeDays(t.dueDate)}` : "بدون تاريخ"}
                          </span>
                          <span className="chip bg-sand-100 text-stone-muted">
                            <Icon name="users" className="size-3" />
                            {t.assignee ?? "غير مسند"}
                          </span>
                          {t.entityType === "contract" && t.entityId && (
                            <Link href={`/contracts/${t.entityId}`} className="chip bg-brand-50 text-brand-500 hover:underline">
                              <Icon name="contract" className="size-3" />
                              العقد
                            </Link>
                          )}
                          {t.entityType === "client" && t.entityId && (
                            <Link href={`/clients/${t.entityId}`} className="chip bg-info-100 text-info-500 hover:underline">
                              <Icon name="clients" className="size-3" />
                              العميل
                            </Link>
                          )}
                        </div>
                        {t.status !== "done" && t.dueDate && t.dueDate >= today && (
                          <div className="mt-2 max-w-[220px]">
                            <Progress
                              value={Math.max(4, Math.min(100, 100 - (new Date(t.dueDate + "T00:00:00").getTime() - Date.now()) / (10 * 86_400_000) * 100))}
                              color={b.color}
                              height={4}
                            />
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ))}
        </div>
      )}

      <TaskDialog open={adding} onClose={() => setAdding(false)} team={team} defaultSector={defaultSector === "all" ? undefined : defaultSector} />
      {editing && <TaskDialog open onClose={() => setEditing(null)} team={team} initial={editing} />}
    </>
  );
}

export const PAYMENT_STATUS_LIST = PAYMENT_STATUSES;
export const ITEM_STATUS_LIST = ITEM_STATUSES;
export const PRIORITIES_LIST = PRIORITIES;
export function fmtDue(p: ContractPayment) {
  return isOverdue(p) ? `متأخرة منذ ${fmtDate(p.dueDate)}` : fmtDate(p.dueDate);
}
