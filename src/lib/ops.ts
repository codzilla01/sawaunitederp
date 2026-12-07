/** منطق تشغيلي نقي — قابل للاختبار الآلي (بلا اتصال بقاعدة البيانات أو الشبكة) */

export const BACKUP_INTERVAL_HOURS = 24;
/** كلمات مرور كانت افتراضية في إصدارات سابقة — يُحذَّر منها إن بقيت مستخدمة في تركيب قديم */
export const LEGACY_DEFAULT_PASSWORDS = ["sawa2026", "Sawa@2026x"] as const;

/** هل حان وقت النسخة الاحتياطية التلقائية؟ */
export function shouldRunBackup(lastBackupAt: Date | null | undefined, now: Date = new Date(), intervalHours = BACKUP_INTERVAL_HOURS) {
  if (!lastBackupAt) return true;
  const ageMs = now.getTime() - lastBackupAt.getTime();
  if (!Number.isFinite(ageMs)) return true;
  return ageMs >= intervalHours * 3600 * 1000;
}

export function backupAgeHours(lastBackupAt: Date | null | undefined, now: Date = new Date()) {
  if (!lastBackupAt) return null;
  return Math.max(0, (now.getTime() - lastBackupAt.getTime()) / 3_600_000);
}

export type ReadinessLevel = "critical" | "recommended" | "optional";

export type ReadinessCheck = {
  id: string;
  label: string;
  level: ReadinessLevel;
  ok: boolean;
  detail?: string;
  fix?: string;
};

const WEIGHT: Record<ReadinessLevel, number> = { critical: 50, recommended: 30, optional: 20 };

/** درجة الجاهزية مرجّحة بخطورة البند */
export function scoreReadiness(checks: ReadinessCheck[]) {
  const total = checks.reduce((s, c) => s + WEIGHT[c.level], 0);
  const got = checks.filter((c) => c.ok).reduce((s, c) => s + WEIGHT[c.level], 0);
  const score = total ? Math.round((got / total) * 100) : 0;
  const criticalMissing = checks.filter((c) => c.level === "critical" && !c.ok);
  const recommendedMissing = checks.filter((c) => c.level === "recommended" && !c.ok);
  const optionalMissing = checks.filter((c) => c.level === "optional" && !c.ok);
  return {
    score,
    verdict: criticalMissing.length ? "غير جاهز للإنتاج" : recommendedMissing.length ? "جاهز مع تحفّظات" : "جاهز للإنتاج",
    tone: criticalMissing.length ? "danger" : recommendedMissing.length ? "warn" : "ok",
    criticalMissing,
    recommendedMissing,
    optionalMissing,
    passed: checks.filter((c) => c.ok).length,
    total: checks.length,
  };
}

export type ReadinessReport = ReturnType<typeof scoreReadiness>;

/** نطاق التفريغ: ما يُحذف وما يبقى عند البدء ببيانات حقيقية */
export const PURGE_TARGETS = ["العملاء", "العقود", "الدفعات", "الفواتير", "إرسالات ETA", "مسارات الاعتماد", "الطلبات والفرص", "الكتالوج والأصول", "المهام", "الإشعارات", "المستندات وملفاتها", "سجل النشاط"] as const;
export const purgeTargets = PURGE_TARGETS as readonly string[];
export const PURGE_KEEPS = ["المستخدمون والأدوار", "إعدادات المجموعة", "فريق العمل", "أسعار الصرف", "النسخ الاحتياطية", "محاولات الدخول"] as const;

export const PURGE_CONFIRM_TEXT = "احذف البيانات";
export const RESTORE_CONFIRM_TEXT = "استعد النسخة";

export function purgeConfirmOk(input: string) {
  return input.trim() === PURGE_CONFIRM_TEXT;
}

/** سياسة كلمة المرور */
export function passwordPolicyIssues(pw: string): string[] {
  const issues: string[] = [];
  if (pw.length < 8) issues.push("أقل من 8 أحرف");
  if (!/[A-Za-z]/.test(pw)) issues.push("بلا أحرف لاتينية أو عربية");
  if (!/\d/.test(pw)) issues.push("بلا أرقام");
  if (!/[^A-Za-z0-9]/.test(pw)) issues.push("بلا رموز");
  if ((LEGACY_DEFAULT_PASSWORDS as readonly string[]).includes(pw)) issues.push("كلمة مرور افتراضية معروفة");
  if (/^(12345678|password|admin123|sawa1234|qwerty123|11111111)$/i.test(pw)) issues.push("كلمة مرور شائعة");
  if (/^(.)\1+$/.test(pw)) issues.push("حرف مكرر");
  return issues;
}

export function passwordStrength(pw: string) {
  const issues = passwordPolicyIssues(pw);
  const score = Math.max(0, 100 - issues.length * 22);
  return { issues, score, strong: issues.length === 0 };
}

/** تصنيف عمر النسخة الاحتياطية */
export function backupFreshness(hours: number | null) {
  if (hours === null) return { label: "لا نسخ احتياطية", tone: "danger" as const };
  if (hours <= BACKUP_INTERVAL_HOURS) return { label: `منذ ${Math.round(hours)} ساعة — ضمن النافذة`, tone: "ok" as const };
  if (hours <= BACKUP_INTERVAL_HOURS * 3) return { label: `منذ ${Math.round(hours)} ساعة — متأخرة`, tone: "warn" as const };
  return { label: `منذ ${Math.round(hours / 24)} يومًا — منتهية الصلاحية`, tone: "danger" as const };
}
