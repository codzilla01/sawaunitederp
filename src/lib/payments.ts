import type { ContractPayment } from "@/db/schema";
import { isoDate, n } from "./format";

/** وحدات نقية قابلة للاستخدام في مكوّنات العميل (بدون اتصال بقاعدة البيانات) */

export const TODAY = () => isoDate(new Date());

export function isOverdue(p: { status: string; dueDate: string }) {
  return (p.status === "pending" || p.status === "overdue" || p.status === "partial") && p.dueDate < TODAY();
}

export function paymentState(p: Pick<ContractPayment, "status" | "dueDate" | "amount" | "paidAmount">) {
  const amount = n(p.amount);
  const paid = n(p.paidAmount);
  if (p.status === "cancelled") return { key: "cancelled", remaining: 0, paid };
  if (paid >= amount && amount > 0) return { key: "paid", remaining: 0, paid };
  if (paid > 0) return { key: "partial", remaining: amount - paid, paid };
  if (p.dueDate < TODAY()) return { key: "overdue", remaining: amount, paid };
  return { key: "pending", remaining: amount, paid };
}
