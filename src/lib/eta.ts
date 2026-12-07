/**
 * طبقة التكامل مع منظومة الفاتورة الإلكترونية المصرية (ETA — Egyptian Tax Authority).
 *  المفاتيح: ETA_CLIENT_ID · ETA_CLIENT_SECRET · ETA_ENV (preprod|prod)
 *            ETA_TIN · ETA_BRANCH_ID · ETA_ACTIVITY_CODE
 *            ETA_SIGNER_URL (خدمة توقيع خارجية PKCS#7 — اختيارية)
 *            ETA_CALLBACK_URL (اختياري)
 *
 *  دوال بناء المستند نقية (بدون شبكة) لتكون قابلة للاختبار الآلي.
 */

export type EtaEnvironment = "preprod" | "prod";

export type EtaParty = {
  name: string;
  tin?: string;
  type?: "B" | "P" | "F"; // B منشأة · P فرد · F أجنبي
  country?: string;
  governor?: string;
  city?: string;
  street?: string;
  buildingNumber?: string;
  postalCode?: string;
  roomNumber?: string;
};

export type EtaLine = {
  internalCode: string;
  codeType?: "GS1" | "EGS";
  description: string;
  unitType: string;
  quantity: number;
  unitValue: number;
  discount?: number;
  taxRate?: number;
  taxType?: string;
};

export type EtaDocumentInput = {
  internalId: string;
  issueDate: string;
  invoiceActivityType: string;
  invoiceType?: "C" | "E" | "T";
  issuer: EtaParty;
  receiver: EtaParty;
  currency: string;
  exchangeRate?: number;
  lines: EtaLine[];
  paymentTermsDays?: number;
  references?: string[];
  proformaInvoiceNumber?: string;
};

export const ETA_URLS: Record<EtaEnvironment, string> = {
  preprod: "https://api.preprod.invoicing.eta.gov.eg",
  prod: "https://api.invoicing.eta.gov.eg",
};

export type EtaConfig = {
  configured: boolean;
  environment: EtaEnvironment;
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  tin: string;
  branchId: string;
  activityCode: string;
  signerUrl: string;
  callbackUrl: string;
  missing: string[];
};

export function etaConfig(): EtaConfig {
  const environment = (process.env.ETA_ENV === "prod" ? "prod" : "preprod") as EtaEnvironment;
  const required = {
    ETA_CLIENT_ID: process.env.ETA_CLIENT_ID ?? "",
    ETA_CLIENT_SECRET: process.env.ETA_CLIENT_SECRET ?? "",
    ETA_TIN: process.env.ETA_TIN ?? "",
    ETA_BRANCH_ID: process.env.ETA_BRANCH_ID ?? "0",
    ETA_ACTIVITY_CODE: process.env.ETA_ACTIVITY_CODE ?? "",
  };
  const missing = Object.entries(required)
    .filter(([, v]) => !v)
    .map(([k]) => k);
  return {
    configured: missing.length === 0,
    environment,
    baseUrl: ETA_URLS[environment],
    clientId: required.ETA_CLIENT_ID!,
    clientSecret: required.ETA_CLIENT_SECRET!,
    tin: required.ETA_TIN!,
    branchId: required.ETA_BRANCH_ID!,
    activityCode: required.ETA_ACTIVITY_CODE!,
    signerUrl: process.env.ETA_SIGNER_URL ?? "",
    callbackUrl: process.env.ETA_CALLBACK_URL ?? "",
    missing,
  };
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/** تاريخ ETA المطلوب: ISO 8601 بصيغة UTC */
export function toEtaDate(isoDate: string, time = "09:00:00") {
  const d = isoDate.slice(0, 10);
  return `${d}T${time}Z`;
}

export type EtaLineTotals = {
  netSale: number;
  salesDiscount: number;
  totalSale: number;
  taxAmount: number;
  total: number;
};

/** حساب بنود الفاتورة — دالة نقية قابلة للاختبار */
export function lineTotals(line: Pick<EtaLine, "quantity" | "unitValue" | "discount" | "taxRate">): EtaLineTotals {
  const gross = round2(Math.max(0, line.quantity) * Math.max(0, line.unitValue));
  const salesDiscount = round2(Math.min(gross, Math.max(0, line.discount ?? 0)));
  const netSale = round2(gross - salesDiscount);
  const taxAmount = round2(netSale * ((line.taxRate ?? 0) / 100));
  return { netSale, salesDiscount, totalSale: netSale, taxAmount, total: round2(netSale + taxAmount) };
}

export type EtaTotals = { totalSalesAmount: number; netAmount: number; taxTotals: { taxType: string; amount: number }[]; totalAmount: number };

export function documentTotals(lines: EtaLine[]): EtaTotals {
  const perTax: Record<string, number> = {};
  let net = 0;
  for (const l of lines) {
    const t = lineTotals(l);
    net = round2(net + t.totalSale);
    const type = l.taxType ?? "VAT";
    perTax[type] = round2((perTax[type] ?? 0) + t.taxAmount);
  }
  const taxTotals = Object.entries(perTax).map(([taxType, amount]) => ({ taxType, amount }));
  const tax = round2(taxTotals.reduce((s, t) => s + t.amount, 0));
  return { totalSalesAmount: net, netAmount: net, taxTotals, totalAmount: round2(net + tax) };
}

function addressOf(p: EtaParty) {
  return {
    ...(p.buildingNumber ? { buildingNumber: p.buildingNumber } : {}),
    ...(p.street ? { street: p.street } : {}),
    ...(p.city ? { city: p.city } : {}),
    ...(p.governor ? { governor: p.governor } : {}),
    ...(p.postalCode ? { postalCode: p.postalCode } : {}),
    ...(p.roomNumber ? { roomNumber: p.roomNumber } : {}),
    country: (p.country ?? "EG").slice(0, 2).toUpperCase(),
  };
}

/** بناء مستند الفاتورة بصيغة ETA v1.1 — دالة نقية قابلة للاختبار */
export function buildEtaDocument(input: EtaDocumentInput) {
  const totals = documentTotals(input.lines);
  const issuerIsOrg = Boolean(input.issuer.tin);
  const receiverType = input.receiver.type ?? (input.receiver.tin ? "B" : "P");

  return {
    issuer: {
      address: addressOf(input.issuer),
      type: issuerIsOrg ? "B" : "P",
      id: input.issuer.tin ?? "",
      name: input.issuer.name,
    },
    receiver: {
      address: addressOf(input.receiver),
      type: receiverType,
      ...(input.receiver.tin ? { id: input.receiver.tin } : {}),
      name: input.receiver.name,
    },
    documentType: {
      version: "1.1",
      invoice: {
        ...(input.proformaInvoiceNumber ? { proformaInvoiceNumber: input.proformaInvoiceNumber } : {}),
        issueDate: toEtaDate(input.issueDate),
        invoiceActivityType: input.invoiceActivityType,
        invoiceType: input.invoiceType ?? "E",
        currency: input.currency.toUpperCase(),
        ...(input.exchangeRate && input.exchangeRate !== 1 ? { exchangeRate: input.exchangeRate } : {}),
        internalId: input.internalId,
        ...(input.paymentTermsDays ? { paymentTerms: { paymentTermsType: "EG-1", paymentTermsDays: input.paymentTermsDays } } : {}),
        ...(input.references?.length ? { references: input.references.map((r) => ({ internalId: r })) } : {}),
        invoiceLines: input.lines.map((l, i) => {
          const t = lineTotals(l);
          return {
            description: l.description,
            itemType: l.codeType ?? "EGS",
            itemCode: l.internalCode,
            unitType: l.unitType || "EA",
            quantity: l.quantity,
            internalCode: String(i + 1),
            salesDiscount: t.salesDiscount,
            netSale: t.netSale,
            unitValue: { currencySold: input.currency.toUpperCase(), amountEGP: round2(l.unitValue * (input.exchangeRate ?? 1)), amountSold: round2(l.unitValue) },
            totalSale: t.totalSale,
            taxableItems: [{ taxType: l.taxType ?? "VAT", amount: t.taxAmount, subType: "", rate: l.taxRate ?? 0 }],
            total: t.total,
          };
        }),
        totalDiscountAmount: round2(totals.totalSalesAmount - totals.netAmount),
        totalSalesAmount: totals.totalSalesAmount,
        netAmount: totals.netAmount,
        taxTotals: totals.taxTotals,
        totalAmount: totals.totalAmount,
        extraDiscountAmount: 0,
      },
    },
  };
}

export function buildSubmissionPayload(docs: ReturnType<typeof buildEtaDocument>[]) {
  return { documents: docs };
}

/** التحقق المبدئي من المستند قبل الإرسال — دالة نقية */
export function validateEtaDocument(doc: EtaDocumentInput): string[] {
  const errors: string[] = [];
  if (!doc.internalId) errors.push("الرقم الداخلي للفاتورة مفقود");
  if (!doc.issuer.tin) errors.push("الرقم الضريبي للمُصدِر مفقود");
  if (!doc.issuer.name) errors.push("اسم المُصدِر مفقود");
  if (!doc.receiver.name) errors.push("اسم المستلم مفقود");
  if (!doc.invoiceActivityType) errors.push("كود نشاط الفاتورة (invoiceActivityType) مفقود");
  if (!doc.lines.length) errors.push("لا بنود في الفاتورة");
  if (doc.lines.some((l) => !l.description)) errors.push("وصف البند مطلوب لكل بند");
  if (doc.lines.some((l) => l.quantity <= 0)) errors.push("الكمية يجب أن تكون أكبر من صفر");
  const totals = documentTotals(doc.lines);
  if (totals.totalAmount <= 0) errors.push("إجمالي الفاتورة يجب أن يكون أكبر من صفر");
  if (!/^\d{4}-\d{2}-\d{2}/.test(doc.issueDate)) errors.push("تاريخ الإصدار غير صالح");
  return errors;
}

/* ------------------------------ الشبكة (خادم فقط) ------------------------------ */

let cachedToken: { value: string; expiresAt: number } | null = null;

export async function etaToken(): Promise<string | null> {
  const cfg = etaConfig();
  if (!cfg.configured) return null;
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  try {
    const res = await fetch(`${cfg.baseUrl}/connect/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        scope: "InvoicingAPI",
        grant_type: "client_credentials",
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) return null;
    cachedToken = { value: data.access_token, expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000 };
    return cachedToken.value;
  } catch {
    return null;
  }
}

/**
 * التوقيع الإلكتروني: تُرسل الحمولة إلى خدمة توقيع خارجية (HSM/Token Service) إن وُجدت.
 * بدونها يُرسل المستند غير موقّع (مقبول في بيئة الاختبار preprod فقط).
 */
export async function signPayload(payload: string): Promise<{ signed: boolean; signature?: string; error?: string }> {
  const cfg = etaConfig();
  if (!cfg.signerUrl) return { signed: false, error: "خدمة التوقيع (ETA_SIGNER_URL) غير مضبوطة" };
  try {
    const res = await fetch(cfg.signerUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(process.env.ETA_SIGNER_TOKEN ? { Authorization: `Bearer ${process.env.ETA_SIGNER_TOKEN}` } : {}) },
      body: JSON.stringify({ data: payload, format: "PKCS7" }),
    });
    if (!res.ok) return { signed: false, error: `خدمة التوقيع ${res.status}` };
    const data = (await res.json()) as { signature?: string; signedPayload?: string };
    const signature = data.signature ?? data.signedPayload;
    if (!signature) return { signed: false, error: "استجابة خدمة التوقيع بلا توقيع" };
    return { signed: true, signature };
  } catch (e) {
    return { signed: false, error: e instanceof Error ? e.message : "تعذّر التوقيع" };
  }
}

export async function submitDocuments(payload: unknown, signature?: string) {
  const cfg = etaConfig();
  const token = await etaToken();
  if (!token) return { ok: false, error: "تعذّر الحصول على رمز الوصول — تحقق من مفاتيح ETA" };
  try {
    const res = await fetch(`${cfg.baseUrl}/api/v1/documentsubmissions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...(signature ? { "X-ETA-Signature": signature } : {}),
      },
      body: JSON.stringify(payload),
    });
    const body = await res.text();
    if (!res.ok) return { ok: false, status: res.status, body };
    return { ok: true, status: res.status, body };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "فشل الاتصال بمنظومة ETA" };
  }
}

export async function documentStatus(etaUuid: string) {
  const cfg = etaConfig();
  const token = await etaToken();
  if (!token) return { ok: false, error: "لا يوجد رمز وصول" };
  try {
    const res = await fetch(`${cfg.baseUrl}/api/v1/documents/state/${encodeURIComponent(etaUuid)}/state`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = await res.text();
    return { ok: res.ok, status: res.status, body };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "فشل الاستعلام" };
  }
}

export const ETA_STATUS_AR: Record<string, string> = {
  queued: "بانتظار الإرسال",
  submitted: "أُرسلت للمنظومة",
  accepted: "مقبولة",
  rejected: "مرفوضة",
  failed: "فشل الإرسال",
  invalid: "بيانات غير صالحة",
};
