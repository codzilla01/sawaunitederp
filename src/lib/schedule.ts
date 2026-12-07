import { addMonths, isoDate, n, toDate } from "./format";
import { PAYMENT_TERMS } from "./domain";

export type ScheduleRow = { label: string; dueDate: string; amount: string; currency: string };

/** توليد جدول الدفعات بناءً على قيمة العقد وشروط السداد ومدته */
export function buildSchedule(opts: {
  totalValue: number | string;
  paymentTerms: string;
  installments?: number | string;
  startDate: string;
  endDate?: string;
  currency?: string;
}): ScheduleRow[] {
  const total = Math.max(0, n(opts.totalValue));
  const currency = opts.currency || "EGP";
  const terms = PAYMENT_TERMS.find((t) => t.id === opts.paymentTerms) ?? PAYMENT_TERMS[1];
  const start = toDate(opts.startDate) ?? new Date();
  const end = toDate(opts.endDate ?? "");
  if (total <= 0) return [];

  if (terms.id === "upfront") {
    return [{ label: "دفعة مقدمة", dueDate: isoDate(start), amount: total.toFixed(2), currency }];
  }

  let count = Math.max(1, Math.round(n(opts.installments) || 1));
  let stepMonths: number = Number(terms.months) || 1;

  if (terms.id === "milestone" && end) {
    const spanMonths = Math.max(1, Math.round((end.getTime() - start.getTime()) / (30.44 * 86_400_000)));
    stepMonths = Math.max(1, Math.round(spanMonths / count));
  } else if (end) {
    const spanMonths = Math.max(1, Math.round((end.getTime() - start.getTime()) / (30.44 * 86_400_000)));
    const maxFit = Math.max(1, Math.floor(spanMonths / stepMonths));
    if (count > maxFit) count = maxFit;
  }

  const base = Math.floor((total / count) * 100) / 100;
  const rows: ScheduleRow[] = [];
  let acc = 0;
  for (let i = 0; i < count; i++) {
    const isLast = i === count - 1;
    const amount = isLast ? Math.round((total - acc) * 100) / 100 : base;
    acc += amount;
    rows.push({
      label: `الدفعة ${i + 1} من ${count}`,
      dueDate: isoDate(addMonths(start, i * stepMonths)),
      amount: amount.toFixed(2),
      currency,
    });
  }
  return rows;
}

export function durationLabel(start: string, end: string) {
  const s = toDate(start);
  const e = toDate(end);
  if (!s || !e) return "—";
  const months = Math.max(0, (e.getFullYear() - s.getFullYear()) * 12 + (e.getMonth() - s.getMonth()));
  if (months >= 12) {
    const years = Math.floor(months / 12);
    const rest = months % 12;
    return rest ? `${years} سنة و${rest} شهر` : `${years} سنة`;
  }
  return `${months} شهر`;
}
