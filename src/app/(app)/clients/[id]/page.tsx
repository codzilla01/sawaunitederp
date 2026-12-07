import Link from "next/link";
import { notFound } from "next/navigation";
import { getClientBundle, getClientOptions, getTeam } from "@/lib/data";
import { fmtCompact, fmtDate, fmtMoney, fmtNumber, fmtShortDate, n, relativeDays } from "@/lib/format";
import { CLIENT_KINDS, LEAD_SOURCES, clientStatus, contractStatus, kindLabel, labelOf, sectorOf } from "@/lib/domain";
import { durationLabel } from "@/lib/schedule";
import { Card, Chip, Empty, KeyValue, OptChip, PageHead, Progress, SectorTag, Stat, TableShell, sectorIcon } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { ClientToolbar, EntityTasks } from "@/components/detail-panels";
import { DocumentsPanel } from "@/components/DocumentsPanel";
import { getCurrentUser } from "@/lib/auth";
import { canDelete, canEdit } from "@/lib/domain";
import { db } from "@/db";
import { documents } from "@/db/schema";
import { and, eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const bundle = await getClientBundle(Number(id));
  return { title: bundle ? bundle.client.name : "العميل" };
}

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const bundle = await getClientBundle(Number(id));
  if (!bundle) notFound();
  const { client, owner, contracts, payments, leads, tasks, logs } = bundle;
  const [team, clientOpts, docs, currentUser] = await Promise.all([
    getTeam(),
    getClientOptions(),
    db.select().from(documents).where(and(eq(documents.entityType, "client"), eq(documents.entityId, client.id))).orderBy(documents.createdAt),
    getCurrentUser(),
  ]);
  const meta = sectorOf(client.sector);
  const today = new Date().toISOString().slice(0, 10);

  const totalValue = contracts.reduce((s, c) => s + n(c.totalValue), 0);
  const collected = payments.reduce((s, p) => s + n(p.paidAmount), 0);
  const scheduled = payments.filter((p) => p.status !== "cancelled").reduce((s, p) => s + n(p.amount), 0);
  const outstanding = Math.max(0, scheduled - collected);
  const overdue = payments
    .filter((p) => p.status !== "cancelled" && p.dueDate < today && n(p.amount) - n(p.paidAmount) > 0)
    .reduce((s, p) => s + (n(p.amount) - n(p.paidAmount)), 0);
  const active = contracts.filter((c) => c.status === "active" || c.status === "on_hold");
  const upcoming = payments
    .filter((p) => p.status !== "cancelled" && n(p.amount) - n(p.paidAmount) > 0)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 6);

  return (
    <div className="mx-auto max-w-[1400px]">
      <div className="mb-3 flex items-center gap-2 text-[0.75rem] text-stone-muted">
        <Link href="/clients" className="hover:text-brand-500">
          العملاء والشركاء
        </Link>
        <Icon name="chevron" className="size-3 rotate-180" />
        <span className="text-ink-800">{client.name}</span>
      </div>

      <PageHead
        eyebrow={`${meta.ar} — ${meta.brand}`}
        title={client.name}
        description={client.notes ?? client.legalName ?? "لا توجد ملاحظات مسجّلة على هذا الملف."}
        meta={
          <>
            <OptChip opt={clientStatus(client.status)} />
            <SectorTag sector={meta} />
            <Chip color="#6F6A5E" tint="#EFEDE6">
              <Icon name="clients" className="size-3" />
              {labelOf(CLIENT_KINDS, client.kind)}
            </Chip>
            <Chip color={client.grade === "A" ? "#B4682F" : "#6F6A5E"} tint={client.grade === "A" ? "#F7EDE2" : "#EFEDE6"}>
              <Icon name="spark" className="size-3" />
              تقييم {client.grade}
            </Chip>
            <span className="chip bg-white text-stone-muted">
              <Icon name="pin" className="size-3" />
              {client.city || "—"}، {client.country}
            </span>
          </>
        }
        actions={<ClientToolbar client={client} team={team} clients={clientOpts} />}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="إجمالي التعاقدات" value={fmtNumber(contracts.length)} icon="contract" hint={`${active.length} ساري`} />
        <Stat label="قيمة المحفظة" value={fmtCompact(totalValue)} icon="layers" tone="#0E1512" tint="#EAEDF2" hint="مجموع قيم العقود المرتبطة" />
        <Stat label="المحصَّل" value={fmtCompact(collected)} icon="money" tone="#1F6F4A" tint="#E8F3EC" hint={`${scheduled > 0 ? Math.round((collected / scheduled) * 100) : 0}٪ من المجدول`} />
        <Stat label="المتبقي" value={fmtCompact(outstanding)} icon="payments" tone="#B4682F" tint="#F7EDE2" hint={`${payments.length} دفعة`} />
        <Stat label="متأخرات" value={fmtCompact(overdue)} icon="alert" tone={overdue > 0 ? "#9C2F2F" : "#6F6A5E"} tint={overdue > 0 ? "#F8E7E7" : "#EFEDE6"} hint={overdue > 0 ? "يتطلب متابعة تحصيل" : "لا متأخرات"} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card
            eyebrow="المحفظة"
            title="تعاقدات العميل"
            subtitle={`${contracts.length} عقدًا · ${fmtMoney(totalValue, "EGP")} إجمالي القيمة`}
            pad={false}
          >
            {contracts.length === 0 ? (
              <Empty title="لا تعاقدات بعد" hint="أنشئ أول عقد مع هذه الجهة من شريط الإجراءات أعلاه." icon="contract" />
            ) : (
              <TableShell
                head={["العقد", "النوع", "المدة", "القيمة", "التحصيل", "الحالة"]}
                className="[&_table]:min-w-[640px]"
              >
                {contracts.map((c) => {
                  const cp = payments.filter((p) => p.contractId === c.id);
                  const col = cp.reduce((s, p) => s + n(p.paidAmount), 0);
                  const ratio = n(c.totalValue) > 0 ? (col / n(c.totalValue)) * 100 : 0;
                  return (
                    <tr key={c.id} className="row-hover border-b border-sand-100 last:border-0">
                      <td className="td">
                        <Link href={`/contracts/${c.id}`} className="block max-w-[260px] truncate text-[0.84rem] font-semibold text-ink-900 hover:text-brand-500">
                          {c.title}
                        </Link>
                        <span className="tabular mt-0.5 block text-[0.68rem] text-stone-muted">{c.code}</span>
                      </td>
                      <td className="td text-[0.78rem] text-stone-muted">{kindLabel(c.sector, c.kind)}</td>
                      <td className="td">
                        <span className="tabular block text-[0.74rem] text-ink-800">
                          {fmtShortDate(c.startDate)} → {fmtShortDate(c.endDate)}
                        </span>
                        <span className="mt-0.5 block text-[0.66rem] text-stone-muted">{durationLabel(c.startDate, c.endDate)}</span>
                      </td>
                      <td className="td tabular text-[0.84rem] font-semibold">{fmtMoney(c.totalValue, c.currency)}</td>
                      <td className="td min-w-[110px]">
                        <p className="tabular mb-1 text-[0.7rem] text-brand-500">{Math.round(ratio)}٪</p>
                        <Progress value={ratio} height={5} />
                      </td>
                      <td className="td">
                        <OptChip opt={contractStatus(c.status)} />
                      </td>
                    </tr>
                  );
                })}
              </TableShell>
            )}
          </Card>

          <Card eyebrow="الخزينة" title="الاستحقاقات القادمة" subtitle="أقرب الدفعات غير المسددة على مستوى كل العقود" pad={false}>
            {upcoming.length === 0 ? (
              <Empty title="لا استحقاقات مفتوحة" hint="كل الدفعات مجدولة ومسددة." icon="check" />
            ) : (
              <ul className="divide-y divide-sand-100">
                {upcoming.map((p) => {
                  const rem = Math.max(0, n(p.amount) - n(p.paidAmount));
                  const late = p.dueDate < today;
                  return (
                    <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
                      <span className="grid size-8 shrink-0 place-items-center rounded-[9px]" style={{ background: late ? "#F8E7E7" : "#F7EDE2", color: late ? "#9C2F2F" : "#B4682F" }}>
                        <Icon name="calendar" className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <Link href={`/contracts/${p.contractId}`} className="block truncate text-[0.8rem] font-medium text-ink-800 hover:text-brand-500">
                          {p.label}
                        </Link>
                        <p className="tabular mt-0.5 text-[0.68rem] text-stone-muted">
                          {fmtDate(p.dueDate)} · {relativeDays(p.dueDate)}
                        </p>
                      </div>
                      <span className="tabular shrink-0 text-[0.85rem] font-semibold" style={{ color: late ? "#9C2F2F" : "#1F6F4A" }}>
                        {fmtMoney(rem, p.currency)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card eyebrow="السجل التجاري" title="بيانات الجهة">
            <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
              <KeyValue label="الاسم القانوني">{client.legalName || "—"}</KeyValue>
              <KeyValue label="مسؤول الحساب">{owner?.name ?? "غير محدد"}</KeyValue>
              <KeyValue label="الهاتف" mono>
                {client.phone || "—"}
              </KeyValue>
              <KeyValue label="واتساب" mono>
                {client.whatsapp || "—"}
              </KeyValue>
              <KeyValue label="البريد">{client.email || "—"}</KeyValue>
              <KeyValue label="الموقع">{client.website || "—"}</KeyValue>
              <KeyValue label="الرقم الضريبي" mono>
                {client.taxNumber || "—"}
              </KeyValue>
              <KeyValue label="السجل التجاري" mono>
                {client.commercialRegister || "—"}
              </KeyValue>
              <KeyValue label="العنوان">{client.address || `${client.city || "—"}، ${client.country}`}</KeyValue>
              <KeyValue label="مصدر التعرّف">{labelOf(LEAD_SOURCES, client.source)}</KeyValue>
              <KeyValue label="تاريخ الإضافة">{fmtDate(client.createdAt)}</KeyValue>
              <KeyValue label="آخر تحديث">{fmtShortDate(client.updatedAt)}</KeyValue>
            </div>
          </Card>

          <EntityTasks entityType="client" entityId={client.id} team={team} tasks={tasks} defaultSector={client.sector} title="مهام متابعة العميل" />

          <DocumentsPanel
            entityType="client"
            entityId={client.id}
            docs={docs}
            canUpload={canEdit(currentUser?.role)}
            canRemove={canDelete(currentUser?.role)}
            title="مستندات العميل"
            subtitle="السجل التجاري، البطاقة الضريبية، اتفاقيات السرّية، ومراسلات الاعتماد"
          />

          <Card eyebrow="قناة الطلبات" title="طلبات محوَّلة من هذا الملف" pad={false}>
            {leads.length === 0 ? (
              <Empty title="لا طلبات مرتبطة" icon="leads" />
            ) : (
              <ul className="divide-y divide-sand-100">
                {leads.map((l) => (
                  <li key={l.id} className="px-4 py-2.5">
                    <p className="truncate text-[0.8rem] font-medium text-ink-800">{l.name}</p>
                    <p className="mt-0.5 flex items-center justify-between gap-2 text-[0.68rem] text-stone-muted">
                      <span className="truncate">{labelOf(LEAD_SOURCES, l.source)}</span>
                      <span className="tabular shrink-0">{fmtShortDate(l.createdAt)}</span>
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card eyebrow="الأثر" title="سجل التعاملات" pad={false}>
            <ol className="max-h-[320px] overflow-y-auto p-4">
              {logs.length === 0 && <li className="py-3 text-center text-xs text-stone-muted">لا سجل بعد.</li>}
              {logs.map((l, i) => (
                <li key={l.id} className="relative flex gap-3 pb-3.5 last:pb-0">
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

          <Card className="bg-ink-900 text-sand-100" eyebrow="تواصل سريع" title="قنوات المجموعة">
            <div className="grid grid-cols-2 gap-2">
              <a href={`https://wa.me/${(client.whatsapp || client.phone || "").replace(/[^\d]/g, "")}`} target="_blank" rel="noreferrer" className="btn btn-sm bg-white/10 text-sand-50 hover:bg-white/16">
                <Icon name="whatsapp" className="size-3.5" />
                واتساب
              </a>
              <a href={`mailto:${client.email ?? ""}`} className="btn btn-sm bg-white/10 text-sand-50 hover:bg-white/16">
                <Icon name="mail" className="size-3.5" />
                بريد
              </a>
            </div>
            <p className="mt-3 text-[0.7rem] leading-relaxed text-sand-200/70">
              قطاع {meta.ar} — {meta.brand} · {meta.site}
            </p>
            <span className="mt-2 flex items-center gap-2 text-sand-200/80">
              <Icon name={sectorIcon(client.sector)} className="size-4" />
              <span className="text-[0.72rem]">ضمن منظومة سوا يونايتد الموحّدة</span>
            </span>
          </Card>
        </div>
      </div>
    </div>
  );
}
