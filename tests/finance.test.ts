import { describe, expect, it } from "vitest";
import { buildSchedule, durationLabel } from "@/lib/schedule";
import { FALLBACK_RATES, convert, fmtEgpCompact, toEGP, withVat } from "@/lib/money";
import { isOverdue, paymentState } from "@/lib/payments";
import { buildEtaDocument, documentTotals, etaConfig, lineTotals, toEtaDate, validateEtaDocument } from "@/lib/eta";
import { n } from "@/lib/format";

const base = { startDate: "2026-01-01", endDate: "2026-12-31", currency: "EGP" };

describe("جداول الدفعات", () => {
  it("السداد المقدم ينتج دفعة واحدة بكامل القيمة", () => {
    const rows = buildSchedule({ ...base, totalValue: 1_000_000, paymentTerms: "upfront", installments: 12 });
    expect(rows).toHaveLength(1);
    expect(Number(rows[0]!.amount)).toBe(1_000_000);
    expect(rows[0]!.dueDate).toBe("2026-01-01");
  });

  it("12 دفعة شهرية مجموعها يساوي قيمة العقد تمامًا", () => {
    const rows = buildSchedule({ ...base, totalValue: 1_200_000, paymentTerms: "monthly", installments: 12 });
    expect(rows).toHaveLength(12);
    const sum = rows.reduce((s, r) => s + Number(r.amount), 0);
    expect(Math.abs(sum - 1_200_000)).toBeLessThan(0.01);
  });

  it("لا يزيد عدد الدفعات عن ما تتسع له مدة العقد (ربع سنوي)", () => {
    const rows = buildSchedule({ ...base, totalValue: 400_000, paymentTerms: "quarterly", installments: 12 });
    expect(rows.length).toBeLessThanOrEqual(4);
  });

  it("القيمة الصفرية لا تنتج دفعات", () => {
    expect(buildSchedule({ ...base, totalValue: 0, paymentTerms: "monthly", installments: 12 })).toHaveLength(0);
  });

  it("القيمة غير القابلة للقسمة تُوزَّع بلا فقدان قروش", () => {
    const rows = buildSchedule({ ...base, totalValue: 1000, paymentTerms: "monthly", installments: 3 });
    const sum = rows.reduce((s, r) => s + Number(r.amount), 0);
    expect(Math.abs(sum - 1000)).toBeLessThan(0.001);
  });

  it("تواريخ الاستحقاق تتصاعد شهريًا", () => {
    const rows = buildSchedule({ ...base, totalValue: 120_000, paymentTerms: "monthly", installments: 4 });
    expect(rows.map((r) => r.dueDate)).toEqual(["2026-01-01", "2026-02-01", "2026-03-01", "2026-04-01"]);
  });

  it("حساب المدة الزمنية", () => {
    expect(durationLabel("2026-01-01", "2026-07-01")).toBe("6 شهر");
    expect(durationLabel("2026-01-01", "2028-01-01")).toBe("2 سنة");
  });
});

describe("الضرائب والعملات", () => {
  it("ضريبة 14٪ تُحتسب وتُجمّع صحيحًا", () => {
    const r = withVat(250_000, 14);
    expect(r.vat).toBe(35_000);
    expect(r.total).toBe(285_000);
  });

  it("تقريب الضريبة لأقرب قرشين", () => {
    expect(withVat(333.333, 14).vat).toBe(46.67);
  });

  it("تحويل العملات إلى الجنيه", () => {
    expect(toEGP(1000, "USD", FALLBACK_RATES)).toBe(48_500);
    expect(toEGP(500, "XXX", FALLBACK_RATES)).toBe(500);
    expect(Math.round(convert(100, "USD", "EGP", FALLBACK_RATES))).toBe(4850);
  });

  it("تنسيق مختصر بالجنيه", () => {
    expect(fmtEgpCompact(1_390_800)).toContain("م ج.م");
    expect(fmtEgpCompact(750)).toContain("ج.م");
  });

  it("قراءة الأرقام من نصوص قاعدة البيانات", () => {
    expect(n("12.50")).toBe(12.5);
    expect(n("")).toBe(0);
    expect(n(null)).toBe(0);
  });
});

describe("حالات الدفعات", () => {
  const p = (o: Partial<Parameters<typeof paymentState>[0]>) =>
    paymentState({ status: "pending", dueDate: "2030-01-01", amount: "100", paidAmount: "0", ...o } as never);

  it("مسددة بالكامل", () => expect(p({ paidAmount: "100" }).key).toBe("paid"));
  it("سداد جزئي", () => expect(p({ paidAmount: "40" }).key).toBe("partial"));
  it("متأخرة بعد تجاوز التاريخ", () => expect(p({ dueDate: "2020-01-01" }).key).toBe("overdue"));
  it("ملغاة", () => expect(p({ status: "cancelled" }).key).toBe("cancelled"));
  it("المتبقي يُحتسب صحيحًا", () => expect(p({ paidAmount: "30" }).remaining).toBe(70));
  it("كشف التأخر", () => {
    expect(isOverdue({ status: "pending", dueDate: "2020-01-01" })).toBe(true);
    expect(isOverdue({ status: "paid", dueDate: "2020-01-01" })).toBe(false);
  });
});

describe("منظومة الفاتورة الإلكترونية (ETA)", () => {
  const input = {
    internalId: "INV-2026-0001",
    issueDate: "2026-03-01",
    invoiceActivityType: "1060101",
    issuer: { name: "SAWA UNITED GROUP", tin: "100-455-882", country: "EG", city: "Cairo" },
    receiver: { name: "Hyper One", tin: "100-771-203", type: "B" as const, country: "EG" },
    currency: "EGP",
    lines: [
      { internalCode: "SU-2026-0001", description: "توريد منتجات غذائية", unitType: "EA", quantity: 100, unitValue: 2500, discount: 5000, taxRate: 14 },
    ],
  };

  it("حساب بند واحد: خصم وضريبة وإجمالي", () => {
    const t = lineTotals({ quantity: 100, unitValue: 2500, discount: 5000, taxRate: 14 });
    expect(t.netSale).toBe(245_000);
    expect(t.taxAmount).toBe(34_300);
    expect(t.total).toBe(279_300);
  });

  it("إجماليات المستند تجمع الضرائب حسب النوع", () => {
    const totals = documentTotals([
      { internalCode: "A", description: "a", unitType: "EA", quantity: 1, unitValue: 1000, taxRate: 14 },
      { internalCode: "B", description: "b", unitType: "EA", quantity: 1, unitValue: 500, taxRate: 5, taxType: "T1" },
    ]);
    expect(totals.netAmount).toBe(1500);
    expect(totals.taxTotals).toEqual([
      { taxType: "VAT", amount: 140 },
      { taxType: "T1", amount: 25 },
    ]);
    expect(totals.totalAmount).toBe(1665);
  });

  it("بناء المستند بصيغة ETA v1.1", () => {
    const doc = buildEtaDocument(input) as { issuer: { id: string; type: string }; documentType: { version: string; invoice: Record<string, unknown> } };
    expect(doc.issuer.id).toBe("100-455-882");
    expect(doc.issuer.type).toBe("B");
    expect(doc.documentType.version).toBe("1.1");
    const inv = doc.documentType.invoice;
    expect(inv.invoiceType).toBe("E");
    expect(inv.totalAmount).toBe(279_300);
    expect(inv.issueDate).toBe("2026-03-01T09:00:00Z");
    expect(Array.isArray(inv.invoiceLines)).toBe(true);
  });

  it("التحقق يرفض المستند الناقص", () => {
    const errors = validateEtaDocument({ ...input, issuer: { name: "بلا رقم" }, lines: [] });
    expect(errors.some((e) => e.includes("الرقم الضريبي"))).toBe(true);
    expect(errors.some((e) => e.includes("لا بنود"))).toBe(true);
  });

  it("التحقق يقبل المستند السليم", () => expect(validateEtaDocument(input)).toHaveLength(0));

  it("صيغة التاريخ UTC", () => expect(toEtaDate("2026-03-01")).toBe("2026-03-01T09:00:00Z"));

  it("الإعداد يعلن عن المفاتيح الناقصة بدل الفشل الصامت", () => {
    const cfg = etaConfig();
    expect(cfg.environment).toBe("preprod");
    expect(cfg.baseUrl).toContain("preprod");
    expect(cfg.configured).toBe(cfg.missing.length === 0);
  });
});
