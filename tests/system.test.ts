import { describe, expect, it } from "vitest";
import {
  BACKUP_INTERVAL_HOURS,
  LEGACY_DEFAULT_PASSWORDS,
  PURGE_CONFIRM_TEXT,
  PURGE_KEEPS,
  PURGE_TARGETS,
  backupAgeHours,
  backupFreshness,
  passwordPolicyIssues,
  passwordStrength,
  purgeConfirmOk,
  scoreReadiness,
  shouldRunBackup,
  type ReadinessCheck,
} from "@/lib/ops";
import { chainStatus } from "@/lib/approvals";
import { dedupeKey, shouldSkip } from "@/lib/notify";

const now = new Date("2026-06-15T12:00:00Z");
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);

describe("جدولة النسخ الاحتياطي", () => {
  it("أول تشغيل بلا نسخة ⇒ نسخة فورية", () => {
    expect(shouldRunBackup(null, now)).toBe(true);
    expect(shouldRunBackup(undefined, now)).toBe(true);
  });

  it("لا نسخة قبل انتهاء النافذة (24 ساعة)", () => {
    expect(shouldRunBackup(hoursAgo(1), now)).toBe(false);
    expect(shouldRunBackup(hoursAgo(23.9), now)).toBe(false);
  });

  it("نسخة بعد انتهاء النافذة", () => {
    expect(shouldRunBackup(hoursAgo(24), now)).toBe(true);
    expect(shouldRunBackup(hoursAgo(72), now)).toBe(true);
  });

  it("نافذة قابلة للتخصيص", () => {
    expect(shouldRunBackup(hoursAgo(7), now, 6)).toBe(true);
    expect(shouldRunBackup(hoursAgo(5), now, 6)).toBe(false);
  });

  it("تاريخ مستقبلي أو تالف لا يُسقط الجدولة", () => {
    expect(shouldRunBackup(new Date(now.getTime() + 3_600_000), now)).toBe(false);
    expect(shouldRunBackup(new Date("not-a-date"), now)).toBe(true);
    expect(BACKUP_INTERVAL_HOURS).toBe(24);
  });

  it("حساب عمر النسخة بالساعات", () => {
    expect(Math.round(backupAgeHours(hoursAgo(5), now)!)).toBe(5);
    expect(backupAgeHours(null, now)).toBeNull();
    expect(backupAgeHours(new Date(now.getTime() + 3_600_000), now)).toBe(0);
  });

  it("تصنيف حداثة النسخة", () => {
    expect(backupFreshness(null).tone).toBe("danger");
    expect(backupFreshness(5).tone).toBe("ok");
    expect(backupFreshness(30).tone).toBe("warn");
    expect(backupFreshness(200).tone).toBe("danger");
  });
});

describe("درجة الجاهزية المرجّحة", () => {
  const c = (id: string, level: ReadinessCheck["level"], ok: boolean): ReadinessCheck => ({ id, label: id, level, ok });

  it("كل البنود مستوفاة ⇒ 100 وجاهز للإنتاج", () => {
    const s = scoreReadiness([c("a", "critical", true), c("b", "recommended", true), c("c", "optional", true)]);
    expect(s.score).toBe(100);
    expect(s.verdict).toBe("جاهز للإنتاج");
    expect(s.tone).toBe("ok");
  });

  it("بند حرج ناقص ⇒ غير جاهز مهما كانت النسبة", () => {
    const s = scoreReadiness([c("a", "critical", false), c("b", "recommended", true), c("c", "optional", true)]);
    expect(s.verdict).toBe("غير جاهز للإنتاج");
    expect(s.tone).toBe("danger");
    expect(s.criticalMissing.map((x) => x.id)).toEqual(["a"]);
  });

  it("بنود حرجة مكتملة وموصى بها ناقصة ⇒ جاهز مع تحفّظات", () => {
    const s = scoreReadiness([c("a", "critical", true), c("b", "recommended", false), c("c", "optional", true)]);
    expect(s.verdict).toBe("جاهز مع تحفّظات");
    expect(s.tone).toBe("warn");
  });

  it("الترجيح: الحرج 50 والموصى به 30 والاختياري 20", () => {
    const all = [c("a", "critical", true), c("b", "recommended", false), c("c", "optional", false)];
    expect(scoreReadiness(all).score).toBe(50);
    expect(scoreReadiness([c("a", "critical", false), c("b", "recommended", true), c("c", "optional", true)]).score).toBe(50);
  });

  it("قائمة فارغة ⇒ صفر بلا قسمة على صفر", () => {
    const s = scoreReadiness([]);
    expect(s.score).toBe(0);
    expect(s.total).toBe(0);
  });
});

describe("أمان تفريغ البيانات", () => {
  it("لا تفريغ بدون نص التأكيد الحرفي", () => {
    expect(purgeConfirmOk(PURGE_CONFIRM_TEXT)).toBe(true);
    expect(purgeConfirmOk(` ${PURGE_CONFIRM_TEXT} `)).toBe(true);
    expect(purgeConfirmOk("احذف")).toBe(false);
    expect(purgeConfirmOk("DELETE")).toBe(false);
    expect(purgeConfirmOk("")).toBe(false);
  });

  it("نطاق التفريغ يستثني المستخدمين والإعدادات", () => {
    const joined = `${PURGE_TARGETS.join("|")}|${PURGE_KEEPS.join("|")}`;
    expect(PURGE_KEEPS.some((k) => k.includes("المستخدمون"))).toBe(true);
    expect(PURGE_KEEPS.some((k) => k.includes("إعدادات المجموعة"))).toBe(true);
    expect(PURGE_KEEPS.some((k) => k.includes("النسخ الاحتياطية"))).toBe(true);
    expect(PURGE_TARGETS.some((t) => t.includes("العقود"))).toBe(true);
    expect(joined).toContain("المستندات وملفاتها");
  });
});

describe("سياسة كلمات المرور", () => {
  it("كلمة قوية بلا ملاحظات", () => {
    expect(passwordPolicyIssues("Sawa@2026#Strong")).toEqual([]);
    expect(passwordStrength("Sawa@2026#Strong").strong).toBe(true);
  });

  it("ترفض الافتراضية المكشوفة والقصيرة والشائعة", () => {
    expect(passwordPolicyIssues(LEGACY_DEFAULT_PASSWORDS[1])).toContain("كلمة مرور افتراضية معروفة");
    expect(passwordPolicyIssues("abc")).toContain("أقل من 8 أحرف");
    expect(passwordPolicyIssues("password").length).toBeGreaterThan(0);
    expect(passwordPolicyIssues("12345678").length).toBeGreaterThan(0);
  });

  it("تتطلب أرقامًا ورموزًا", () => {
    expect(passwordPolicyIssues("SawaUnited")).toContain("بلا أرقام");
    expect(passwordPolicyIssues("Sawa2026")).toContain("بلا رموز");
  });

  it("الدرجة تنقص مع كل ملاحظة", () => {
    expect(passwordStrength("Sawa@2026#Strong").score).toBe(100);
    expect(passwordStrength(LEGACY_DEFAULT_PASSWORDS[0]).score).toBeLessThan(100);
    expect(passwordStrength("abc").score).toBeLessThan(passwordStrength("abcdefgh").score);
  });
});

describe("حماية الإشعارات من التكرار", () => {
  const k = (o: Partial<Parameters<typeof dedupeKey>[0]> = {}) =>
    dedupeKey({ entityType: "contract", entityId: 12, channel: "whatsapp", recipient: "+20 10 11225592", title: "دفعة مستحقة — SU-1", ...o });

  it("البصمة ثابتة لنفس الرسالة", () => {
    expect(k()).toBe(k());
  });

  it("تطبيع أرقام الهاتف يمنع التكرار بصيغ مختلفة", () => {
    expect(k({ recipient: "+20 10 11225592" })).toBe(k({ recipient: "201011225592" }));
    expect(k({ recipient: "01011225592" })).not.toBe(k({ recipient: "201011225592" }));
  });

  it("تختلف البصمة بتغيّر العقد أو القناة أو العنوان", () => {
    expect(k({ entityId: 13 })).not.toBe(k());
    expect(k({ channel: "email" })).not.toBe(k());
    expect(k({ title: "تجديد عقد — SU-1" })).not.toBe(k());
  });

  it("التخطي يحدث فقط عند وجود البصمة", () => {
    const seen = new Set<string>([k()]);
    expect(shouldSkip(seen, k())).toBe(true);
    expect(shouldSkip(seen, k({ entityId: 99 }))).toBe(false);
  });

  it("قيم ناقصة لا تُسقط الحساب", () => {
    expect(dedupeKey({ entityType: "", entityId: 0, channel: "", recipient: "", title: "" })).toBe("|0|||");
  });

  it("لكل دفعة على العقد نفسه عنوان مستقل فلا تبتلعها حماية التكرار", async () => {
    const { templates } = await import("@/lib/notify");
    const vars = { code: "SU-2026-0001", client: "هايبر وان", amount: "250,000 EGP", date: "2026-04-01", phone: "+20 10 11225592", days: "45" };
    const vars2 = { ...vars, amount: "180,000 EGP", date: "2026-05-01" };

    const a = templates("overdue", vars, "سوا يونايتد");
    const b = templates("overdue", vars2, "سوا يونايتد");
    expect(a.title).not.toBe(b.title);
    expect(a.title).toContain("250,000");

    const soon1 = templates("due_soon", vars, "سوا يونايتد");
    const soon2 = templates("due_soon", vars2, "سوا يونايتد");
    expect(soon1.title).not.toBe(soon2.title);
    expect(soon1.title).toContain("2026-04-01");

    const renew1 = templates("renew", vars, "سوا يونايتد");
    const renew2 = templates("renew", { ...vars, date: "2026-12-31" }, "سوا يونايتد");
    expect(renew1.title).not.toBe(renew2.title);
    expect(renew1.title).toContain("2026-04-01");
  });

  it("نفس الدفعة تُنتج نفس العنوان (فيمنع التكرار عبر التشغيلات)", async () => {
    const { templates } = await import("@/lib/notify");
    const vars = { code: "SU-1", client: "عميل", amount: "100 EGP", date: "2026-04-01", phone: "1", days: "45" };
    expect(templates("overdue", vars, "سوا").title).toBe(templates("overdue", vars, "سوا").title);
    expect(templates("overdue", vars, "سوا").body).toContain("لم تُسدد");
    expect(templates("due_soon", vars, "سوا").body).toContain("ستستحق");
    expect(templates("renew", vars, "سوا").body).toContain("إجراءات التجديد");
  });
});

describe("حوكمة التجديد وإعادة فتح الاعتماد", () => {
  const rows = (decisions: string[]) => [
    { step: "legal", decision: decisions[0] ?? "pending", comment: null, decidedBy: null, decidedRole: null, decidedAt: null, requiresDocument: false },
    { step: "finance", decision: decisions[1] ?? "pending", comment: null, decidedBy: null, decidedRole: null, decidedAt: null, requiresDocument: false },
    { step: "management", decision: decisions[2] ?? "pending", comment: null, decidedBy: null, decidedRole: null, decidedAt: null, requiresDocument: false },
    { step: "archive", decision: decisions[3] ?? "pending", comment: null, decidedBy: null, decidedRole: null, decidedAt: null, requiresDocument: true },
  ];

  it("مسار معاد فتحه (كله بانتظار) غير مكتمل مهما كان عدد المستندات", () => {
    const c = chainStatus(rows(["pending", "pending", "pending", "pending"]), 5);
    expect(c.complete).toBe(false);
    expect(c.approved).toBe(0);
    expect(c.current?.id).toBe("legal");
  });

  it("المسار المكتمل يتطلب المستندات أيضًا", () => {
    expect(chainStatus(rows(["approved", "approved", "approved", "approved"]), 0).complete).toBe(false);
    expect(chainStatus(rows(["approved", "approved", "approved", "approved"]), 2).complete).toBe(true);
  });
});
