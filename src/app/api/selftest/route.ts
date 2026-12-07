import { db } from "@/db";
import { sql } from "drizzle-orm";
import { buildSchedule, durationLabel } from "@/lib/schedule";
import { withVat, toEGP, FALLBACK_RATES } from "@/lib/money";
import { paymentState, isOverdue } from "@/lib/payments";
import { hasLevel, contractStatus, sectorOf } from "@/lib/domain";
import { checksFor, checksFor as checks2 } from "@/lib/compliance";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { createSessionToken, verifySessionToken } from "@/lib/session";
import { waLink } from "@/lib/mailer";
import { contractProgress, fmtMoney, n } from "@/lib/format";

export const dynamic = "force-dynamic";

type Case = { group: string; name: string; ok: boolean; detail?: string };

export async function GET() {
  const cases: Case[] = [];
  const check = (group: string, name: string, fn: () => boolean | string) => {
    try {
      const r = fn();
      cases.push({ group, name, ok: r === true, detail: r === true ? undefined : String(r) });
    } catch (e) {
      cases.push({ group, name, ok: false, detail: e instanceof Error ? e.message : "خطأ" });
    }
  };

  // ١) توليد جداول الدفعات
  check("الجداول المالية", "دفعة مقدمة واحدة عند السداد المقدم", () => {
    const rows = buildSchedule({ totalValue: 1000, paymentTerms: "upfront", installments: 1, startDate: "2026-01-01", endDate: "2026-12-31", currency: "EGP" });
    return rows.length === 1 && Number(rows[0]!.amount) === 1000 ? true : `حصلنا على ${rows.length} دفعة`;
  });
  check("الجداول المالية", "12 دفعة شهرية مجموعها يساوي قيمة العقد", () => {
    const rows = buildSchedule({ totalValue: 1200000, paymentTerms: "monthly", installments: 12, startDate: "2026-01-01", endDate: "2026-12-31", currency: "EGP" });
    const sum = rows.reduce((s, r) => s + Number(r.amount), 0);
    return rows.length === 12 && Math.abs(sum - 1200000) < 0.01 ? true : `${rows.length} دفعة، مجموع ${sum}`;
  });
  check("الجداول المالية", "لا يتجاوز عدد الدفعات مدة العقد (ربع سنوي)", () => {
    const rows = buildSchedule({ totalValue: 400000, paymentTerms: "quarterly", installments: 12, startDate: "2026-01-01", endDate: "2026-12-31", currency: "EGP" });
    return rows.length <= 4 ? true : `${rows.length} دفعات في سنة واحدة`;
  });
  check("الجداول المالية", "قيمة صفرية ⇒ لا دفعات", () => buildSchedule({ totalValue: 0, paymentTerms: "monthly", installments: 12, startDate: "2026-01-01", endDate: "2026-12-31" }).length === 0);
  check("الجداول المالية", "حساب المدة الزمنية", () => durationLabel("2026-01-01", "2027-01-01") === "سنة" || durationLabel("2026-01-01", "2026-07-01") === "6 شهر" ? true : durationLabel("2026-01-01", "2026-07-01"));

  // ٢) الضرائب والعملات
  check("الضرائب", "ضريبة 14٪ على 1000 = 1140", () => {
    const r = withVat(1000, 14);
    return r.vat === 140 && r.total === 1140 ? true : JSON.stringify(r);
  });
  check("الضرائب", "تقريب الضريبة لأقرب قرشين", () => withVat(333.333, 14).vat === 46.67 ? true : String(withVat(333.333, 14).vat));
  check("العملات", "تحويل 1000 دولار إلى جنيه", () => Math.round(toEGP(1000, "USD", FALLBACK_RATES)) === 48500 ? true : String(toEGP(1000, "USD", FALLBACK_RATES)));
  check("العملات", "عملة غير معروفة تُعامل كأساس", () => toEGP(500, "XXX", FALLBACK_RATES) === 500);

  // ٣) حالات الدفعات
  check("الدفعات", "دفعة مسددة بالكامل", () => paymentState({ status: "pending", dueDate: "2020-01-01", amount: "100", paidAmount: "100" }).key === "paid");
  check("الدفعات", "سداد جزئي", () => paymentState({ status: "pending", dueDate: "2030-01-01", amount: "100", paidAmount: "40" }).key === "partial");
  check("الدفعات", "متأخرة عند تجاوز التاريخ", () => isOverdue({ status: "pending", dueDate: "2020-01-01" }) === true);
  check("الدفعات", "ملغاة لا تُحتسب", () => paymentState({ status: "cancelled", dueDate: "2020-01-01", amount: "100", paidAmount: "0" }).key === "cancelled");

  // ٤) الصلاحيات
  check("الصلاحيات", "الاطلاع فقط لا يعدّل", () => hasLevel("viewer", "operator") === false);
  check("الصلاحيات", "المحاسب يدير المال ولا يحذف العقود", () => hasLevel("accountant", "accountant") && !hasLevel("accountant", "manager"));
  check("الصلاحيات", "المدير يحذف، والإداري يدير المستخدمين", () => hasLevel("manager", "manager") && hasLevel("admin", "admin"));

  // ٥) الامتثال القانوني
  check("الامتثال", "8 بنود عامة + 3 بنود لكل قطاع", () => {
    const food = checksFor("food").length;
    const petro = checks2("petroleum").length;
    return food === 11 && petro === 11 ? true : `food=${food} petroleum=${petro}`;
  });

  // ٦) الأمان
  check("الأمان", "تجزئة كلمة المرور قابلة للتحقق", () => {
    const h = hashPassword("Sawa@2026");
    return verifyPassword("Sawa@2026", h) && !verifyPassword("wrong", h);
  });
  check("الأمان", "تجزئة مختلفة لكل مرة (salt)", () => hashPassword("same") !== hashPassword("same"));
  check("الأمان", "رفض التجزئة المشوّهة", () => verifyPassword("x", "broken-hash") === false);
  check("الأمان", "رابط واتساب بصيغة دولية", () => waLink("+20 10 11225592", "مرحبًا").startsWith("https://wa.me/201011225592?text="));

  // ٧) تنسيق وعرض
  check("العرض", "تنسيق الأموال بالعملة", () => fmtMoney(1500, "EGP").includes("ج.م"));
  check("العرض", "نسبة تقدم العقد", () => contractProgress("2020-01-01", "2020-12-31") === 100);
  check("العرض", "تسمية حالة العقد", () => contractStatus("active").ar === "ساري");
  check("العرض", "بيانات القطاعات الأربعة", () => sectorOf("petroleum").ar === "البترول" && sectorOf("food").site === "sawafood.net");
  check("العرض", "تحويل النص الفارغ إلى صفر", () => n("") === 0 && n(null) === 0 && n("12.5") === 12.5);

  // ٨) الجلسة (غير متزامنة)
  const token = await createSessionToken("999");
  cases.push({ group: "الأمان", name: "جلسة موقّعة صالحة", ok: await verifySessionToken(token) });
  cases.push({ group: "الأمان", name: "جلسة مُتلاعب بها مرفوضة", ok: !(await verifySessionToken(token.slice(0, -2) + "xx")) });
  cases.push({ group: "الأمان", name: "جلسة فارغة مرفوضة", ok: !(await verifySessionToken(null)) });

  // ٩) اتصال قاعدة البيانات
  try {
    const ping = await db.execute(sql`select 1 as ok`);
    const rows = (ping as unknown as { rows?: { ok?: number }[] }).rows ?? [];
    cases.push({ group: "قاعدة البيانات", name: "الاتصال يعمل", ok: rows.length >= 0 });
  } catch (e) {
    cases.push({ group: "قاعدة البيانات", name: "الاتصال يعمل", ok: false, detail: e instanceof Error ? e.message : "فشل" });
  }

  const passed = cases.filter((c) => c.ok).length;
  return Response.json({
    ok: passed === cases.length,
    passed,
    failed: cases.length - passed,
    total: cases.length,
    ranAt: new Date().toISOString(),
    cases,
  });
}
