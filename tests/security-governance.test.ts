import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { SESSION_TTL_MS, createSessionToken, readSessionToken, verifySessionToken } from "@/lib/session";
import { ROLES, canAdmin, canDelete, canEdit, canManageFinance, hasLevel, roleOf } from "@/lib/domain";
import { APPROVAL_STEPS, chainStatus, decisionOf, stepOf } from "@/lib/approvals";
import { COMMON_CHECKS, SECTOR_CHECKS, checksFor, legalStatus } from "@/lib/compliance";
import { INVOICE_STATUSES, invoiceStatus } from "@/lib/domain";
import { accountSummary, assertPasswordPolicy, deriveRole, tempPassword } from "@/lib/provision";
import { passwordPolicyIssues } from "@/lib/ops";

describe("أمان كلمات المرور", () => {
  it("التجزئة قابلة للتحقق", () => {
    const h = hashPassword("Sawa@2026");
    expect(verifyPassword("Sawa@2026", h)).toBe(true);
    expect(verifyPassword("wrong", h)).toBe(false);
  });

  it("salt مختلف لكل تجزئة", () => {
    expect(hashPassword("same")).not.toBe(hashPassword("same"));
  });

  it("تجزئة مشوّهة تُرفض ولا تُسقط العملية", () => {
    expect(verifyPassword("x", "broken")).toBe(false);
    expect(verifyPassword("x", "")).toBe(false);
  });

  it("لا توجد كلمة مرور افتراضية: كلمات الإصدارات القديمة تُرفض بالسياسة", () => {
    expect(passwordPolicyIssues("sawa2026").length).toBeGreaterThan(0);
    expect(passwordPolicyIssues("Sawa@2026x")).toContain("كلمة مرور افتراضية معروفة");
  });
});

describe("توقيع الجلسات", () => {
  it("جلسة صالحة تُقبل", async () => {
    const token = await createSessionToken("7");
    expect(await verifySessionToken(token)).toBe(true);
    expect(token.split(".")).toHaveLength(4);
    const claims = await readSessionToken(token);
    expect(claims?.userId).toBe(7);
    expect(claims!.expiresAt - claims!.issuedAt).toBe(SESSION_TTL_MS);
  });

  it("جلسة منتهية تُرفض", async () => {
    const old = await createSessionToken("7", Date.now() - SESSION_TTL_MS - 1000);
    expect(await readSessionToken(old)).toBeNull();
  });

  it("تغيير معرّف المستخدم داخل الجلسة يبطل التوقيع", async () => {
    const [exp, , iat, sig] = (await createSessionToken("7")).split(".");
    expect(await verifySessionToken(`${exp}.1.${iat}.${sig}`)).toBe(false);
  });

  it("الصيغة القديمة (3 أجزاء) ومعرّفات غير صالحة تُرفض", async () => {
    expect(await verifySessionToken("1.7.abc")).toBe(false);
    const bad = await createSessionToken("0");
    expect(await readSessionToken(bad)).toBeNull();
  });

  it("جلسة مُتلاعب بها تُرفض", async () => {
    const token = await createSessionToken("7");
    expect(await verifySessionToken(token.slice(0, -2) + "zz")).toBe(false);
    const [exp, user, iat, sig] = token.split(".");
    expect(await verifySessionToken(`${Number(exp) + SESSION_TTL_MS}.${user}.${iat}.${sig}`)).toBe(false);
  });

  it("جلسة فارغة أو ناقصة تُرفض", async () => {
    expect(await verifySessionToken(null)).toBe(false);
    expect(await verifySessionToken("")).toBe(false);
    expect(await verifySessionToken("a.b")).toBe(false);
  });
});

describe("مصفوفة الصلاحيات", () => {
  it("خمسة أدوار متدرّجة", () => {
    expect(ROLES).toHaveLength(5);
    expect(ROLES.map((r) => r.level)).toEqual([5, 4, 3, 2, 1]);
  });

  it("الاطلاع فقط لا يملك أي صلاحية تعديل", () => {
    expect(canEdit("viewer")).toBe(false);
    expect(canManageFinance("viewer")).toBe(false);
    expect(canDelete("viewer")).toBe(false);
    expect(canAdmin("viewer")).toBe(false);
  });

  it("المشغّل يعدّل ولا يحذف ولا يدير المال", () => {
    expect(canEdit("operator")).toBe(true);
    expect(canDelete("operator")).toBe(false);
    expect(canManageFinance("operator")).toBe(false);
  });

  it("المحاسب يدير المال ولا يحذف العقود", () => {
    expect(canManageFinance("accountant")).toBe(true);
    expect(canDelete("accountant")).toBe(false);
  });

  it("المدير يحذف، والإداري يدير المنظومة", () => {
    expect(canDelete("manager")).toBe(true);
    expect(canAdmin("manager")).toBe(false);
    expect(canAdmin("admin")).toBe(true);
  });

  it("دور مجهول يُعامل كأدنى صلاحية", () => {
    expect(roleOf("unknown").id).toBe("viewer");
    expect(hasLevel(undefined, "operator")).toBe(false);
  });
});

describe("مسار الاعتماد البشري", () => {
  const rows = (decisions: string[]) =>
    APPROVAL_STEPS.map((s, i) => ({
      step: s.id,
      decision: decisions[i] ?? "pending",
      comment: null,
      decidedBy: decisions[i] && decisions[i] !== "pending" ? "مراجع" : null,
      decidedRole: null,
      decidedAt: null,
      requiresDocument: Boolean(s.requiresDocument),
    }));

  it("أربع محطات بترتيب إلزامي ومحطة أرشفة تتطلب مستندًا", () => {
    expect(APPROVAL_STEPS.map((s) => s.id)).toEqual(["legal", "finance", "management", "archive"]);
    expect(APPROVAL_STEPS[3]!.requiresDocument).toBe(true);
    expect(stepOf("finance").minRole).toBe("accountant");
  });

  it("مسار فارغ غير مكتمل", () => {
    const c = chainStatus([], 0);
    expect(c.complete).toBe(false);
    expect(c.approved).toBe(0);
    expect(c.total).toBe(4);
  });

  it("الاعتماد الكامل يتطلب مستندًا مرفوعًا", () => {
    expect(chainStatus(rows(["approved", "approved", "approved", "approved"]), 0).complete).toBe(false);
    expect(chainStatus(rows(["approved", "approved", "approved", "approved"]), 1).complete).toBe(true);
  });

  it("الرفض يوقف المسار ويظهر في الحالة", () => {
    const c = chainStatus(rows(["approved", "rejected", "pending", "pending"]), 1);
    expect(c.complete).toBe(false);
    expect(c.rejected?.id).toBe("finance");
    expect(c.current?.id).toBe("finance");
  });

  it("المحطة الحالية هي أول محطة غير معتمدة", () => {
    expect(chainStatus(rows(["approved", "pending", "pending", "pending"]), 1).current?.id).toBe("finance");
  });

  it("قرارات معرّفة بالعربية", () => {
    expect(decisionOf("approved").ar).toBe("معتمد");
    expect(decisionOf("zzz").ar).toBe("بانتظار القرار");
  });
});

describe("بنود الامتثال القانوني", () => {
  it("8 بنود عامة + 3 بنود لكل قطاع من القطاعات الأربعة", () => {
    expect(COMMON_CHECKS).toHaveLength(8);
    for (const s of ["food", "automotive", "real_estate", "petroleum"]) {
      expect(SECTOR_CHECKS[s]).toHaveLength(3);
      expect(checksFor(s)).toHaveLength(11);
    }
  });

  it("بنود قطاعية صحيحة المحتوى", () => {
    expect(checksFor("petroleum").some((c) => c.id === "permits")).toBe(true);
    expect(checksFor("automotive").some((c) => c.id === "insurance")).toBe(true);
    expect(checksFor("real_estate").some((c) => c.id === "title")).toBe(true);
    expect(checksFor("food").some((c) => c.id === "cold_chain")).toBe(true);
  });

  it("حالات المراجعة القانونية", () => {
    expect(legalStatus("approved").ar).toBe("معتمد قانونيًا");
    expect(legalStatus("zzz").id).toBe("pending_review");
  });
});

describe("إنشاء حسابات الفريق آليًا", () => {
  it("اشتقاق الدور من المسمى الوظيفي", () => {
    expect(deriveRole("الرئيس التنفيذي", null)).toBe("admin");
    expect(deriveRole("مدير إدارة التعاقدات", null)).toBe("manager");
    expect(deriveRole("مديرة تطوير الأعمال — الأغذية", "food")).toBe("manager");
    expect(deriveRole("محاسب أول", null)).toBe("accountant");
    expect(deriveRole("خدمة العملاء وواتساب", null)).toBe("operator");
    expect(deriveRole("عضو فريق", "petroleum")).toBe("operator");
    expect(deriveRole("عضو فريق", null)).toBe("viewer");
  });

  it("مسميات لاتينية تُشتق صحيحًا", () => {
    expect(deriveRole("CEO", null)).toBe("admin");
    expect(deriveRole("Sales Manager", "food")).toBe("manager");
    expect(deriveRole("Accountant", null)).toBe("accountant");
  });

  it("كلمات المرور المؤقتة تستوفي السياسة دائمًا", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const pw = tempPassword();
      expect(passwordPolicyIssues(pw)).toEqual([]);
      expect(pw.length).toBeGreaterThanOrEqual(10);
      expect(assertPasswordPolicy(pw)).toBe(true);
      seen.add(pw);
    }
    // عشوائية حقيقية: لا تكرار في 400 كلمة
    expect(seen.size).toBeGreaterThan(395);
  });

  it("ملخص الحسابات حسب الدور", () => {
    const s = accountSummary([
      { name: "أ", email: "a@x", password: "p", role: "manager", roleAr: "مدير قطاع" },
      { name: "ب", email: "b@x", password: "p", role: "manager", roleAr: "مدير قطاع" },
      { name: "ج", email: "c@x", password: "p", role: "operator", roleAr: "مشغّل" },
    ]);
    expect(s.total).toBe(3);
    expect(s.byRole["مدير قطاع"]).toBe(2);
    expect(s.label).toContain("2 مدير قطاع");
  });
});

describe("حالات الفواتير", () => {
  it("أربع حالات معروفة", () => {
    expect(INVOICE_STATUSES.map((s) => s.id)).toEqual(["draft", "issued", "paid", "void"]);
    expect(invoiceStatus("paid").ar).toBe("مسددة");
    expect(invoiceStatus(null).id).toBe("draft");
  });
});
