import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { clients, contracts, etaSubmissions, invoices } from "@/db/schema";
import { EtaPreviewButton, EtaStatusChip, EtaSubmitButton } from "@/components/governance-panels";
import { etaConfig } from "@/lib/eta";
import { ensureSettings } from "@/lib/data";
import { getCurrentUser } from "@/lib/auth";
import { canEdit, hasLevel, invoiceStatus, sectorOf } from "@/lib/domain";
import { fmtDate, fmtMoney, fmtNumber, fmtShortDate, n } from "@/lib/format";
import { fmtEgpCompact, toEGP } from "@/lib/money";
import { getRates } from "@/lib/rates";
import { Card, Empty, OptChip, PageHead, Stat } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { ExportButton } from "@/components/report-tools";
import { EgpSummary, InvoiceActions, ManualInvoiceButton } from "@/components/finance-panels";

export const dynamic = "force-dynamic";
export const metadata = { title: "الفواتير والضرائب" };

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ sector?: string; status?: string; q?: string }>;
}) {
  const sp = await searchParams;
  const sector = sp.sector ?? "all";
  const [user, settings, rates] = await Promise.all([getCurrentUser(), ensureSettings(), getRates()]);

  const rows = await db
    .select({ i: invoices, clientName: clients.name, contractCode: contracts.code, contractTitle: contracts.title, sector: contracts.sector })
    .from(invoices)
    .leftJoin(clients, eq(invoices.clientId, clients.id))
    .leftJoin(contracts, eq(invoices.contractId, contracts.id))
    .orderBy(desc(invoices.issueDate), desc(invoices.id));

  const q = (sp.q ?? "").trim();
  const filtered = rows.filter((r) => {
    if (sector !== "all" && r.sector !== sector) return false;
    if (sp.status && sp.status !== "all" && r.i.status !== sp.status) return false;
    if (q && !`${r.i.number} ${r.clientName ?? ""} ${r.contractCode ?? ""} ${r.i.notes ?? ""}`.includes(q)) return false;
    return true;
  });

  const issued = filtered.filter((r) => r.i.status === "issued" || r.i.status === "paid");
  const totalEgp = filtered.filter((r) => r.i.status !== "void").reduce((s, r) => s + toEGP(r.i.total, r.i.currency, rates), 0);
  const vatEgp = filtered.filter((r) => r.i.status !== "void").reduce((s, r) => s + toEGP(r.i.vatAmount, r.i.currency, rates), 0);
  const paidEgp = filtered.filter((r) => r.i.status === "paid").reduce((s, r) => s + toEGP(r.i.total, r.i.currency, rates), 0);

  const contractOpts = await db.select({ id: contracts.id, code: contracts.code, title: contracts.title, currency: contracts.currency }).from(contracts).orderBy(contracts.code);
  const canFinance = hasLevel(user?.role, "accountant");
  const cfg = etaConfig();
  const submissions = await db.select().from(etaSubmissions);
  const subByInvoice = new Map(submissions.map((s) => [s.invoiceId, s]));

  return (
    <div className="mx-auto max-w-[1500px]">
      <PageHead
        eyebrow="الدورة المستندية المالية"
        title="الفواتير والضرائب"
        description={`فواتير ضريبية صادرة عن عقود المجموعة بنسبة ضريبة ${settings.vatRate}٪، مع توحيد القيم بالجنيه المصري عبر أسعار الصرف المعتمدة.`}
        meta={<EgpSummary rows={filtered.map((r) => r.i)} rates={rates} />}
        actions={
          <>
            <ExportButton
              filename="sawa-invoices.csv"
              header={["رقم الفاتورة", "العميل", "العقد", "القطاع", "الإصدار", "الاستحقاق", "العملة", "قبل الضريبة", "نسبة الضريبة", "قيمة الضريبة", "الإجمالي", "بالجنيه المصري", "الحالة"]}
              rows={filtered.map((r) => [
                r.i.number,
                r.clientName ?? "",
                r.contractCode ?? "",
                sectorOf(r.sector ?? "food").ar,
                r.i.issueDate,
                r.i.dueDate,
                r.i.currency,
                n(r.i.subtotal),
                `${n(r.i.vatRate)}%`,
                n(r.i.vatAmount),
                n(r.i.total),
                Math.round(toEGP(r.i.total, r.i.currency, rates)),
                invoiceStatus(r.i.status).ar,
              ])}
            />
            {canFinance && <ManualInvoiceButton contracts={contractOpts} />}
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="عدد الفواتير" value={fmtNumber(filtered.length)} icon="print" hint={`${issued.length} صادرة أو مسددة`} />
        <Stat label="الإجمالي (موحّد بالجنيه)" value={fmtEgpCompact(totalEgp)} icon="money" tone="#1F6F4A" tint="#E8F3EC" />
        <Stat label="ضريبة القيمة المضافة" value={fmtEgpCompact(vatEgp)} icon="layers" tone="#B4682F" tint="#F7EDE2" hint={`نسبة الإعداد ${settings.vatRate}٪`} />
        <Stat label="المسدَّد" value={fmtEgpCompact(paidEgp)} icon="check" tone="#2F5D8C" tint="#E7EEF6" hint={`${totalEgp > 0 ? Math.round((paidEgp / totalEgp) * 100) : 0}٪ من الإجمالي`} />
      </div>

      <Card pad={false}>
        {filtered.length === 0 ? (
          <Empty
            title="لا فواتير بعد"
            hint="أصدر فاتورة من دفعة مستحقة داخل صفحة العقد، أو أنشئ فاتورة يدوية من الأعلى."
            icon="print"
            action={<Link href="/payments" className="btn btn-ghost btn-sm">الذهاب إلى الدفعات</Link>}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] border-collapse">
              <thead>
                <tr>
                  {["الفاتورة", "العميل / العقد", "القطاع", "الإصدار", "الاستحقاق", "قبل الضريبة", "الضريبة", "الإجمالي", "بالجنيه", "الحالة", "منظومة ETA", ""].map((h) => (
                    <th key={h} className="th">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => {
                  const meta = sectorOf(r.sector ?? "food");
                  return (
                    <tr key={r.i.id} className="row-hover border-b border-sand-100 last:border-0">
                      <td className="td">
                        <span className="tabular block text-[0.82rem] font-semibold text-ink-900">{r.i.number}</span>
                        {r.i.notes && <span className="mt-0.5 block max-w-[220px] truncate text-[0.68rem] text-stone-muted">{r.i.notes}</span>}
                      </td>
                      <td className="td">
                        <span className="block max-w-[200px] truncate text-[0.8rem] font-medium text-ink-800">{r.clientName ?? "—"}</span>
                        {r.contractCode && (
                          <Link href={`/contracts/${r.i.contractId}`} className="tabular mt-0.5 block text-[0.68rem] text-brand-500 hover:underline">
                            {r.contractCode}
                          </Link>
                        )}
                      </td>
                      <td className="td">
                        <span className="chip" style={{ background: meta.tint, color: meta.color }}>
                          <Icon name={meta.id === "food" ? "wheat" : meta.id === "automotive" ? "car" : meta.id === "real_estate" ? "building" : "fuel"} className="size-3" />
                          {meta.ar}
                        </span>
                      </td>
                      <td className="td tabular text-[0.76rem] text-stone-muted">{fmtShortDate(r.i.issueDate)}</td>
                      <td className="td tabular text-[0.76rem] text-stone-muted">{fmtShortDate(r.i.dueDate)}</td>
                      <td className="td tabular text-[0.82rem]">{fmtMoney(r.i.subtotal, r.i.currency)}</td>
                      <td className="td tabular text-[0.82rem] text-copper-500">
                        {fmtMoney(r.i.vatAmount, r.i.currency)}
                        <span className="block text-[0.64rem] text-stone-muted">{n(r.i.vatRate)}٪</span>
                      </td>
                      <td className="td tabular text-[0.84rem] font-semibold">{fmtMoney(r.i.total, r.i.currency)}</td>
                      <td className="td tabular text-[0.78rem] text-stone-muted">{fmtEgpCompact(toEGP(r.i.total, r.i.currency, rates))}</td>
                      <td className="td">
                        <OptChip opt={invoiceStatus(r.i.status)} />
                      </td>
                      <td className="td">
                        <div className="flex flex-col items-end gap-1.5">
                          <EtaStatusChip submission={subByInvoice.get(r.i.id) ?? null} />
                          {canFinance && (
                            <div className="flex items-center gap-1">
                              <EtaSubmitButton invoiceId={r.i.id} submission={subByInvoice.get(r.i.id) ?? null} />
                              <EtaPreviewButton invoiceId={r.i.id} number={r.i.number} />
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="td">
                        <InvoiceActions invoice={r.i} canEdit={canFinance} canDelete={canEdit(user?.role) && hasLevel(user?.role, "manager")} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="mt-4" eyebrow="التكامل الحكومي" title="منظومة الفاتورة الإلكترونية المصرية (ETA)" subtitle="الإرسال الفعلي يحتاج مفاتيح مصلحة الضرائب المصرية — بدونها يُبنى ملف الفاتورة ويُحفظ في الطابور جاهزًا للإرسال">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { l: "البيئة", v: cfg.environment === "prod" ? "الإنتاج (prod)" : "الاختبار (preprod)", ok: true },
            { l: "نقطة الاتصال", v: cfg.baseUrl.replace("https://", ""), ok: true },
            { l: "الرقم الضريبي للمُصدِر", v: cfg.tin || "غير مضبوط (ETA_TIN)", ok: Boolean(cfg.tin) },
            { l: "كود النشاط", v: cfg.activityCode || "افتراضي 1060101", ok: Boolean(cfg.activityCode) },
            { l: "معرّف العميل", v: cfg.clientId ? "مضبوط" : "ETA_CLIENT_ID مفقود", ok: Boolean(cfg.clientId) },
            { l: "سر العميل", v: cfg.clientSecret ? "مضبوط" : "ETA_CLIENT_SECRET مفقود", ok: Boolean(cfg.clientSecret) },
            { l: "خدمة التوقيع PKCS#7", v: cfg.signerUrl ? "مفعّلة" : "غير مفعّلة (ETA_SIGNER_URL)", ok: Boolean(cfg.signerUrl) },
            { l: "استقبال الحالة (Webhook)", v: cfg.callbackUrl || "/api/eta/callback", ok: true },
          ].map((x) => (
            <div key={x.l} className="flex items-start gap-2 rounded-xl border border-sand-200 px-3 py-2">
              <Icon name={x.ok ? "check" : "alert"} className={`mt-0.5 size-3.5 shrink-0 ${x.ok ? "text-brand-500" : "text-warn-500"}`} />
              <div className="min-w-0">
                <p className="text-[0.68rem] text-stone-muted">{x.l}</p>
                <p dir="ltr" className="truncate text-right font-mono text-[0.72rem] text-ink-800">
                  {x.v}
                </p>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-3 border-t border-sand-200 pt-2.5 text-[0.72rem] leading-relaxed text-stone-muted">
          التسلسل: بناء ملف الفاتورة بصيغة ETA v1.1 → التحقق من اكتمال البيانات → التوقيع عبر خدمة التوقيع → الإرسال إلى <span dir="ltr" className="font-mono">/api/v1/documentsubmissions</span> → متابعة الحالة عبر الاستعلام أو Webhook. عدد محاولات الإرسال المسجّلة: {fmtNumber(submissions.length)} · آخر تحديث لأسعار الصرف {fmtDate(new Date())}.
        </p>
      </Card>
    </div>
  );
}
