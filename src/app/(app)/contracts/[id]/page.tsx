import Link from "next/link";
import { notFound } from "next/navigation";
import { getClientOptions, getContractBundle, getTeam } from "@/lib/data";
import { fmtDate, fmtMoney, fmtShortDate, n, relativeDays } from "@/lib/format";
import { CONTRACT_STATUSES, PAYMENT_TERMS, PRIORITIES, contractStatus, kindLabel, labelOf, priorityOpt, sectorOf } from "@/lib/domain";
import { durationLabel } from "@/lib/schedule";
import { Card, Chip, KeyValue, OptChip, PageHead, Progress, SectorTag, sectorIcon } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { ContractDelete, ContractTasks, ContractToolbar, PaymentsPanel } from "@/components/detail-panels";
import { DocumentsPanel } from "@/components/DocumentsPanel";
import { LegalReviewPanel } from "@/components/finance-panels";
import { ApprovalPanel } from "@/components/governance-panels";
import { legalStatus } from "@/lib/compliance";
import { getCurrentUser } from "@/lib/auth";
import { canDelete, canEdit, hasLevel } from "@/lib/domain";
import { db } from "@/db";
import { contractApprovals, documents } from "@/db/schema";
import { and, eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const bundle = await getContractBundle(Number(id));
  return { title: bundle ? `${bundle.contract.code} — ${bundle.contract.title}` : "العقد" };
}

export default async function ContractPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const bundle = await getContractBundle(Number(id));
  if (!bundle) notFound();
  const { contract, client, owner, payments, tasks, logs } = bundle;
  const [team, clientOpts, docs, currentUser, approvals] = await Promise.all([
    getTeam(),
    getClientOptions(),
    db.select().from(documents).where(and(eq(documents.entityType, "contract"), eq(documents.entityId, contract.id))).orderBy(documents.createdAt),
    getCurrentUser(),
    db.select().from(contractApprovals).where(eq(contractApprovals.contractId, contract.id)),
  ]);
  const meta = sectorOf(contract.sector);
  const st = contractStatus(contract.status);
  const total = n(contract.totalValue);
  const collected = payments.reduce((s, p) => s + n(p.paidAmount), 0);
  const scheduled = payments.filter((p) => p.status !== "cancelled").reduce((s, p) => s + n(p.amount), 0);
  const outstanding = Math.max(0, scheduled - collected);
  const today = new Date().toISOString().slice(0, 10);
  const timeRatio = (() => {
    const s = new Date(contract.startDate + "T00:00:00").getTime();
    const e = new Date(contract.endDate + "T00:00:00").getTime();
    return e > s ? Math.max(0, Math.min(100, ((Date.now() - s) / (e - s)) * 100)) : 100;
  })();
  const daysLeft = contract.endDate >= today ? Math.round((new Date(contract.endDate + "T00:00:00").getTime() - Date.now()) / 86_400_000) : 0;
  const alert = daysLeft > 0 && daysLeft <= 45;

  return (
    <div className="mx-auto max-w-[1400px]">
      <div className="mb-3 flex items-center gap-2 text-[0.75rem] text-stone-muted">
        <Link href="/contracts" className="hover:text-brand-500">
          التعاقدات
        </Link>
        <Icon name="chevron" className="size-3 rotate-180" />
        <span className="tabular text-ink-800">{contract.code}</span>
      </div>

      <PageHead
        eyebrow={`${meta.ar} — ${meta.brand}`}
        title={contract.title}
        description={contract.description ?? undefined}
        meta={
          <>
            <OptChip opt={st} />
            <SectorTag sector={meta} />
            <Chip color="#6F6A5E" tint="#EFEDE6">
              <Icon name="contract" className="size-3" />
              {kindLabel(contract.sector, contract.kind)}
            </Chip>
            <OptChip opt={priorityOpt(contract.priority)} />
            <OptChip opt={legalStatus(contract.legalStatus)} />
            <Chip color={alert ? "#A9761B" : contract.endDate < today ? "#9C2F2F" : "#1F6F4A"} tint={alert ? "#FBF1DC" : contract.endDate < today ? "#F8E7E7" : "#E3F1E9"}>
              <Icon name="calendar" className="size-3" />
              {contract.endDate < today ? `انتهى ${relativeDays(contract.endDate)}` : `${daysLeft} يومًا متبقية`}
            </Chip>
            <span className="tabular chip bg-white text-stone-muted">
              <Icon name="money" className="size-3" />
              {fmtMoney(total, contract.currency)}
            </span>
          </>
        }
        actions={<ContractToolbar contract={contract} team={team} clients={clientOpts} />}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        {/* الملخص المالي + بيانات العقد */}
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card className="relative overflow-hidden">
            <span className="absolute inset-y-0 right-0 w-1" style={{ background: meta.color }} />
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[
                { l: "قيمة العقد", v: fmtMoney(total, contract.currency), c: "#0E1512", i: "contract" as const },
                { l: "المحصَّل", v: fmtMoney(collected, contract.currency), c: "#1F6F4A", i: "money" as const },
                { l: "المتبقي", v: fmtMoney(outstanding, contract.currency), c: "#B4682F", i: "payments" as const },
                { l: "عدد الدفعات", v: `${payments.length}`, c: "#2F5D8C", i: "layers" as const },
              ].map((x) => (
                <div key={x.l}>
                  <p className="flex items-center gap-1.5 text-[0.72rem] text-stone-muted">
                    <Icon name={x.i} className="size-3.5" style={{ color: x.c }} />
                    {x.l}
                  </p>
                  <p className="tabular mt-1 text-[1.05rem] font-semibold leading-none" style={{ color: x.c }}>
                    {x.v}
                  </p>
                </div>
              ))}
            </div>
            <div className="mt-4 grid gap-3 border-t border-sand-200 pt-3.5 sm:grid-cols-2">
              <div>
                <div className="mb-1 flex items-center justify-between text-[0.72rem] text-stone-muted">
                  <span>التحصيل من قيمة العقد</span>
                  <span className="tabular font-semibold text-brand-500">{total > 0 ? Math.round((collected / total) * 100) : 0}٪</span>
                </div>
                <Progress value={total > 0 ? (collected / total) * 100 : 0} color="#1F6F4A" height={7} />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-[0.72rem] text-stone-muted">
                  <span>المدة المنقضية</span>
                  <span className="tabular font-semibold text-ink-800">{Math.round(timeRatio)}٪</span>
                </div>
                <Progress value={timeRatio} color={contract.endDate < today ? "#9C2F2F" : meta.color} height={7} />
              </div>
            </div>
          </Card>

          <PaymentsPanel contract={contract} payments={payments} />

          <Card eyebrow="البنود" title="بيانات التعاقد">
            <div className="grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">
              <KeyValue label="رقم العقد" mono>
                {contract.code}
              </KeyValue>
              <KeyValue label="الطرف الثاني">
                <Link href={`/clients/${contract.clientId}`} className="hover:text-brand-500">
                  {client?.name ?? "—"}
                </Link>
              </KeyValue>
              <KeyValue label="نوع التعاقد">{kindLabel(contract.sector, contract.kind)}</KeyValue>
              <KeyValue label="مسؤول العقد">{owner ? `${owner.name} — ${owner.role}` : "غير محدد"}</KeyValue>
              <KeyValue label="تاريخ البداية">{fmtDate(contract.startDate)}</KeyValue>
              <KeyValue label="تاريخ النهاية">{fmtDate(contract.endDate)}</KeyValue>
              <KeyValue label="المدة">{durationLabel(contract.startDate, contract.endDate)}</KeyValue>
              <KeyValue label="تاريخ التوقيع">{contract.signedDate ? fmtDate(contract.signedDate) : "لم يُوقَّع بعد"}</KeyValue>
              <KeyValue label="شروط السداد">{labelOf(PAYMENT_TERMS, contract.paymentTerms)}</KeyValue>
              <KeyValue label="عدد الدفعات المجدولة" mono>
                {contract.installments}
              </KeyValue>
              <KeyValue label="العملة">{contract.currency}</KeyValue>
              <KeyValue label="الأولوية">{priorityOpt(contract.priority).ar}</KeyValue>
              <KeyValue label="التجديد التلقائي">
                {contract.autoRenew ? `نعم — إخطار قبل ${contract.noticeDays} يومًا` : "لا"}
              </KeyValue>
              <KeyValue label="الحالة">{st.ar}</KeyValue>
              <KeyValue label="آخر تحديث">{fmtShortDate(contract.updatedAt)}</KeyValue>
              <KeyValue label="نسخة العقد">
                {contract.documentUrl ? (
                  <a href={contract.documentUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand-500 hover:underline">
                    <Icon name="download" className="size-3.5" />
                    فتح المستند
                  </a>
                ) : (
                  "غير مرفوعة"
                )}
              </KeyValue>
            </div>
          </Card>
        </div>

        {/* العمود الجانبي */}
        <div className="flex flex-col gap-4">
          {client && (
            <Card
              eyebrow="الطرف الثاني"
              title={client.name}
              action={
                <Link href={`/clients/${client.id}`} className="btn btn-quiet btn-sm">
                  الملف
                </Link>
              }
            >
              <div className="flex items-start gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl" style={{ background: meta.tint, color: meta.color }}>
                  <Icon name={sectorIcon(client.sector)} className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[0.86rem] font-semibold text-ink-900">{client.legalName || client.name}</p>
                  <p className="mt-0.5 truncate text-[0.72rem] text-stone-muted">
                    {client.city || "—"}، {client.country} · تقييم {client.grade}
                  </p>
                </div>
              </div>
              <ul className="mt-3 space-y-1.5 border-t border-sand-200 pt-3 text-[0.78rem]">
                {client.phone && (
                  <li>
                    <a href={`tel:${client.phone.replace(/\s/g, "")}`} className="tabular flex items-center gap-2 text-ink-800 hover:text-brand-500">
                      <Icon name="phone" className="size-3.5 text-stone-muted" />
                      {client.phone}
                    </a>
                  </li>
                )}
                {client.email && (
                  <li>
                    <a href={`mailto:${client.email}`} className="flex items-center gap-2 truncate text-stone-muted hover:text-brand-500">
                      <Icon name="mail" className="size-3.5" />
                      <span className="truncate">{client.email}</span>
                    </a>
                  </li>
                )}
                {client.taxNumber && (
                  <li className="tabular flex items-center gap-2 text-stone-muted">
                    <Icon name="layers" className="size-3.5" />
                    رقم ضريبي {client.taxNumber}
                  </li>
                )}
              </ul>
              {client.whatsapp && (
                <a
                  href={`https://wa.me/${client.whatsapp.replace(/[^\d]/g, "")}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-primary btn-sm mt-3 w-full"
                >
                  <Icon name="whatsapp" className="size-3.5" />
                  مراسلة العميل بشأن العقد
                </a>
              )}
            </Card>
          )}

          <ContractTasks contract={contract} team={team} tasks={tasks} />

          <DocumentsPanel
            entityType="contract"
            entityId={contract.id}
            docs={docs}
            canUpload={canEdit(currentUser?.role)}
            canRemove={canDelete(currentUser?.role)}
            title="مستندات العقد"
            subtitle="النسخة الموقّعة، الملاحق، خطابات الضمان، والعروض المالية"
          />

          <LegalReviewPanel contract={contract} canReview={hasLevel(currentUser?.role, "manager")} />

          <ApprovalPanel
            contractId={contract.id}
            code={contract.code}
            approvals={approvals}
            documentCount={docs.length}
            userRole={currentUser?.role}
          />

          <Card eyebrow="التسلسل" title="سجل العقد" pad={false}>
            <ol className="max-h-[340px] overflow-y-auto p-4">
              {logs.length === 0 && <li className="py-4 text-center text-xs text-stone-muted">لا سجل بعد.</li>}
              {logs.map((l, i) => (
                <li key={l.id} className="relative flex gap-3 pb-4 last:pb-0">
                  {i !== logs.length - 1 && <span className="absolute right-[7px] top-4 h-full w-px bg-sand-200" />}
                  <span className="relative mt-1 size-[15px] shrink-0 rounded-full border-2 border-white" style={{ background: meta.color }} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[0.78rem] leading-relaxed text-ink-800">{l.description}</p>
                    <p className="mt-0.5 text-[0.66rem] text-stone-muted">
                      {l.actor} · {fmtShortDate(l.createdAt)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>

          <Card eyebrow="إجراءات إدارية" title="الحذف والمنطقة المحظورة">
            <p className="text-[0.75rem] leading-relaxed text-stone-muted">
              حذف العقد يزيل جدول الدفعات والمهام المرتبطة به نهائيًا. يُفضَّل استخدام حالة «مفسوخ» أو «منتهي» للحفاظ على السجل التاريخي.
            </p>
            <div className="mt-3">
              <ContractDelete contract={contract} />
            </div>
          </Card>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sand-200 bg-white/60 px-4 py-3 text-[0.72rem] text-stone-muted">
        <p>
          الحالات المتاحة: {CONTRACT_STATUSES.map((x) => x.ar).join(" · ")}
        </p>
        <p className="tabular">آخر تحديث للعقد: {fmtDate(contract.updatedAt)}</p>
      </div>
    </div>
  );
}


