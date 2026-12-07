import { CURRENCIES } from "./domain";

const numFmt = new Intl.NumberFormat("ar-EG-u-nu-latn", { maximumFractionDigits: 0 });
const numFmt2 = new Intl.NumberFormat("ar-EG-u-nu-latn", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function n(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === "") return 0;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function fmtNumber(value: number | string | null | undefined) {
  return numFmt.format(n(value));
}

export function fmtMoney(value: number | string | null | undefined, currency = "EGP", decimals = false) {
  const sym = CURRENCIES.find((c) => c.id === currency)?.symbol ?? currency;
  return `${decimals ? numFmt2.format(n(value)) : numFmt.format(n(value))} ${sym}`;
}

export function fmtCompact(value: number | string | null | undefined, currency = "EGP") {
  const v = n(value);
  const sym = CURRENCIES.find((c) => c.id === currency)?.symbol ?? "";
  const abs = Math.abs(v);
  if (abs >= 1_000_000) return `${numFmt2.format(v / 1_000_000)} م ${sym}`.trim();
  if (abs >= 1_000) return `${numFmt.format(Math.round(v / 1_000))} ألف ${sym}`.trim();
  return `${numFmt.format(v)} ${sym}`.trim();
}

export function fmtPercent(value: number, digits = 0) {
  return `${new Intl.NumberFormat("ar-EG-u-nu-latn", { maximumFractionDigits: digits }).format(value)}٪`;
}

export function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const d = typeof value === "string" ? new Date(value.includes("T") ? value : `${value}T00:00:00`) : value;
  return Number.isNaN(d.getTime()) ? null : d;
}

const dateFmt = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { day: "numeric", month: "long", year: "numeric" });
const shortFmt = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { day: "2-digit", month: "short", year: "2-digit" });
const monthFmt = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { month: "short", year: "numeric" });
const weekdayFmt = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

export function fmtDate(value: string | Date | null | undefined) {
  const d = toDate(value);
  return d ? dateFmt.format(d) : "—";
}
export function fmtShortDate(value: string | Date | null | undefined) {
  const d = toDate(value);
  return d ? shortFmt.format(d) : "—";
}
export function fmtMonth(value: string | Date | null | undefined) {
  const d = toDate(value);
  return d ? monthFmt.format(d) : "—";
}
export function fmtToday() {
  return weekdayFmt.format(new Date());
}

export function isoDate(value: Date) {
  const y = value.getFullYear();
  const m = `${value.getMonth() + 1}`.padStart(2, "0");
  const d = `${value.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function daysBetween(a: string | Date, b: string | Date) {
  const da = toDate(a);
  const db = toDate(b);
  if (!da || !db) return 0;
  return Math.round((db.getTime() - da.getTime()) / 86_400_000);
}

export function addMonths(value: Date, months: number) {
  const d = new Date(value);
  const day = d.getDate();
  d.setMonth(d.getMonth() + months);
  if (d.getDate() < day) d.setDate(0);
  return d;
}

/** نسبة التقدم الزمني للعقد */
export function contractProgress(start: string | Date, end: string | Date) {
  const s = toDate(start);
  const e = toDate(end);
  if (!s || !e) return 0;
  const total = e.getTime() - s.getTime();
  if (total <= 0) return 100;
  const passed = Date.now() - s.getTime();
  return Math.max(0, Math.min(100, Math.round((passed / total) * 100)));
}

export function relativeDays(value: string | Date | null | undefined) {
  const d = toDate(value);
  if (!d) return "—";
  const diff = Math.round((d.getTime() - Date.now()) / 86_400_000);
  if (diff === 0) return "اليوم";
  if (diff === 1) return "غدًا";
  if (diff === -1) return "أمس";
  if (diff > 0) return `بعد ${diff} يوم`;
  return `منذ ${Math.abs(diff)} يوم`;
}
