import type { RoleId } from "./domain";

/**
 * مسار الاعتماد البشري على العقود — أربع محطات متسلسلة،
 * كل محطة لها دور أدنى مخوّل بالقرار، ولا يمكن تفعيل العقد قبل اكتمالها.
 */

export type ApprovalStep = { id: string; ar: string; minRole: RoleId; hint: string; requiresDocument?: boolean };

export const APPROVAL_STEPS: ApprovalStep[] = [
  {
    id: "legal",
    ar: "المراجعة القانونية",
    minRole: "manager",
    hint: "مطابقة البنود لقائمة الامتثال وسلامة صفة الموقّع والاختصاص القضائي",
  },
  {
    id: "finance",
    ar: "المراجعة المالية",
    minRole: "accountant",
    hint: "سلامة القيمة وجدول الدفعات والعملة والضريبة وملاءة العميل",
  },
  {
    id: "management",
    ar: "اعتماد الإدارة",
    minRole: "admin",
    hint: "القرار التنفيذي بالتعاقد ضمن سياسة المجموعة",
  },
  {
    id: "archive",
    ar: "الأرشفة والتوقيع",
    minRole: "operator",
    hint: "رفع النسخة الموقّعة وختمها قبل التفعيل",
    requiresDocument: true,
  },
];

export const APPROVAL_DECISIONS = [
  { id: "pending", ar: "بانتظار القرار", color: "#A9761B", tint: "#FBF1DC" },
  { id: "approved", ar: "معتمد", color: "#1F6F4A", tint: "#E3F1E9" },
  { id: "rejected", ar: "مرفوض", color: "#9C2F2F", tint: "#F8E7E7" },
  { id: "hold", ar: "معلّق", color: "#2F5D8C", tint: "#E7EEF6" },
] as const;

export const stepOf = (id: string) => APPROVAL_STEPS.find((s) => s.id === id) ?? APPROVAL_STEPS[0]!;
export const decisionOf = (id?: string | null) => APPROVAL_DECISIONS.find((d) => d.id === id) ?? APPROVAL_DECISIONS[0]!;

export type ApprovalRow = {
  step: string;
  decision: string;
  comment: string | null;
  decidedBy: string | null;
  decidedRole: string | null;
  decidedAt: Date | null;
  requiresDocument: boolean;
};

export function chainStatus(rows: ApprovalRow[], documentCount = 0) {
  const byStep = new Map(rows.map((r) => [r.step, r]));
  const steps = APPROVAL_STEPS.map((s) => {
    const row = byStep.get(s.id);
    const decision = row?.decision ?? "pending";
    const docOk = !s.requiresDocument || documentCount > 0;
    return {
      ...s,
      decision,
      row,
      docOk,
      blocked: s.requiresDocument && !docOk && decision !== "approved",
    };
  });
  const approved = steps.filter((s) => s.decision === "approved").length;
  const rejected = steps.find((s) => s.decision === "rejected");
  const current = steps.find((s) => s.decision !== "approved") ?? null;
  return {
    steps,
    approved,
    total: steps.length,
    complete: approved === steps.length && steps.every((s) => s.docOk),
    rejected: rejected ?? null,
    current,
    ratio: Math.round((approved / steps.length) * 100),
  };
}
