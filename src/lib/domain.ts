export const SECTORS = [
  { id: "food", ar: "الأغذية", en: "Food", brand: "Sawa Food", site: "sawafood.net", color: "#3F7D3A", tint: "#EAF2E6" },
  { id: "automotive", ar: "السيارات", en: "Automotive", brand: "Mashary Cars", site: "masharycar.net", color: "#2F5D8C", tint: "#E7EEF6" },
  { id: "real_estate", ar: "العقارات", en: "Real Estate", brand: "Sawa Estate", site: "sawaunited.net", color: "#B4682F", tint: "#F7EDE2" },
  { id: "petroleum", ar: "البترول", en: "Petroleum", brand: "Sawa Petroleum", site: "sawaunited.net", color: "#414B5C", tint: "#EAEDF2" },
] as const;

export type SectorId = (typeof SECTORS)[number]["id"];

export const sectorMap = Object.fromEntries(SECTORS.map((s) => [s.id, s])) as Record<SectorId, (typeof SECTORS)[number]>;

export function sectorOf(id?: string | null) {
  return (id && sectorMap[id as SectorId]) || { id: "food", ar: "عام", en: "General", brand: "", site: "", color: "#6F6A5E", tint: "#EFEDE6" };
}

export const CONTRACT_KINDS: Record<SectorId, { id: string; ar: string }[]> = {
  food: [
    { id: "distribution", ar: "عقد توزيع" },
    { id: "supply", ar: "عقد توريد" },
    { id: "agency", ar: "وكالة تجارية" },
    { id: "export", ar: "شراكة تصدير" },
    { id: "private_label", ar: "تصنيع للغير (Private Label)" },
    { id: "retail_listing", ar: "إدراج منتجات بالتجزئة" },
  ],
  automotive: [
    { id: "rental", ar: "تأجير سيارات" },
    { id: "rental_with_driver", ar: "تأجير بسائق" },
    { id: "sale", ar: "بيع سيارة" },
    { id: "fleet", ar: "إدارة أسطول" },
    { id: "leasing", ar: "تأجير تمويلي" },
    { id: "service", ar: "خدمات صيانة" },
  ],
  real_estate: [
    { id: "lease", ar: "عقد إيجار وحدة" },
    { id: "sale", ar: "عقد بيع وحدة" },
    { id: "asset_mgmt", ar: "إدارة أصول" },
    { id: "development", ar: "تطوير مشروع" },
    { id: "brokerage", ar: "تسويق عقاري" },
    { id: "maintenance", ar: "صيانة وتشغيل" },
  ],
  petroleum: [
    { id: "fuel_supply", ar: "توريد مشتقات بترولية" },
    { id: "station_ops", ar: "تشغيل محطة وقود" },
    { id: "transport", ar: "نقل وتوزيع" },
    { id: "lubricants", ar: "توريد زيوت وشحوم" },
    { id: "logistics", ar: "خدمات لوجستية" },
  ],
};

export const CONTRACT_STATUSES = [
  { id: "draft", ar: "مسودة", color: "#6F6A5E", tint: "#EFEDE6" },
  { id: "pending_approval", ar: "بانتظار الاعتماد", color: "#A9761B", tint: "#FBF1DC" },
  { id: "active", ar: "ساري", color: "#1F6F4A", tint: "#E3F1E9" },
  { id: "on_hold", ar: "موقوف مؤقتًا", color: "#8A5A18", tint: "#F8EDDD" },
  { id: "expired", ar: "منتهي", color: "#5A6070", tint: "#E9EBF0" },
  { id: "terminated", ar: "مفسوخ", color: "#9C2F2F", tint: "#F8E7E7" },
] as const;

export const CLIENT_STATUSES = [
  { id: "prospect", ar: "محتمل", color: "#A9761B", tint: "#FBF1DC" },
  { id: "active", ar: "نشط", color: "#1F6F4A", tint: "#E3F1E9" },
  { id: "paused", ar: "متوقف", color: "#8A5A18", tint: "#F8EDDD" },
  { id: "blocked", ar: "محظور", color: "#9C2F2F", tint: "#F8E7E7" },
] as const;

export const CLIENT_KINDS = [
  { id: "company", ar: "شركة" },
  { id: "retailer", ar: "تاجر تجزئة" },
  { id: "distributor", ar: "موزع" },
  { id: "government", ar: "جهة حكومية" },
  { id: "individual", ar: "فرد" },
  { id: "partner", ar: "شريك استراتيجي" },
] as const;

export const LEAD_STATUSES = [
  { id: "new", ar: "جديد", color: "#2F5D8C", tint: "#E7EEF6" },
  { id: "contacted", ar: "تم التواصل", color: "#A9761B", tint: "#FBF1DC" },
  { id: "qualified", ar: "مؤهل", color: "#5A4B7A", tint: "#EDEAF4" },
  { id: "proposal", ar: "عرض سعر", color: "#B4682F", tint: "#F7EDE2" },
  { id: "won", ar: "تم الفوز", color: "#1F6F4A", tint: "#E3F1E9" },
  { id: "lost", ar: "مفقود", color: "#9C2F2F", tint: "#F8E7E7" },
] as const;

export const LEAD_SOURCES = [
  { id: "instagram", ar: "إنستجرام — sawa.united.egypt" },
  { id: "tiktok", ar: "تيك توك — @sawa.united" },
  { id: "whatsapp", ar: "واتساب — 1011225592" },
  { id: "sawafood", ar: "موقع sawafood.net" },
  { id: "masharycar", ar: "موقع masharycar.net" },
  { id: "sawaunited", ar: "موقع sawaunited.net" },
  { id: "referral", ar: "إحالة عميل" },
  { id: "exhibition", ar: "معرض / مؤتمر" },
  { id: "direct", ar: "تواصل مباشر" },
] as const;

export const PAYMENT_TERMS = [
  { id: "upfront", ar: "مقدمًا دفعة واحدة", months: 0 },
  { id: "monthly", ar: "شهري", months: 1 },
  { id: "quarterly", ar: "ربع سنوي", months: 3 },
  { id: "semiannual", ar: "نصف سنوي", months: 6 },
  { id: "annual", ar: "سنوي", months: 12 },
  { id: "milestone", ar: "على مراحل / إنجازات", months: 0 },
] as const;

export const PAYMENT_STATUSES = [
  { id: "pending", ar: "مستحقة", color: "#A9761B", tint: "#FBF1DC" },
  { id: "paid", ar: "مسددة", color: "#1F6F4A", tint: "#E3F1E9" },
  { id: "partial", ar: "مسددة جزئيًا", color: "#2F5D8C", tint: "#E7EEF6" },
  { id: "overdue", ar: "متأخرة", color: "#9C2F2F", tint: "#F8E7E7" },
  { id: "cancelled", ar: "ملغاة", color: "#6F6A5E", tint: "#EFEDE6" },
] as const;

export const PAYMENT_METHODS = [
  { id: "bank_transfer", ar: "تحويل بنكي" },
  { id: "cheque", ar: "شيك" },
  { id: "cash", ar: "نقدًا" },
  { id: "wallet", ar: "محفظة إلكترونية" },
  { id: "card", ar: "بطاقة" },
] as const;

export const TASK_STATUSES = [
  { id: "todo", ar: "لم تبدأ", color: "#6F6A5E", tint: "#EFEDE6" },
  { id: "in_progress", ar: "قيد التنفيذ", color: "#2F5D8C", tint: "#E7EEF6" },
  { id: "done", ar: "مكتملة", color: "#1F6F4A", tint: "#E3F1E9" },
  { id: "cancelled", ar: "ملغاة", color: "#9C2F2F", tint: "#F8E7E7" },
] as const;

export const PRIORITIES = [
  { id: "low", ar: "منخفضة", color: "#6F6A5E", tint: "#EFEDE6" },
  { id: "normal", ar: "عادية", color: "#2F5D8C", tint: "#E7EEF6" },
  { id: "high", ar: "عالية", color: "#B4682F", tint: "#F7EDE2" },
  { id: "urgent", ar: "عاجلة", color: "#9C2F2F", tint: "#F8E7E7" },
] as const;

export const ITEM_STATUSES = [
  { id: "available", ar: "متاح", color: "#1F6F4A", tint: "#E3F1E9" },
  { id: "low", ar: "مخزون منخفض", color: "#A9761B", tint: "#FBF1DC" },
  { id: "reserved", ar: "محجوز", color: "#2F5D8C", tint: "#E7EEF6" },
  { id: "rented", ar: "مؤجَّر", color: "#5A4B7A", tint: "#EDEAF4" },
  { id: "sold", ar: "مُباع", color: "#6F6A5E", tint: "#EFEDE6" },
  { id: "maintenance", ar: "صيانة", color: "#B4682F", tint: "#F7EDE2" },
  { id: "inactive", ar: "غير مفعّل", color: "#9C2F2F", tint: "#F8E7E7" },
] as const;

export const CATALOG_CATEGORIES: Record<SectorId, { id: string; ar: string }[]> = {
  food: [
    { id: "brand", ar: "علامة تجارية" },
    { id: "product", ar: "منتج" },
    { id: "service", ar: "خدمة توزيع" },
  ],
  automotive: [
    { id: "vehicle", ar: "سيارة" },
    { id: "service", ar: "خدمة" },
  ],
  real_estate: [
    { id: "property", ar: "وحدة عقارية" },
    { id: "service", ar: "خدمة" },
  ],
  petroleum: [
    { id: "fuel", ar: "منتج بترولي" },
    { id: "service", ar: "خدمة" },
  ],
};

export const CURRENCIES = [
  { id: "EGP", ar: "جنيه مصري", symbol: "ج.م" },
  { id: "USD", ar: "دولار أمريكي", symbol: "$" },
  { id: "SAR", ar: "ريال سعودي", symbol: "ر.س" },
  { id: "AED", ar: "درهم إماراتي", symbol: "د.إ" },
] as const;

type Opt = { id: string; ar: string; color?: string; tint?: string };

export function findOpt<T extends Opt>(list: readonly T[], id?: string | null): T {
  return list.find((x) => x.id === id) ?? (list[0] as T);
}
export const contractStatus = (id?: string | null) => findOpt(CONTRACT_STATUSES, id);
export const clientStatus = (id?: string | null) => findOpt(CLIENT_STATUSES, id);
export const leadStatus = (id?: string | null) => findOpt(LEAD_STATUSES, id);
export const paymentStatus = (id?: string | null) => findOpt(PAYMENT_STATUSES, id);
export const taskStatus = (id?: string | null) => findOpt(TASK_STATUSES, id);
export const priorityOpt = (id?: string | null) => findOpt(PRIORITIES, id);
export const itemStatus = (id?: string | null) => findOpt(ITEM_STATUSES, id);

export function kindLabel(sector?: string | null, kind?: string | null) {
  const list = CONTRACT_KINDS[(sector as SectorId) || "food"] ?? [];
  return list.find((k) => k.id === kind)?.ar ?? CONTRACT_KINDS.food.find((k) => k.id === kind)?.ar ?? "عقد";
}
export function categoryLabel(sector?: string | null, category?: string | null) {
  const list = CATALOG_CATEGORIES[(sector as SectorId) || "food"] ?? [];
  return list.find((k) => k.id === category)?.ar ?? "بند";
}
export function labelOf(list: readonly Opt[], id?: string | null) {
  return list.find((x) => x.id === id)?.ar ?? id ?? "—";
}

export const ACTIVE_STATUSES = ["active", "on_hold"] as const;

/* ================================ الفواتير ================================ */

export const INVOICE_STATUSES = [
  { id: "draft", ar: "مسودة", color: "#6F6A5E", tint: "#EFEDE6" },
  { id: "issued", ar: "صادرة", color: "#2F5D8C", tint: "#E7EEF6" },
  { id: "paid", ar: "مسددة", color: "#1F6F4A", tint: "#E3F1E9" },
  { id: "void", ar: "ملغاة", color: "#9C2F2F", tint: "#F8E7E7" },
] as const;

export const invoiceStatus = (id?: string | null) => INVOICE_STATUSES.find((s) => s.id === id) ?? INVOICE_STATUSES[0]!;

export const NOTIFICATION_STATUSES = [
  { id: "queued", ar: "في الطابور", color: "#2F5D8C", tint: "#E7EEF6" },
  { id: "sent", ar: "أُرسل", color: "#1F6F4A", tint: "#E3F1E9" },
  { id: "manual", ar: "إرسال يدوي", color: "#A9761B", tint: "#FBF1DC" },
  { id: "failed", ar: "فشل", color: "#9C2F2F", tint: "#F8E7E7" },
] as const;

export const notificationStatus = (id?: string | null) => NOTIFICATION_STATUSES.find((s) => s.id === id) ?? NOTIFICATION_STATUSES[0]!;

/* =============================== المستخدمون والصلاحيات =============================== */

export const ROLES = [
  { id: "admin", ar: "مدير المنظومة", level: 5, scope: "كل الصلاحيات بما فيها المستخدمون والإعدادات والحذف النهائي" },
  { id: "manager", ar: "مدير قطاع", level: 4, scope: "إنشاء وتعديل العقود والعملاء والطلبات والتحصيل والحذف ضمن قطاعه" },
  { id: "accountant", ar: "محاسب", level: 3, scope: "إدارة الدفعات والتحصيل والتقارير المالية دون حذف العقود" },
  { id: "operator", ar: "مشغّل", level: 2, scope: "تسجيل الطلبات والمهام وتحديث الحالات دون الحذف" },
  { id: "viewer", ar: "اطلاع فقط", level: 1, scope: "عرض البيانات والتقارير فقط بدون أي تعديل" },
] as const;

export type RoleId = (typeof ROLES)[number]["id"];

export const roleOf = (id?: string | null) => ROLES.find((r) => r.id === id) ?? ROLES[4]!;

/** الحد الأدنى المطلوب للمستوى */
export function hasLevel(role: string | null | undefined, min: RoleId) {
  const need = ROLES.find((r) => r.id === min)?.level ?? 5;
  return roleOf(role).level >= need;
}

export const canEdit = (role: string | null | undefined) => hasLevel(role, "operator");
export const canDelete = (role: string | null | undefined) => hasLevel(role, "manager");
export const canManageFinance = (role: string | null | undefined) => hasLevel(role, "accountant");
export const canAdmin = (role: string | null | undefined) => hasLevel(role, "admin");
