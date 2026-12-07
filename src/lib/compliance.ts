export type ComplianceItem = { id: string; ar: string; hint: string };

/** بنود المراجعة القانونية — عامة لكل العقود */
export const COMMON_CHECKS: ComplianceItem[] = [
  { id: "parties", ar: "بيانات الأطراف والسجل التجاري", hint: "تطابق الاسم القانوني مع السجل التجاري والبطاقة الضريبية" },
  { id: "tax", ar: "الرقم الضريبي والتعامل بالضريبة", hint: "رقم ضريبي ساري + نص على تحمل ضريبة القيمة المضافة" },
  { id: "term", ar: "المدة وتواريخ البدء والانتهاء", hint: "تحديد واضح للمدة وأثر انتهاءها" },
  { id: "consideration", ar: "القيمة وشروط السداد", hint: "القيمة، العملة، جدول الدفعات، غرامة التأخير" },
  { id: "penalty", ar: "شروط الجزاء والفسخ", hint: "حالات الفسخ، التعويض، وشرط جزائي محدد" },
  { id: "liability", ar: "حدود المسؤولية والتأمين", hint: "سقف التعويض، القوة القاهرة، التأمينات المطلوبة" },
  { id: "jurisdiction", ar: "القانون الواجب والاختصاص القضائي", hint: "القانون المصري + محاكم القاهرة ما لم يُتفق خلافه" },
  { id: "signatures", ar: "التوقيعات والأختام والنسخ", hint: "توقيع ذي الصفة + الختم + عدد النسخ المعتمدة" },
];

/** بنود إضافية حسب القطاع */
export const SECTOR_CHECKS: Record<string, ComplianceItem[]> = {
  food: [
    { id: "halal", ar: "شهادات الصلاحية والحلال", hint: "شهادة صلاحية، تسجيل المنتج، وشهادات الحلال للتصدير" },
    { id: "cold_chain", ar: "اشتراطات التخزين وسلسلة التبريد", hint: "درجات الحرارة، المسؤولية عن التلف، الارتجاع" },
    { id: "labeling", ar: "بطاقة البيانات والوزن", hint: "مطابقة بطاقة المنتج للمواصفة القياسية المصرية" },
  ],
  automotive: [
    { id: "insurance", ar: "التأمين على المركبات", hint: "تأمين شامل/ضد الغير وتحديد المستفيد" },
    { id: "licenses", ar: "رخص التشغيل والقيادة", hint: "سريان الرخص وتصاريح التشغيل السياحي عند الحاجة" },
    { id: "violations", ar: "مسؤولية المخالفات والوقود", hint: "من يتحمل المخالفات، الوقود، والصيانة الدورية" },
  ],
  real_estate: [
    { id: "title", ar: "سند الملكية وشهر العقد", hint: "تحقيق الملكية، وسجل عيني/شهر عند البيع" },
    { id: "tenancy", ar: "قانون الإيجار وزيادته", hint: "نسبة الزيادة السنوية، الإخلاء، والتأجير من الباطن" },
    { id: "utilities", ar: "المرافق والصيانة والوديعة", hint: "توزيع أعباء المرافق والصيانة وقيمة التأمين" },
  ],
  petroleum: [
    { id: "permits", ar: "تصاريح الهيئة العامة للبترول", hint: "تراخيص التداول والنقل والتخزين السارية" },
    { id: "safety", ar: "اشتراطات الأمن الصناعي والسلامة", hint: "HSE، خطة الطوارئ، وتدريب العاملين" },
    { id: "hazmat", ar: "نقل المواد الخطرة والمواصفات", hint: "مواصفة المنتج، معايرة العدادات، ومسؤولية الفواقد" },
  ],
};

export const LEGAL_STATUSES = [
  { id: "pending_review", ar: "بانتظار المراجعة", color: "#A9761B", tint: "#FBF1DC" },
  { id: "approved", ar: "معتمد قانونيًا", color: "#1F6F4A", tint: "#E3F1E9" },
  { id: "needs_revision", ar: "يحتاج تعديل", color: "#9C2F2F", tint: "#F8E7E7" },
  { id: "not_required", ar: "لا يلزم مراجعة", color: "#6F6A5E", tint: "#EFEDE6" },
] as const;

export const legalStatus = (id?: string | null) =>
  LEGAL_STATUSES.find((s) => s.id === id) ?? LEGAL_STATUSES[0]!;

export function checksFor(sector: string): ComplianceItem[] {
  return [...COMMON_CHECKS, ...(SECTOR_CHECKS[sector] ?? [])];
}

export function checklistProgress(contract: { sector: string; compliance: string }) {
  const all = checksFor(contract.sector);
  const done = contract.compliance.split(",").map((x) => x.trim()).filter(Boolean);
  return { total: all.length, done: all.filter((i) => done.includes(i.id)).length, items: all, doneIds: done };
}
