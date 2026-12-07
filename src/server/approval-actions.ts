"use server";

import { revalidatePath } from "next/cache";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { activityLogs, contractApprovals, contracts, documents } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { hasLevel, roleOf, type RoleId } from "@/lib/domain";
import { APPROVAL_STEPS, chainStatus, stepOf } from "@/lib/approvals";
import type { ActionResult } from "./actions";

export type { ActionResult };

async function gate(min: RoleId) {
  const user = await getCurrentUser();
  if (!user) return { ok: false as const, error: "انتهت الجلسة — سجّل الدخول مرة أخرى" };
  if (!hasLevel(user.role, min)) return { ok: false as const, error: `دور «${roleOf(user.role).ar}» غير مخوّل لهذا الإجراء` };
  return { ok: true as const, user };
}

/** إنشاء مسار الاعتماد (٤ محطات) إن لم يكن موجودًا */
export async function initiateApprovals(contractId: number): Promise<ActionResult> {
  const g = await gate("operator");
  if (!g.ok) return g;
  const [c] = await db.select().from(contracts).where(eq(contracts.id, contractId));
  if (!c) return { ok: false, error: "العقد غير موجود" };
  const existing = await db.select().from(contractApprovals).where(eq(contractApprovals.contractId, contractId));
  const missing = APPROVAL_STEPS.filter((s) => !existing.some((e) => e.step === s.id));
  if (missing.length)
    await db.insert(contractApprovals).values(
      missing.map((s) => ({
        contractId,
        step: s.id,
        decision: "pending",
        requiresDocument: Boolean(s.requiresDocument),
      })),
    );
  await db.insert(activityLogs).values({
    entityType: "contract",
    entityId: contractId,
    action: "approval_start",
    description: `فتح مسار الاعتماد البشري للعقد ${c.code} (${APPROVAL_STEPS.length} محطات)`,
    actor: g.user.name,
  });
  revalidatePath(`/contracts/${contractId}`);
  return { ok: true, message: missing.length ? `تم فتح مسار الاعتماد (${missing.length} محطة جديدة)` : "مسار الاعتماد مفتوح بالفعل" };
}

/** قرار على محطة اعتماد */
export async function decideApproval(approvalId: number, decision: string, comment: string): Promise<ActionResult> {
  const [row] = await db.select().from(contractApprovals).where(eq(contractApprovals.id, approvalId));
  if (!row) return { ok: false, error: "محطة الاعتماد غير موجودة" };
  const step = stepOf(row.step);
  const g = await gate(step.minRole);
  if (!g.ok) return g;
  if (!["approved", "rejected", "hold", "pending"].includes(decision)) return { ok: false, error: "قرار غير صحيح" };

  const [c] = await db.select().from(contracts).where(eq(contracts.id, row.contractId));

  // محطة الأرشفة تتطلب نسخة مرفوعة
  if (decision === "approved" && step.requiresDocument) {
    const docs = await db.select().from(documents).where(and(eq(documents.entityType, "contract"), eq(documents.entityId, row.contractId)));
    if (!docs.length) return { ok: false, error: "لا يمكن اعتماد محطة الأرشفة قبل رفع النسخة الموقّعة في مستندات العقد" };
  }

  // الترتيب الإلزامي: لا اعتماد لمحطة قبل اكتمال ما سبقها
  if (decision === "approved") {
    const all = await db.select().from(contractApprovals).where(eq(contractApprovals.contractId, row.contractId)).orderBy(asc(contractApprovals.id));
    const order = APPROVAL_STEPS.map((s) => s.id);
    const idx = order.indexOf(row.step);
    const before = all.filter((a) => order.indexOf(a.step) < idx);
    if (before.some((a) => a.decision !== "approved")) return { ok: false, error: `اعتمد محطة «${stepOf(before.find((a) => a.decision !== "approved")!.step).ar}» أولًا` };
  }

  await db
    .update(contractApprovals)
    .set({
      decision,
      comment: comment || null,
      decidedBy: g.user.name,
      decidedRole: roleOf(g.user.role).ar,
      decidedAt: new Date(),
    })
    .where(eq(contractApprovals.id, approvalId));

  const rows = await db.select().from(contractApprovals).where(eq(contractApprovals.contractId, row.contractId));
  const docs = await db.select().from(documents).where(and(eq(documents.entityType, "contract"), eq(documents.entityId, row.contractId)));
  const chain = chainStatus(rows, docs.length);

  await db.insert(activityLogs).values({
    entityType: "contract",
    entityId: row.contractId,
    action: "approval",
    description: `${step.ar}: ${decision === "approved" ? "اعتماد" : decision === "rejected" ? "رفض" : decision === "hold" ? "تعليق" : "إعادة للحالة المبدئية"} بواسطة ${g.user.name}${comment ? ` — ${comment}` : ""}`,
    actor: g.user.name,
  });

  // اكتمال المسار ⇒ العقد جاهز للتفعيل
  if (chain.complete && c && c.status !== "active") {
    await db.update(contracts).set({ status: "active", signedDate: c.signedDate ?? new Date().toISOString().slice(0, 10), updatedAt: new Date() }).where(eq(contracts.id, c.id));
    await db.insert(activityLogs).values({
      entityType: "contract",
      entityId: row.contractId,
      action: "status",
      description: `تفعيل العقد ${c.code} تلقائيًا بعد اكتمال مسار الاعتماد (${chain.total}/${chain.total})`,
      actor: "النظام",
    });
  }

  revalidatePath(`/contracts/${row.contractId}`);
  return {
    ok: true,
    message: chain.complete
      ? `اكتمل مسار الاعتماد (${chain.total}/${chain.total}) — تم تفعيل العقد`
      : `تم تسجيل القرار على «${step.ar}» (${chain.approved}/${chain.total})`,
  };
}

export async function resetApproval(approvalId: number): Promise<ActionResult> {
  const g = await gate("admin");
  if (!g.ok) return g;
  const [row] = await db.select().from(contractApprovals).where(eq(contractApprovals.id, approvalId));
  if (!row) return { ok: false, error: "المحطة غير موجودة" };
  await db
    .update(contractApprovals)
    .set({ decision: "pending", comment: null, decidedBy: null, decidedRole: null, decidedAt: null })
    .where(eq(contractApprovals.id, approvalId));
  await db.insert(activityLogs).values({
    entityType: "contract",
    entityId: row.contractId,
    action: "approval_reset",
    description: `إعادة محطة «${stepOf(row.step).ar}» إلى حالة الانتظار`,
    actor: g.user.name,
  });
  revalidatePath(`/contracts/${row.contractId}`);
  return { ok: true, message: "تمت إعادة المحطة إلى الانتظار" };
}
