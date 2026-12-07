import { randomBytes } from "node:crypto";
import { roleOf, type RoleId } from "./domain";
import { passwordPolicyIssues } from "./ops";

export type ProvisionedAccount = { name: string; email: string; password: string; role: RoleId; roleAr: string };

/** اشتقاق الدور من المسمى الوظيفي لعضو الفريق وقطاعه */
export function deriveRole(jobTitle: string, sector: string | null): RoleId {
  const t = (jobTitle ?? "").toLowerCase();
  if (t.includes("الرئيس التنفيذي") || t.includes("ceo") || t.includes("المدير العام")) return "admin";
  if (t.includes("مدير") || t.includes("manager") || t.includes("رئيس") || t.includes("مديرة")) return "manager";
  if (t.includes("محاسب") || t.includes("مالي") || t.includes("accountant") || t.includes("خزينة")) return "accountant";
  if (t.includes("خدمة العملاء") || t.includes("استقبال") || t.includes("واتساب")) return "operator";
  return sector ? "operator" : "viewer";
}

/** كلمة مرور مؤقتة قوية تستوفي سياسة المنظومة (8+ أحرف، أرقام، رموز، غير شائعة) */
export function tempPassword() {
  const raw = randomBytes(6).toString("base64url").replace(/[^A-Za-z]/g, "");
  const word = (raw || "Sawa").slice(0, 5);
  const digits = String((randomBytes(2).readUInt16BE(0) % 9000) + 1000);
  const symbols = ["!", "#", "@", "%", "&"];
  const symbol = symbols[randomBytes(1)[0]! % symbols.length];
  return `Sawa-${word}${digits}${symbol}`;
}

/** تحقق دفاعي: كل كلمة مولّدة يجب أن تجتاز السياسة */
export function assertPasswordPolicy(pw: string) {
  const issues = passwordPolicyIssues(pw);
  if (issues.length) throw new Error(`كلمة المرور المولّدة لا تستوفي السياسة: ${issues.join(" · ")}`);
  return true;
}

export function accountSummary(accounts: ProvisionedAccount[]) {
  const byRole = accounts.reduce<Record<string, number>>((acc, a) => {
    acc[a.roleAr] = (acc[a.roleAr] ?? 0) + 1;
    return acc;
  }, {});
  return {
    total: accounts.length,
    byRole,
    label: Object.entries(byRole)
      .map(([k, v]) => `${v} ${k}`)
      .join(" · "),
  };
}

export { roleOf };
