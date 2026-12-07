"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  convertLead,
  cycleTask,
  renewContract,
  revertPayment,
  setContractStatus,
  setLeadStatus,
  toggleTeamMember,
} from "@/server/guarded-actions";
import type { ActionResult } from "@/server/guarded-actions";
import { CONTRACT_STATUSES, LEAD_STATUSES, contractStatus, leadStatus } from "@/lib/domain";
import type { Contract, Lead, Task, TeamMember } from "@/db/schema";
import { Icon } from "./Icon";
import { useToast } from "./Toast";

function useAct() {
  const [pending, start] = useTransition();
  const router = useRouter();
  const { push } = useToast();
  const run = (fn: () => Promise<ActionResult>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      push(r.ok ? (r.message ?? "تم") : (r.error ?? "حدث خطأ"), r.ok ? "ok" : "err");
      router.refresh();
      if (r.ok && after) after();
    });
  return { pending, run };
}

function Menu({ label, icon = "chevronDown", children, tone }: { label?: string; icon?: "chevronDown" | "refresh" | "users"; children: (close: () => void) => ReactNode; tone?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} className={`btn btn-ghost btn-sm ${tone ?? ""}`}>
        {icon === "refresh" ? <Icon name="refresh" className="size-3.5" /> : icon === "users" ? <Icon name="users" className="size-3.5" /> : null}
        {label}
        <Icon name="chevronDown" className="size-3.5 opacity-70" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
          <div className="animate-rise absolute left-0 top-[calc(100%+5px)] z-30 min-w-[210px] overflow-hidden rounded-xl border border-sand-200 bg-white p-1 shadow-[0_20px_46px_rgba(14,21,18,0.18)]">
            {children(() => setOpen(false))}
          </div>
        </>
      )}
    </div>
  );
}

function Item({ onClick, children, tone }: { onClick: () => void; children: ReactNode; tone?: string }) {
  return (
    <button type="button" onClick={onClick} className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-right text-[0.8rem] transition hover:bg-sand-50 ${tone ?? "text-ink-800"}`}>
      {children}
    </button>
  );
}

/* ------------------------------ حالة العقد ------------------------------ */

export function ContractStatusMenu({ contract }: { contract: Contract }) {
  const { run, pending } = useAct();
  const current = contractStatus(contract.status);
  return (
    <Menu label={current.ar} icon="refresh">
      {(close) => (
        <>
          <p className="px-2.5 py-1 text-[0.64rem] font-semibold uppercase tracking-[0.12em] text-sand-400">تغيير الحالة</p>
          {CONTRACT_STATUSES.map((s) => (
            <Item
              key={s.id}
              onClick={() => {
                close();
                run(() => setContractStatus(contract.id, s.id));
              }}
            >
              <span className="size-2 rounded-full" style={{ background: s.color }} />
              <span className="flex-1">{s.ar}</span>
              {contract.status === s.id && <Icon name="check" className="size-3.5 text-brand-500" />}
            </Item>
          ))}
          {["expired", "terminated", "on_hold", "active"].includes(contract.status) && (
            <>
              <div className="my-1 border-t border-sand-100" />
              <Item
                tone="text-brand-500"
                onClick={() => {
                  close();
                  run(() => renewContract(contract.id));
                }}
              >
                <Icon name="refresh" className="size-3.5" />
                تجديد العقد لفترة جديدة
              </Item>
            </>
          )}
          {pending && <p className="px-2.5 py-1 text-[0.7rem] text-stone-muted">جارٍ التنفيذ…</p>}
        </>
      )}
    </Menu>
  );
}

export function RenewButton({ contract }: { contract: Contract }) {
  const { run, pending } = useAct();
  return (
    <button type="button" disabled={pending} className="btn btn-ghost btn-sm" onClick={() => run(() => renewContract(contract.id))}>
      <Icon name="refresh" className={`size-3.5 ${pending ? "animate-spin" : ""}`} />
      تجديد العقد
    </button>
  );
}

/* ------------------------------ مراحل الطلب ------------------------------ */

export function LeadStageMenu({ lead }: { lead: Lead }) {
  const { run, pending } = useAct();
  const current = leadStatus(lead.status);
  const router = useRouter();
  return (
    <Menu label={current.ar} icon="users">
      {(close) => (
        <>
          <p className="px-2.5 py-1 text-[0.64rem] font-semibold uppercase tracking-[0.12em] text-sand-400">مرحلة الطلب</p>
          {LEAD_STATUSES.map((s) => (
            <Item
              key={s.id}
              onClick={() => {
                close();
                run(() => setLeadStatus(lead.id, s.id));
              }}
            >
              <span className="size-2 rounded-full" style={{ background: s.color }} />
              <span className="flex-1">{s.ar}</span>
              {lead.status === s.id && <Icon name="check" className="size-3.5 text-brand-500" />}
            </Item>
          ))}
          {!lead.convertedClientId && (
            <>
              <div className="my-1 border-t border-sand-100" />
              <Item
                tone="text-brand-500"
                onClick={() => {
                  close();
                  run(() => convertLead(lead.id, false), () => router.push("/clients"));
                }}
              >
                <Icon name="clients" className="size-3.5" />
                تحويل إلى عميل
              </Item>
              <Item
                tone="text-copper-500"
                onClick={() => {
                  close();
                  run(() => convertLead(lead.id, true), () => router.push("/contracts"));
                }}
              >
                <Icon name="contract" className="size-3.5" />
                تحويل + عقد مسودة
              </Item>
            </>
          )}
          {pending && <p className="px-2.5 py-1 text-[0.7rem] text-stone-muted">جارٍ التنفيذ…</p>}
        </>
      )}
    </Menu>
  );
}

/* -------------------------------- المهام -------------------------------- */

export function TaskToggle({ task, compact }: { task: Task; compact?: boolean }) {
  const { run, pending } = useAct();
  const done = task.status === "done";
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        disabled={pending}
        title={done ? "إرجاع إلى لم تبدأ" : task.status === "in_progress" ? "إنجاز المهمة" : "بدء التنفيذ"}
        onClick={() => run(() => cycleTask(task.id))}
        className="grid size-6 shrink-0 place-items-center rounded-full border-2 transition"
        style={{
          borderColor: done ? "#1F6F4A" : task.status === "in_progress" ? "#2F5D8C" : "#DED9C9",
          background: done ? "#1F6F4A" : task.status === "in_progress" ? "#E7EEF6" : "#fff",
          color: "#fff",
        }}
      >
        {done && <Icon name="check" className="size-3.5" strokeWidth={2.6} />}
        {task.status === "in_progress" && <span className="size-1.5 rounded-full bg-info-500" />}
      </button>
      {!compact && <span className={`text-[0.82rem] ${done ? "text-stone-muted line-through" : "text-ink-800"}`}>{task.title}</span>}
    </div>
  );
}

/* ------------------------------- الدفعات ------------------------------- */

export function RevertPaymentButton({ paymentId }: { paymentId: number }) {
  const { run, pending } = useAct();
  return (
    <button type="button" disabled={pending} className="btn btn-quiet btn-sm" title="إلغاء تسجيل السداد" onClick={() => run(() => revertPayment(paymentId))}>
      <Icon name="refresh" className="size-3.5" />
      إرجاع
    </button>
  );
}

export function SettleButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="btn btn-primary btn-sm" onClick={onClick}>
      <Icon name="money" className="size-3.5" />
      {children}
    </button>
  );
}

/* -------------------------------- الفريق -------------------------------- */

export function TeamToggle({ member }: { member: TeamMember }) {
  const { run, pending } = useAct();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => run(() => toggleTeamMember(member.id, !member.active))}
      className="btn btn-ghost btn-sm"
      title={member.active ? "إيقاف العضو" : "تفعيل العضو"}
    >
      <Icon name={member.active ? "check" : "x"} className="size-3.5" />
      {member.active ? "نشط" : "موقوف"}
    </button>
  );
}
