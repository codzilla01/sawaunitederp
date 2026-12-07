"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ContractApproval, EtaSubmission } from "@/db/schema";
import { decideApproval, initiateApprovals, resetApproval } from "@/server/approval-actions";
import { previewEtaDocument, refreshEtaSubmission, submitInvoiceToEta } from "@/server/eta-actions";
import { APPROVAL_STEPS, chainStatus, decisionOf, stepOf } from "@/lib/approvals";
import { ETA_STATUS_AR } from "@/lib/eta";
import { hasLevel, roleOf } from "@/lib/domain";
import { fmtDate, fmtShortDate } from "@/lib/format";
import { useToast } from "./Toast";
import { Icon } from "./Icon";
import { Card, Chip, Empty, Progress } from "./ui";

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

/* ========================== مسار الاعتماد البشري ========================== */

export function ApprovalPanel({
  contractId,
  code,
  approvals,
  documentCount,
  userRole,
}: {
  contractId: number;
  code: string;
  approvals: ContractApproval[];
  documentCount: number;
  userRole?: string | null;
}) {
  const { pending, run } = useRun();
  const [comment, setComment] = useState<Record<string, string>>({});
  const chain = chainStatus(approvals, documentCount);

  if (!approvals.length)
    return (
      <Card eyebrow="الحوكمة" title="مسار الاعتماد البشري">
        <Empty
          title="لم يُفتح مسار الاعتماد بعد"
          hint={`أربع محطات: ${APPROVAL_STEPS.map((s) => s.ar).join(" ← ")}. لا يُفعَّل العقد ${code} قبل اكتمالها، وتتطلب محطة الأرشفة رفع النسخة الموقّعة.`}
          icon="check"
          action={
            hasLevel(userRole, "operator") ? (
              <button type="button" className="btn btn-primary btn-sm" disabled={pending} onClick={() => run(() => initiateApprovals(contractId))}>
                <Icon name="plus" className="size-3.5" />
                فتح مسار الاعتماد
              </button>
            ) : undefined
          }
        />
      </Card>
    );

  return (
    <Card
      eyebrow="الحوكمة"
      title="مسار الاعتماد البشري"
      subtitle={`${chain.approved}/${chain.total} محطة معتمدة · لا يُفعَّل العقد قبل اكتمالها`}
      action={
        chain.complete ? (
          <Chip color="#1F6F4A" tint="#E3F1E9">
            <Icon name="check" className="size-3" />
            مكتمل — العقد قابل للتفعيل
          </Chip>
        ) : chain.rejected ? (
          <Chip color="#9C2F2F" tint="#F8E7E7">
            <Icon name="alert" className="size-3" />
            مرفوض في «{stepOf(chain.rejected.id).ar}»
          </Chip>
        ) : (
          <Chip color="#A9761B" tint="#FBF1DC">
            <Icon name="clock" className="size-3" />
            جارٍ: {chain.current ? chain.current.ar : "—"}
          </Chip>
        )
      }
    >
      <div className="mb-3">
        <Progress value={chain.ratio} color={chain.complete ? "#1F6F4A" : chain.rejected ? "#9C2F2F" : "#A9761B"} height={7} />
      </div>

      <ol className="flex flex-col gap-2">
        {chain.steps.map((s, i) => {
          const d = decisionOf(s.decision);
          const canDecide = hasLevel(userRole, s.minRole);
          const prevDone = i === 0 || chain.steps.slice(0, i).every((x) => x.decision === "approved");
          return (
            <li key={s.id} className="rounded-xl border border-sand-200 p-3">
              <div className="flex flex-wrap items-start gap-2.5">
                <span
                  className="grid size-7 shrink-0 place-items-center rounded-full text-[0.7rem] font-bold"
                  style={{ background: s.decision === "approved" ? "#E3F1E9" : s.decision === "rejected" ? "#F8E7E7" : "#EFEDE6", color: d.color }}
                >
                  {s.decision === "approved" ? <Icon name="check" className="size-3.5" /> : i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-[0.84rem] font-semibold text-ink-900">
                    {s.ar}
                    <Chip color={d.color} tint={d.tint}>
                      {d.ar}
                    </Chip>
                    {s.requiresDocument && (
                      <Chip color={s.docOk ? "#1F6F4A" : "#9C2F2F"} tint={s.docOk ? "#E3F1E9" : "#F8E7E7"} dot={false}>
                        <Icon name="contract" className="size-3" />
                        {s.docOk ? `النسخة مرفوعة (${documentCount})` : "يتطلب رفع النسخة الموقّعة"}
                      </Chip>
                    )}
                  </p>
                  <p className="mt-1 text-[0.7rem] leading-relaxed text-stone-muted">
                    {s.hint} · الدور المخوّل: {roleOf(s.minRole).ar}
                  </p>
                  {s.row?.decidedBy && (
                    <p className="tabular mt-1 text-[0.68rem] text-stone-muted">
                      القرار: {s.row.decidedBy} ({s.row.decidedRole}) — {fmtDate(s.row.decidedAt)}
                      {s.row.comment ? ` · «${s.row.comment}»` : ""}
                    </p>
                  )}
                  {s.blocked && <p className="mt-1 text-[0.68rem] font-medium text-danger-500">محجوبة حتى رفع مستند في «مستندات العقد».</p>}
                </div>

                {canDecide && (
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <div className="flex items-center gap-1">
                      {s.decision !== "approved" && (
                        <button
                          type="button"
                          disabled={pending || !prevDone || s.blocked}
                          className="btn btn-primary btn-sm"
                          title={!prevDone ? "اعتمد المحطات السابقة أولًا" : "اعتماد"}
                          onClick={() => run(() => decideApproval(approvals.find((a) => a.step === s.id)!.id, "approved", comment[s.id] ?? ""))}
                        >
                          <Icon name="check" className="size-3.5" />
                          اعتماد
                        </button>
                      )}
                      {s.decision !== "rejected" && (
                        <button
                          type="button"
                          disabled={pending}
                          className="btn btn-danger btn-sm"
                          onClick={() => run(() => decideApproval(approvals.find((a) => a.step === s.id)!.id, "rejected", comment[s.id] ?? ""))}
                        >
                          <Icon name="x" className="size-3.5" />
                          رفض
                        </button>
                      )}
                      {s.decision !== "hold" && (
                        <button type="button" disabled={pending} className="btn btn-ghost btn-sm" onClick={() => run(() => decideApproval(approvals.find((a) => a.step === s.id)!.id, "hold", comment[s.id] ?? ""))}>
                          تعليق
                        </button>
                      )}
                      {s.decision !== "pending" && hasLevel(userRole, "admin") && (
                        <button
                          type="button"
                          disabled={pending}
                          className="btn btn-quiet btn-sm size-7 p-0"
                          title="إعادة المحطة إلى الانتظار"
                          onClick={() => run(() => resetApproval(approvals.find((a) => a.step === s.id)!.id))}
                        >
                          <Icon name="refresh" className="size-3.5" />
                        </button>
                      )}
                    </div>
                    <input
                      className="input w-[210px] py-1 text-[0.74rem]"
                      placeholder="ملاحظة على القرار (اختياري)"
                      value={comment[s.id] ?? ""}
                      onChange={(e) => setComment((c) => ({ ...c, [s.id]: e.target.value }))}
                    />
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      <p className="mt-3 border-t border-sand-200 pt-2.5 text-[0.7rem] leading-relaxed text-stone-muted">
        كل قرار يُسجَّل باسم صاحبه ودوره ووقته في سجل العقد — سلسلة اعتماد غير قابلة للإنكار تُغني عن التوقيعات الورقية الداخلية، بينما يبقى التوقيع القانوني الخارجي مسؤولية الإدارة القانونية.
      </p>
    </Card>
  );
}

/* ============================== الربط بمنظومة ETA ============================== */

export function EtaSubmitButton({ invoiceId, submission }: { invoiceId: number; submission?: EtaSubmission | null }) {
  const { pending, run } = useRun();
  const done = Boolean(submission && ["submitted", "accepted"].includes(submission.status));
  return (
    <button
      type="button"
      disabled={pending || done}
      className="btn btn-ghost btn-sm"
      title={done ? "أُرسلت بالفعل" : "إرسال الفاتورة إلى منظومة الفاتورة الإلكترونية"}
      onClick={() => run(() => submitInvoiceToEta(invoiceId))}
    >
      {pending ? <Icon name="refresh" className="size-3.5 animate-spin" /> : <Icon name="download" className="size-3.5 rotate-180" />}
      {done ? "مُرسَلة" : "إرسال ETA"}
    </button>
  );
}

export function EtaPreviewButton({ invoiceId, number }: { invoiceId: number; number: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [data, setData] = useState<{ payload?: string; errors?: string[] } | null>(null);
  const { push } = useToast();

  const load = () => {
    setOpen(true);
    start(async () => {
      const r = await previewEtaDocument(invoiceId);
      if (!r.ok) push(r.error ?? "تعذّرت المعاينة", "err");
      else setData({ payload: r.payload, errors: r.errors });
    });
  };

  return (
    <>
      <button type="button" className="btn btn-quiet btn-sm" onClick={load} title="معاينة ملف الفاتورة بصيغة ETA">
        <Icon name="print" className="size-3.5" />
        ملف ETA
      </button>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-ink-950/45 p-4 backdrop-blur-[2px]" onMouseDown={() => setOpen(false)}>
          <div className="animate-rise my-auto w-full max-w-3xl overflow-hidden rounded-2xl border border-sand-200 bg-white shadow-[0_30px_80px_rgba(10,16,13,0.35)]" onMouseDown={(e) => e.stopPropagation()}>
            <header className="flex items-center justify-between gap-3 border-b border-sand-200 bg-sand-50 px-5 py-3.5">
              <div>
                <h3 className="text-[0.95rem] font-semibold text-ink-900">ملف الفاتورة بصيغة ETA — {number}</h3>
                <p className="mt-0.5 text-[0.72rem] text-stone-muted">الحمولة التي تُرسل إلى منظومة الفاتورة الإلكترونية المصرية (الإصدار 1.1)</p>
              </div>
              <button type="button" className="btn btn-quiet btn-sm size-8 p-0" onClick={() => setOpen(false)}>
                <Icon name="x" className="size-4" />
              </button>
            </header>
            <div className="max-h-[70vh] overflow-y-auto p-4">
              {pending ? (
                <p className="py-10 text-center text-xs text-stone-muted">جارٍ بناء الملف…</p>
              ) : (
                <>
                  {data?.errors && data.errors.length > 0 && (
                    <ul className="mb-3 space-y-1 rounded-xl border border-[#ecd2d2] bg-danger-100 p-3">
                      {data.errors.map((e) => (
                        <li key={e} className="flex items-start gap-2 text-[0.76rem] text-danger-500">
                          <Icon name="alert" className="mt-0.5 size-3.5 shrink-0" />
                          {e}
                        </li>
                      ))}
                    </ul>
                  )}
                  <pre dir="ltr" className="overflow-x-auto rounded-xl bg-ink-900 p-4 font-mono text-[0.7rem] leading-relaxed text-sand-100">
                    {data?.payload ?? ""}
                  </pre>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function EtaStatusChip({ submission }: { submission?: EtaSubmission | null }) {
  const { pending, run } = useRun();
  if (!submission) return <span className="chip bg-sand-100 text-stone-muted">لم تُرسل</span>;
  const tone =
    submission.status === "accepted"
      ? { color: "#1F6F4A", tint: "#E3F1E9" }
      : submission.status === "rejected" || submission.status === "failed" || submission.status === "invalid"
        ? { color: "#9C2F2F", tint: "#F8E7E7" }
        : submission.status === "submitted"
          ? { color: "#2F5D8C", tint: "#E7EEF6" }
          : { color: "#A9761B", tint: "#FBF1DC" };
  return (
    <span className="flex flex-col items-end gap-1">
      <Chip color={tone.color} tint={tone.tint}>
        {ETA_STATUS_AR[submission.status] ?? submission.status}
        {submission.signed ? " · موقّعة" : ""}
      </Chip>
      <span className="flex items-center gap-1">
        {submission.etaUuid && (
          <button type="button" disabled={pending} className="btn btn-quiet btn-sm py-0 text-[0.66rem]" onClick={() => run(() => refreshEtaSubmission(submission.id))}>
            <Icon name="refresh" className={`size-3 ${pending ? "animate-spin" : ""}`} />
            تحديث الحالة
          </button>
        )}
        <span className="tabular text-[0.62rem] text-stone-muted">{fmtShortDate(submission.createdAt)}</span>
      </span>
      {submission.error && <span className="max-w-[220px] truncate text-[0.62rem] text-danger-500" title={submission.error}>{submission.error}</span>}
    </span>
  );
}
