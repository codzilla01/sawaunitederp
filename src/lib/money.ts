import { n } from "./format";

/** دوال مالية نقية — تُستخدم في الخادم والعميل دون اتصال بقاعدة البيانات */

export const FALLBACK_RATES: Record<string, number> = { EGP: 1, USD: 48.5, SAR: 12.9, AED: 13.2 };

export type Rates = Record<string, number>;

/** تحويل أي مبلغ إلى الجنيه المصري لتجميع صحيح عبر العملات */
export function toEGP(amount: number | string, currency: string, rates: Rates) {
  return n(amount) * (rates[currency] ?? 1);
}

export function convert(amount: number | string, from: string, to: string, rates: Rates) {
  const inEgp = toEGP(amount, from, rates);
  const target = rates[to] ?? 1;
  return target > 0 ? inEgp / target : inEgp;
}

const num = new Intl.NumberFormat("ar-EG-u-nu-latn", { maximumFractionDigits: 0 });
const num2 = new Intl.NumberFormat("ar-EG-u-nu-latn", { maximumFractionDigits: 2 });

export const fmtEgp = (v: number) => `${num.format(Math.round(v))} ج.م`;

export const fmtEgpCompact = (v: number) => {
  const abs = Math.abs(v);
  if (abs >= 1_000_000) return `${num2.format(v / 1_000_000)} م ج.م`;
  if (abs >= 1_000) return `${num.format(Math.round(v / 1_000))} ألف ج.م`;
  return `${num.format(Math.round(v))} ج.م`;
};

/** حساب ضريبة القيمة المضافة */
export function withVat(subtotal: number, vatRate: number) {
  const vat = Math.round(subtotal * (vatRate / 100) * 100) / 100;
  return { subtotal: Math.round(subtotal * 100) / 100, vat, total: Math.round((subtotal + vat) * 100) / 100 };
}
