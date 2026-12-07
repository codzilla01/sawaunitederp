/**
 * ترقيم تسلسلي آمن للعقود والفواتير.
 * الاعتماد على «عدد السجلات + 1» ينهار بعد أي حذف (تتكرر الأرقام فيفشل الإنشاء)،
 * لذا نأخذ أكبر رقم تسلسلي موجود فعليًا ونزيد عليه.
 */

/** يستخرج اللاحقة الرقمية من رقم مثل SU-2026-0042 إن طابق البادئة تمامًا */
export function sequenceOf(code: string, prefix: string): number | null {
  if (!code.startsWith(prefix)) return null;
  const tail = code.slice(prefix.length);
  return /^\d+$/.test(tail) ? Number(tail) : null;
}

export function formatSequence(prefix: string, seq: number, width = 4): string {
  return `${prefix}${String(seq).padStart(width, "0")}`;
}

/** الرقم التالي بعد أكبر رقم موجود ضمن نفس البادئة (يتجاهل الأرقام اليدوية الشاذة) */
export function nextSequentialCode(prefix: string, existing: readonly string[], width = 4): string {
  let max = 0;
  for (const code of existing) {
    const seq = sequenceOf(code, prefix);
    if (seq !== null && seq > max) max = seq;
  }
  return formatSequence(prefix, max + 1, width);
}

/** بادئة السنة الجارية: SU-2026- · INV-2026- */
export function yearPrefix(base: string, year = new Date().getFullYear()): string {
  return `${base}-${year}-`;
}
