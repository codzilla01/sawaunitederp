import { sql } from "drizzle-orm";
import { db } from "@/db";
import {
  activityLogs,
  catalogItems,
  clients,
  companySettings,
  contractPayments,
  contracts,
  leads,
  tasks,
  teamMembers,
} from "@/db/schema";
import { buildSchedule } from "@/lib/schedule";
import { isoDate } from "@/lib/format";

const DAY = 86_400_000;
const d = (offsetDays: number) => isoDate(new Date(Date.now() + offsetDays * DAY));
const rnd = (seed: number) => {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
};

const TEAM = [
  { name: "م. محمود سوا", role: "الرئيس التنفيذي", email: "ceo@sawaunited.net", phone: "+20 10 11225592", sector: null },
  { name: "أ. كريم عبد الله", role: "مدير إدارة التعاقدات", email: "contracts@sawaunited.net", phone: "+20 10 22334455", sector: null },
  { name: "أ. سارة منصور", role: "مديرة تطوير الأعمال — الأغذية", email: "food@sawafood.net", phone: "+20 10 33445566", sector: "food" },
  { name: "أ. مصطفى الحلو", role: "مدير الأسطول — السيارات", email: "cars@masharycar.net", phone: "+20 10 44556677", sector: "automotive" },
  { name: "أ. هالة رشدي", role: "مديرة الأصول — العقارات", email: "estate@sawaunited.net", phone: "+20 10 55667788", sector: "real_estate" },
  { name: "أ. يوسف نبيل", role: "مدير العمليات — البترول", email: "petroleum@sawaunited.net", phone: "+20 10 66778899", sector: "petroleum" },
  { name: "أ. ندى شريف", role: "خدمة العملاء وواتساب", email: "care@sawaunited.net", phone: "+20 10 77889900", sector: null },
];

type ClientSeed = {
  name: string;
  legal?: string;
  sector: string;
  kind: string;
  city: string;
  country?: string;
  phone: string;
  email?: string;
  status?: string;
  grade?: string;
  source: string;
  owner: number;
  tax?: string;
  notes?: string;
};

const CLIENTS: ClientSeed[] = [
  { name: "هايبر وان ماركت", legal: "شركة هايبر وان للتجارة والتوزيع", sector: "food", kind: "retailer", city: "الشيخ زايد", phone: "+20 12 33001122", email: "purchase@hyperone.eg", grade: "A", source: "sawafood", owner: 2, tax: "100-455-882", notes: "18 فرعًا — إدخال 42 صنفًا خلال 2026." },
  { name: "سلسلة أولاد رجب", sector: "food", kind: "retailer", city: "القاهرة", phone: "+20 12 44005566", email: "supply@awladragab.eg", grade: "A", source: "referral", owner: 2, tax: "100-771-203" },
  { name: "بيم مصر للتجزئة", sector: "food", kind: "distributor", city: "6 أكتوبر", phone: "+20 12 55007788", email: "cat@bimegypt.eg", grade: "B", source: "sawafood", owner: 2, tax: "100-902-114" },
  { name: "مصنع النيل للألبان", sector: "food", kind: "company", city: "العبور", phone: "+20 13 66009900", email: "info@niledairy.eg", grade: "A", source: "exhibition", owner: 2, tax: "200-118-770", notes: "شريك تصنيع للغير (Private Label)." },
  { name: "الدلتا للتصنيع الغذائي", sector: "food", kind: "company", city: "المنصورة", phone: "+20 13 77001122", grade: "B", source: "direct", owner: 2 },
  { name: "مطاحن وسط الدلتا", sector: "food", kind: "company", city: "طنطا", phone: "+20 13 88003344", email: "sales@deltaflour.eg", grade: "B", source: "sawafood", owner: 0 },
  { name: "اللولو ماركت — السعودية", sector: "food", kind: "distributor", city: "الرياض", country: "السعودية", phone: "+966 55 118 2299", email: "eg@luluhyper.sa", grade: "A", source: "sawafood", owner: 0, notes: "منفذ التصدير الرئيسي للسوق السعودي." },
  { name: "الشرق للتصدير والاستيراد", sector: "food", kind: "partner", city: "الإسكندرية", phone: "+20 12 99004455", grade: "C", source: "referral", owner: 2, status: "paused" },

  { name: "شركة النيل للسياحة", sector: "automotive", kind: "company", city: "القاهرة", phone: "+20 10 11992233", email: "fleet@niletourism.eg", grade: "A", source: "masharycar", owner: 3, notes: "أسطول 14 سيارة بسائق للوفود." },
  { name: "فندق شتيجنبرجر التحرير", sector: "automotive", kind: "company", city: "القاهرة", phone: "+20 10 22883344", grade: "A", source: "referral", owner: 3 },
  { name: "مجموعة الرواد للمقاولات", sector: "automotive", kind: "company", city: "العاصمة الإدارية", phone: "+20 10 33774455", email: "ops@rowad-eg.com", grade: "B", source: "direct", owner: 3 },
  { name: "أ. أحمد فؤاد (عميل أفراد)", sector: "automotive", kind: "individual", city: "مدينة نصر", phone: "+20 10 44665566", grade: "C", source: "masharycar", owner: 6 },
  { name: "شركة المشوار للسياحة", sector: "automotive", kind: "company", city: "الغردقة", phone: "+20 10 55556677", grade: "B", source: "masharycar", owner: 3 },
  { name: "بنك الإقليم — إدارة الأموال", sector: "automotive", kind: "government", city: "القاهرة", phone: "+20 10 66447788", grade: "A", source: "exhibition", owner: 0, notes: "مناقصة تأجير 22 سيارة لمدة 3 سنوات." },

  { name: "شركة الديار للتطوير العقاري", sector: "real_estate", kind: "company", city: "القاهرة الجديدة", phone: "+20 10 77338899", email: "info@eldiyar.eg", grade: "A", source: "sawaunited", owner: 4 },
  { name: "أفق للاستثمار العقاري", sector: "real_estate", kind: "partner", city: "الشيخ زايد", phone: "+20 10 88229900", grade: "B", source: "referral", owner: 4 },
  { name: "بيت الوطن للتسويق العقاري", sector: "real_estate", kind: "company", city: "6 أكتوبر", phone: "+20 10 99110022", grade: "B", source: "sawaunited", owner: 4 },
  { name: "د. منى الشاذلي (مستأجرة)", sector: "real_estate", kind: "individual", city: "المعادي", phone: "+20 10 11003344", grade: "A", source: "instagram", owner: 4 },
  { name: "مجموعة المهندسين القابضة", sector: "real_estate", kind: "company", city: "المهندسين", phone: "+20 10 22994455", grade: "B", source: "direct", owner: 0 },

  { name: "مصر للبترول — إدارة التوزيع", sector: "petroleum", kind: "government", city: "القاهرة", phone: "+20 10 33885566", email: "dist@misrpetro.eg", grade: "A", source: "direct", owner: 5, tax: "300-220-118" },
  { name: "جمعية التعاون للبترول", sector: "petroleum", kind: "company", city: "السويس", phone: "+20 10 44776677", grade: "A", source: "referral", owner: 5 },
  { name: "محطة وقود الطريق الدائري", sector: "petroleum", kind: "company", city: "المرج", phone: "+20 10 55667788", grade: "B", source: "sawaunited", owner: 5 },
  { name: "شركة النيل للنقل الثقيل", sector: "petroleum", kind: "company", city: "العاشر من رمضان", phone: "+20 10 66558899", grade: "B", source: "direct", owner: 5, notes: "استهلاك سولار شهري مرتفع (120 ألف لتر)." },
  { name: "مصنع السويس للزيوت", sector: "petroleum", kind: "company", city: "السويس", phone: "+20 10 77449900", grade: "C", source: "exhibition", owner: 5, status: "prospect" },
];

type ContractSeed = {
  client: number;
  sector: string;
  kind: string;
  title: string;
  status: string;
  currency: string;
  value: number;
  start: number;
  end: number;
  terms: string;
  inst: number;
  priority?: string;
  owner: number;
  signed?: number;
};

const CONTRACTS: ContractSeed[] = [
  { client: 0, sector: "food", kind: "retail_listing", title: "إدراج 42 صنفًا غذائيًا بفروع هايبر وان", status: "active", currency: "EGP", value: 4_800_000, start: -120, end: 245, terms: "monthly", inst: 12, priority: "high", owner: 2, signed: -125 },
  { client: 1, sector: "food", kind: "distribution", title: "عقد توزيع حصري — غرب الدلتا", status: "active", currency: "EGP", value: 3_250_000, start: -200, end: 165, terms: "monthly", inst: 12, owner: 2, signed: -205 },
  { client: 2, sector: "food", kind: "supply", title: "توريد منتجات جافة وألبان — 300 فرع", status: "active", currency: "EGP", value: 2_640_000, start: -60, end: 305, terms: "monthly", inst: 12, owner: 2, signed: -62 },
  { client: 3, sector: "food", kind: "private_label", title: "تصنيع للغير — خط الجبن المطبوخ", status: "active", currency: "EGP", value: 5_400_000, start: -300, end: 60, terms: "quarterly", inst: 4, priority: "urgent", owner: 2, signed: -305 },
  { client: 6, sector: "food", kind: "export", title: "شراكة تصدير إلى السوق السعودي", status: "active", currency: "USD", value: 180_000, start: -90, end: 275, terms: "quarterly", inst: 4, priority: "high", owner: 0, signed: -95 },
  { client: 4, sector: "food", kind: "supply", title: "توريد معلبات وعصائر — موسم رمضان", status: "pending_approval", currency: "EGP", value: 980_000, start: 15, end: 200, terms: "monthly", inst: 6, owner: 2 },
  { client: 5, sector: "food", kind: "agency", title: "وكالة تجارية — دقيق ومخبوزات", status: "expired", currency: "EGP", value: 1_450_000, start: -540, end: -20, terms: "monthly", inst: 12, owner: 0 },
  { client: 7, sector: "food", kind: "distribution", title: "تصدير تمور ومجففات — الإسكندرية", status: "on_hold", currency: "EGP", value: 620_000, start: -150, end: 30, terms: "milestone", inst: 3, owner: 2 },

  { client: 8, sector: "automotive", kind: "fleet", title: "إدارة أسطول 14 سيارة بسائق للوفود السياحية", status: "active", currency: "EGP", value: 3_960_000, start: -180, end: 185, terms: "monthly", inst: 12, priority: "high", owner: 3, signed: -185 },
  { client: 9, sector: "automotive", kind: "rental_with_driver", title: "تأجير 3 سيارات فاخرة بسائق — فندق التحرير", status: "active", currency: "EGP", value: 1_620_000, start: -90, end: 275, terms: "monthly", inst: 12, owner: 3, signed: -92 },
  { client: 10, sector: "automotive", kind: "rental", title: "تأجير 8 سيارات دفع رباعي — موقع العاصمة الإدارية", status: "active", currency: "EGP", value: 2_240_000, start: -45, end: 320, terms: "monthly", inst: 12, owner: 3, signed: -47 },
  { client: 13, sector: "automotive", kind: "leasing", title: "مناقصة تأجير تمويلي 22 سيارة — 3 سنوات", status: "pending_approval", currency: "EGP", value: 12_400_000, start: 20, end: 1100, terms: "quarterly", inst: 12, priority: "urgent", owner: 0 },
  { client: 11, sector: "automotive", kind: "sale", title: "بيع سيارة تويوتا فورتشنر 2024", status: "active", currency: "EGP", value: 2_350_000, start: -25, end: 65, terms: "milestone", inst: 3, owner: 3, signed: -26 },
  { client: 12, sector: "automotive", kind: "rental", title: "تأجير ميكروباصات — رحلات الغردقة", status: "active", currency: "EGP", value: 780_000, start: -320, end: 25, terms: "monthly", inst: 12, owner: 3 },
  { client: 11, sector: "automotive", kind: "service", title: "عقد صيانة دورية للسيارات المؤجرة", status: "draft", currency: "EGP", value: 145_000, start: 30, end: 395, terms: "quarterly", inst: 4, owner: 3 },

  { client: 14, sector: "real_estate", kind: "development", title: "تطوير مشروع سكني — 6 عمارات بالتجمع", status: "active", currency: "EGP", value: 42_000_000, start: -240, end: 490, terms: "milestone", inst: 6, priority: "urgent", owner: 4, signed: -245 },
  { client: 15, sector: "real_estate", kind: "asset_mgmt", title: "إدارة أصول ومحفظتي إيجار — الشيخ زايد", status: "active", currency: "EGP", value: 3_600_000, start: -150, end: 215, terms: "quarterly", inst: 4, owner: 4, signed: -152 },
  { client: 17, sector: "real_estate", kind: "lease", title: "إيجار شقة 180م — المعادي (3 سنوات)", status: "active", currency: "EGP", value: 1_080_000, start: -70, end: 1025, terms: "quarterly", inst: 12, owner: 4, signed: -72 },
  { client: 16, sector: "real_estate", kind: "brokerage", title: "تسويق وحدات إدارية — العاصمة الإدارية", status: "active", currency: "EGP", value: 2_750_000, start: -30, end: 150, terms: "milestone", inst: 3, owner: 4 },
  { client: 18, sector: "real_estate", kind: "sale", title: "بيع فيلا مستقلة — الشيخ زايد", status: "pending_approval", currency: "EGP", value: 18_500_000, start: 10, end: 100, terms: "milestone", inst: 3, priority: "high", owner: 4 },
  { client: 14, sector: "real_estate", kind: "maintenance", title: "صيانة وتشغيل مباني إدارية", status: "terminated", currency: "EGP", value: 900_000, start: -400, end: -100, terms: "monthly", inst: 12, owner: 4 },

  { client: 19, sector: "petroleum", kind: "fuel_supply", title: "توريد سولار وبنزين — محطات القاهرة الكبرى", status: "active", currency: "EGP", value: 28_800_000, start: -210, end: 155, terms: "monthly", inst: 12, priority: "urgent", owner: 5, signed: -215 },
  { client: 20, sector: "petroleum", kind: "station_ops", title: "تشغيل وإدارة محطة وقود السويس", status: "active", currency: "EGP", value: 6_400_000, start: -100, end: 265, terms: "monthly", inst: 12, owner: 5, signed: -102 },
  { client: 22, sector: "petroleum", kind: "transport", title: "نقل مشتقات بترولية — 120 ألف لتر شهريًا", status: "active", currency: "EGP", value: 9_600_000, start: -55, end: 310, terms: "monthly", inst: 12, priority: "high", owner: 5, signed: -58 },
  { client: 21, sector: "petroleum", kind: "fuel_supply", title: "توريد وقود — محطة الدائري", status: "active", currency: "EGP", value: 4_200_000, start: -300, end: 40, terms: "monthly", inst: 12, owner: 5 },
  { client: 23, sector: "petroleum", kind: "lubricants", title: "توريد زيوت محركات وشحوم صناعية", status: "draft", currency: "EGP", value: 1_350_000, start: 25, end: 390, terms: "quarterly", inst: 4, owner: 5 },
  { client: 20, sector: "petroleum", kind: "logistics", title: "خدمات لوجستية وتخزين مشتقات", status: "expired", currency: "EGP", value: 2_100_000, start: -760, end: -30, terms: "monthly", inst: 12, owner: 5 },
];

const LEADS = [
  { name: "محمد الشريف", company: "سلسلة سوبر ماركت الشفاء", sector: "food", source: "instagram", kind: "distribution", status: "new", value: 750_000, msg: "رغبة في توزيع منتجات سوا فود على 12 فرعًا بالفيوم وبني سويف.", owner: 2, age: 1 },
  { name: "Lulu Market — KSA", company: "Lulu Hypermarket", sector: "food", source: "sawafood", kind: "partnership", status: "qualified", value: 260_000, msg: "طلب كتالوج المنتجات القابلة للتصدير وشهادات الحلال.", owner: 0, age: 4 },
  { name: "عمرو الجندي", company: "مطاعم بيت الحارة", sector: "food", source: "whatsapp", kind: "request", status: "contacted", value: 180_000, msg: "توريد زيوت وأرز بكميات شهرية لـ 9 أفرع.", owner: 2, age: 2 },
  { name: "ياسمين عادل", company: "—", sector: "food", source: "tiktok", kind: "request", status: "new", value: 0, msg: "استفسار عن أماكن بيع منتجات سوا فود في الإسكندرية.", owner: 6, age: 0 },
  { name: "خالد المطيري", company: "مكتب المشوار للسفر", sector: "automotive", source: "masharycar", kind: "request", status: "proposal", value: 420_000, msg: "تأجير 4 سيارات بسائق لمدة 6 أشهر — نقل موظفين.", owner: 3, age: 6 },
  { name: "Sara Nabil", company: "—", sector: "automotive", source: "instagram", kind: "request", status: "new", value: 85_000, msg: "Special request: Mercedes E-Class for wedding, June 12.", owner: 6, age: 1 },
  { name: "شركة الأمل للنقل", company: "الأمل للنقل الجماعي", sector: "automotive", source: "direct", kind: "partnership", status: "contacted", value: 1_900_000, msg: "شراكة لتشغيل 6 كوسترات في رحلات الشركات.", owner: 3, age: 9 },
  { name: "م. تامر فؤاد", company: "مقاولات فؤاد", sector: "automotive", source: "masharycar", kind: "request", status: "lost", value: 300_000, msg: "طلب ونش ومعدات — تم الاعتذار لعدم التوافر.", owner: 3, age: 20 },
  { name: "نيفين سامي", company: "—", sector: "real_estate", source: "instagram", kind: "request", status: "new", value: 4_500_000, msg: "بحث عن شقة 200م بالتجمع الخامس — إيجار أو تمليك.", owner: 4, age: 2 },
  { name: "مجموعة البرج الطبية", company: "البرج الطبية", sector: "real_estate", source: "referral", kind: "request", status: "qualified", value: 14_000_000, msg: "طلب دور إداري كامل 900م بالعاصمة الإدارية.", owner: 4, age: 5 },
  { name: "شركة الواحة للتطوير", company: "الواحة للتطوير", sector: "real_estate", source: "sawaunited", kind: "partnership", status: "proposal", value: 22_000_000, msg: "مشاركة في تطوير كمبوند 18 فدانًا بطريق السويس.", owner: 0, age: 12 },
  { name: "مستودع الأمل للمحروقات", company: "الأمل للمحروقات", sector: "petroleum", source: "direct", kind: "distribution", status: "contacted", value: 6_800_000, msg: "طلب توريد سولار شهري 200 ألف لتر لمستودع العاشر.", owner: 5, age: 7 },
  { name: "النقل السياحي الدولي", company: "ITTC", sector: "petroleum", source: "sawaunited", kind: "request", status: "new", value: 1_250_000, msg: "احتياج بنزين 95 لأسطول 30 سيارة — تعاقد سنوي.", owner: 5, age: 3 },
  { name: "مصنع البلاستيك الحديث", company: "البلاستيك الحديث", sector: "petroleum", source: "exhibition", kind: "request", status: "won", value: 3_300_000, msg: "تم الاتفاق على توريد مشتقات — جارٍ إنشاء العقد.", owner: 5, age: 15 },
];

const CATALOG = [
  { sector: "food", category: "brand", name: "سوا فود — Sawa Food", code: "BRD-001", brand: "Sawa", unit: "علامة", price: 0, qty: 0, status: "available", location: "القاهرة", supplier: "مجموعة سوا يونايتد", specs: "العلامة الأم لمنتجات المجموعة — 120+ علامة شريكة." },
  { sector: "food", category: "brand", name: "نيل ديري", code: "BRD-002", brand: "Nile Dairy", unit: "علامة", price: 0, qty: 0, status: "available", supplier: "مصنع النيل للألبان", specs: "ألبان وأجبان — تصنيع للغير." },
  { sector: "food", category: "product", name: "أرز بسمتي هندي 5 كجم", code: "FD-1001", brand: "Sawa", unit: "كيس", price: 465, cost: 380, qty: 4200, status: "available", location: "مخزن 6 أكتوبر", supplier: "الدلتا للتصنيع الغذائي" },
  { sector: "food", category: "product", name: "زيت عباد شمس 1 لتر", code: "FD-1002", brand: "Sawa", unit: "زجاجة", price: 92, cost: 74, qty: 12500, status: "available", location: "مخزن 6 أكتوبر" },
  { sector: "food", category: "product", name: "مكرونة إيطالية 400 جم", code: "FD-1003", brand: "Sawa", unit: "علبة", price: 34, cost: 25, qty: 9800, status: "available", location: "مخزن العبور" },
  { sector: "food", category: "product", name: "جبن رومي قديم 1 كجم", code: "FD-1004", brand: "نيل ديري", unit: "كجم", price: 320, cost: 258, qty: 640, status: "low", location: "ثلاجة العبور", supplier: "مصنع النيل للألبان" },
  { sector: "food", category: "product", name: "تمر مجدول فاخر 1 كجم", code: "FD-1005", brand: "Sawa", unit: "علبة", price: 285, cost: 210, qty: 1500, status: "available", location: "مخزن الإسكندرية" },
  { sector: "food", category: "product", name: "عسل نحل جبلي 500 جم", code: "FD-1006", brand: "Sawa", unit: "برطمان", price: 240, cost: 165, qty: 900, status: "available" },
  { sector: "food", category: "product", name: "تونة قطع زيت 185 جم", code: "FD-1007", brand: "Sawa", unit: "علبة", price: 58, cost: 44, qty: 15400, status: "available", location: "مخزن 6 أكتوبر" },
  { sector: "food", category: "product", name: "قهوة عربية بالهيل 500 جم", code: "FD-1008", brand: "Sawa", unit: "كيس", price: 310, cost: 235, qty: 120, status: "low", location: "مخزن التصدير" },
  { sector: "food", category: "product", name: "دقيق فاخر استخراج 72%", code: "FD-1009", brand: "مطاحن الدلتا", unit: "شيكارة 25 كجم", price: 640, cost: 545, qty: 2100, status: "available", supplier: "مطاحن وسط الدلتا" },
  { sector: "food", category: "service", name: "خدمة التوزيع الإقليمي — 5 أسواق", code: "FD-SVC-1", brand: "Sawa", unit: "خدمة", price: 0, qty: 0, status: "available", specs: "1,400+ شريك تجزئة، 250+ صنف مُنتقى." },

  { sector: "automotive", category: "vehicle", name: "تويوتا كورولا 2024", code: "CAR-2001", brand: "Toyota", unit: "سيارة", price: 1450, qty: 6, status: "rented", location: "فرع مدينة نصر", specs: "أوتوماتيك · بنزين · 5 راكب · لوحة: أ ص ج 4471 · إيجار يومي." },
  { sector: "automotive", category: "vehicle", name: "هيونداي إلنترا CN7 2023", code: "CAR-2002", brand: "Hyundai", unit: "سيارة", price: 1650, qty: 4, status: "available", location: "فرع القاهرة الجديدة", specs: "أوتوماتيك · بنزين · لوحة: ب د ر 8890." },
  { sector: "automotive", category: "vehicle", name: "نيسان صني 2022", code: "CAR-2003", brand: "Nissan", unit: "سيارة", price: 950, qty: 8, status: "rented", location: "فرع 6 أكتوبر", specs: "اقتصادية · مناسبة لعقود الشركات طويلة الأجل." },
  { sector: "automotive", category: "vehicle", name: "مرسيدس E200 — مناسبات", code: "CAR-2004", brand: "Mercedes", unit: "سيارة", price: 6800, qty: 1, status: "reserved", location: "المرآب الرئيسي", specs: "زفاف ومناسبات · بسائق · حجز مسبق 7 أيام." },
  { sector: "automotive", category: "vehicle", name: "تويوتا فورتشنر 2024", code: "CAR-2005", brand: "Toyota", unit: "سيارة", price: 3900, qty: 2, status: "available", location: "فرع الغردقة", specs: "دفع رباعي · رحلات وسفاري." },
  { sector: "automotive", category: "vehicle", name: "تويوتا كوستر 24 راكبًا", code: "CAR-2006", brand: "Toyota", unit: "أتوبيس", price: 5200, qty: 3, status: "rented", location: "فرع مدينة نصر", specs: "وفود سياحية · بسائق ومرشد." },
  { sector: "automotive", category: "vehicle", name: "ميكروباص هايس 14 راكبًا", code: "CAR-2007", brand: "Toyota", unit: "ميكروباص", price: 2600, qty: 5, status: "available", location: "فرع القاهرة الجديدة" },
  { sector: "automotive", category: "vehicle", name: "شيفروليه دبابة 2021", code: "CAR-2008", brand: "Chevrolet", unit: "سيارة", price: 1150, qty: 4, status: "maintenance", location: "الورشة المركزية", specs: "صيانة دورية — عودة متوقعة خلال 5 أيام." },
  { sector: "automotive", category: "vehicle", name: "كيا سيراتو 2023", code: "CAR-2009", brand: "Kia", unit: "سيارة", price: 1550, qty: 3, status: "available", location: "فرع المعادي" },
  { sector: "automotive", category: "vehicle", name: "BYD F3 2024 (للبيع)", code: "CAR-2010", brand: "BYD", unit: "سيارة", price: 780000, qty: 2, status: "available", location: "معرض مشاري كار", specs: "بيع نقدي أو تقسيط — السعر شامل التراخيص." },
  { sector: "automotive", category: "service", name: "خدمة سائق محترف (يومي)", code: "CAR-SVC-1", brand: "Mashary Cars", unit: "يوم", price: 650, qty: 0, status: "available", specs: "سائقون مدربون · 10 ساعات يوميًا." },

  { sector: "real_estate", category: "property", name: "شقة 180م — التجمع الخامس", code: "RE-3001", brand: "Sawa Estate", unit: "وحدة", price: 7_500_000, qty: 1, status: "available", location: "التجمع الخامس، القاهرة الجديدة", specs: "3 غرف · تشطيب سوبر لوكس · دور 4 · مصعدين." },
  { sector: "real_estate", category: "property", name: "فيلا مستقلة 420م — الشيخ زايد", code: "RE-3002", brand: "Sawa Estate", unit: "فيلا", price: 24_000_000, qty: 1, status: "reserved", location: "كمبوند بالشيخ زايد", specs: "أرض 500م · حديقة خاصة · جراج 3 سيارات." },
  { sector: "real_estate", category: "property", name: "محل تجاري 85م — مدينة نصر", code: "RE-3003", brand: "Sawa Estate", unit: "محل", price: 6_200_000, qty: 1, status: "rented", location: "شارع عباس العقاد", specs: "مؤجَّر بعقد 5 سنوات — عائد سنوي 9%." },
  { sector: "real_estate", category: "property", name: "مكتب إداري 120م — العاصمة الإدارية", code: "RE-3004", brand: "Sawa Estate", unit: "مكتب", price: 5_400_000, qty: 4, status: "available", location: "الداون تاون، العاصمة الإدارية" },
  { sector: "real_estate", category: "property", name: "أرض 5 فدان — طريق السويس", code: "RE-3005", brand: "Sawa Estate", unit: "أرض", price: 38_000_000, qty: 1, status: "available", location: "كم 45 طريق السويس", specs: "نشاط سكني سياحي · رخصة تطوير سارية." },
  { sector: "real_estate", category: "property", name: "شاليه 110م — الساحل الشمالي", code: "RE-3006", brand: "Sawa Estate", unit: "شاليه", price: 3_900_000, qty: 2, status: "rented", location: "سيدي عبد الرحمن", specs: "إيجار موسمي — ذروة الصيف." },
  { sector: "real_estate", category: "property", name: "دور إداري كامل 900م", code: "RE-3007", brand: "Sawa Estate", unit: "دور", price: 21_000_000, qty: 1, status: "available", location: "برج المهندسين", specs: "مقسم 12 مكتبًا · جاهز للتشغيل." },
  { sector: "real_estate", category: "service", name: "خدمة إدارة الأصول والتحصيل", code: "RE-SVC-1", brand: "Sawa Estate", unit: "خدمة", price: 0, qty: 0, status: "available", specs: "تحصيل إيجارات · صيانة · تقارير ربع سنوية." },

  { sector: "petroleum", category: "fuel", name: "بنزين 92", code: "PT-4001", brand: "Sawa Petroleum", unit: "لتر", price: 15.25, cost: 13.8, qty: 240000, status: "available", location: "مستودع مسطرد", specs: "أوكتان 92 · مطابق للمواصفة المصرية." },
  { sector: "petroleum", category: "fuel", name: "بنزين 95", code: "PT-4002", brand: "Sawa Petroleum", unit: "لتر", price: 17.5, cost: 15.9, qty: 90000, status: "available", location: "مستودع السويس" },
  { sector: "petroleum", category: "fuel", name: "سولار", code: "PT-4003", brand: "Sawa Petroleum", unit: "لتر", price: 13.5, cost: 12.1, qty: 520000, status: "available", location: "مستودع مسطرد", specs: "الأعلى طلبًا — عقود النقل والمقاولات." },
  { sector: "petroleum", category: "fuel", name: "غاز طبيعي مضغوط CNG", code: "PT-4004", brand: "Sawa Petroleum", unit: "م³", price: 7.5, cost: 6.2, qty: 60000, status: "low", location: "محطة الدائري" },
  { sector: "petroleum", category: "fuel", name: "زيوت محركات 5W30 (4 لتر)", code: "PT-4005", brand: "Sawa Lube", unit: "عبوة", price: 1250, cost: 980, qty: 3400, status: "available", location: "مخزن العاشر" },
  { sector: "petroleum", category: "fuel", name: "شحم صناعي EP2 (18 كجم)", code: "PT-4006", brand: "Sawa Lube", unit: "برميل", price: 3200, cost: 2600, qty: 420, status: "available" },
  { sector: "petroleum", category: "service", name: "تشغيل محطة وقود متكاملة", code: "PT-SVC-1", brand: "Sawa Petroleum", unit: "خدمة", price: 0, qty: 0, status: "available", specs: "إدارة وتشغيل ومحاسبة يومية وتقارير مخزون." },
];

/**
 * يملأ المنظومة ببيانات تجريبية.
 * بلا `replace` يرفض العمل إن وُجدت أي بيانات حقيقية — الدالة تمسح الجداول قبل الإدخال،
 * فلا يجوز أن تُستدعى عرضًا فوق بيانات عمل.
 */
export async function seedDatabase(
  opts: { replace?: boolean } = {},
): Promise<{ clients: number; contracts: number; payments: number; leads: number; items: number; tasks: number }> {
  if (!opts.replace) {
    const [c] = await db.select({ n: sql<number>`(select count(*) from clients)::int + (select count(*) from contracts)::int + (select count(*) from leads)::int` }).from(sql`(select 1) as _`);
    if (Number(c?.n ?? 0) > 0) throw new Error("المنظومة تحوي بيانات — رفض تحميل البيانات التجريبية فوقها");
  }
  await db.delete(activityLogs);
  await db.delete(contractPayments);
  await db.delete(contracts);
  await db.delete(leads);
  await db.delete(catalogItems);
  await db.delete(tasks);
  await db.delete(clients);
  await db.delete(teamMembers);
  const existingSettings = await db.select().from(companySettings);
  if (!existingSettings[0]) await db.insert(companySettings).values({});

  const team = await db.insert(teamMembers).values(TEAM.map((t) => ({ ...t, active: true }))).returning();
  const teamId = (i: number) => team[i]?.id ?? team[0]!.id;

  const createdClients = await db
    .insert(clients)
    .values(
      CLIENTS.map((c) => ({
        name: c.name,
        legalName: c.legal ?? null,
        kind: c.kind,
        sector: c.sector,
        country: c.country ?? "مصر",
        city: c.city,
        address: `${c.city}${c.country && c.country !== "مصر" ? `، ${c.country}` : ""}`,
        phone: c.phone,
        whatsapp: c.phone.replace(/[^\d]/g, ""),
        email: c.email ?? null,
        website: null,
        taxNumber: c.tax ?? null,
        commercialRegister: c.tax ? `CR-${c.tax}` : null,
        status: c.status ?? "active",
        grade: c.grade ?? "B",
        source: c.source,
        ownerId: teamId(c.owner),
        notes: c.notes ?? null,
      })),
    )
    .returning();
  const clientId = (i: number) => createdClients[i]!.id;

  const year = new Date().getFullYear();
  const createdContracts: (typeof contracts.$inferSelect)[] = [];
  for (let i = 0; i < CONTRACTS.length; i++) {
    const c = CONTRACTS[i]!;
    const code = `SU-${year}-${String(i + 1).padStart(4, "0")}`;
    const [row] = await db
      .insert(contracts)
      .values({
        code,
        clientId: clientId(c.client),
        sector: c.sector,
        kind: c.kind,
        title: c.title,
        description: `${c.title} — ${createdClients[c.client]!.name}. يشمل نطاق التنفيذ والمتابعة الدورية والتقارير الشهرية وفق معايير مجموعة سوا يونايتد.`,
        status: c.status,
        currency: c.currency,
        totalValue: c.value.toFixed(2),
        startDate: d(c.start),
        endDate: d(c.end),
        signedDate: c.signed !== undefined ? d(c.signed) : c.status === "draft" || c.status === "pending_approval" ? null : d(c.start),
        autoRenew: rnd(i + 3) > 0.5,
        noticeDays: [30, 45, 60][Math.floor(rnd(i + 9) * 3)]!,
        paymentTerms: c.terms,
        installments: c.inst,
        priority: c.priority ?? "normal",
        ownerId: teamId(c.owner),
      })
      .returning();
    createdContracts.push(row!);

    const schedule = buildSchedule({
      totalValue: c.value,
      paymentTerms: c.terms,
      installments: c.inst,
      startDate: d(c.start),
      endDate: d(c.end),
      currency: c.currency,
    });
    const rows = schedule.map((p, idx) => {
      const seedVal = i * 31 + idx * 7;
      const r1 = rnd(seedVal);
      const r2 = rnd(seedVal + 11);
      const isPast = p.dueDate < d(0);
      const soon = p.dueDate <= d(14);
      let status = "pending";
      let paidAmount = "0";
      let paidDate: string | null = null;
      let method: string | null = null;
      let reference: string | null = null;
      const isActive = c.status === "active" || c.status === "on_hold";
      if (isActive && (isPast || (soon && r1 > 0.7))) {
        if (r1 < 0.72) {
          status = "paid";
          paidAmount = p.amount;
          paidDate = p.dueDate;
          method = r2 > 0.5 ? "bank_transfer" : r2 > 0.25 ? "cheque" : "cash";
          reference = `${method === "cheque" ? "شيك" : "تحويل"} ${400000 + seedVal}`;
        } else if (r1 < 0.86) {
          status = "partial";
          paidAmount = (Number(p.amount) * 0.5).toFixed(2);
          paidDate = p.dueDate;
          method = "bank_transfer";
        } else {
          status = "overdue";
        }
      } else if (isActive && soon && r1 <= 0.7) {
        status = "pending";
      }
      return { ...p, contractId: row!.id, status, paidAmount, paidDate, method, reference };
    });
    if (rows.length) await db.insert(contractPayments).values(rows);
  }

  await db.insert(leads).values(
    LEADS.map((l, i) => ({
      name: l.name,
      company: l.company === "—" ? null : l.company,
      phone: `+20 1${i % 2 === 0 ? "0" : "1"} ${String(2000000 + i * 137711).slice(0, 3)} ${String(100000 + i * 7331).slice(0, 4)}`,
      whatsapp: `2010${String(1000000 + i * 91337).slice(0, 7)}`,
      email: i % 3 === 0 ? null : `${l.name.split(" ")[0]!.toLowerCase().replace(/[^\w]/g, "")}@mail.com`,
      sector: l.sector,
      source: l.source,
      kind: l.kind,
      status: l.status,
      estimatedValue: l.value.toFixed(2),
      currency: l.sector === "food" && i === 1 ? "USD" : "EGP",
      ownerId: teamId(l.owner),
      message: l.msg,
      followUpDate: d(Math.round(rnd(i + 40) * 12) - 2),
      convertedClientId: l.status === "won" ? clientId(23) : null,
    })),
  );

  await db.insert(catalogItems).values(
    CATALOG.map((c) => ({
      sector: c.sector,
      category: c.category,
      name: c.name,
      code: c.code,
      brand: c.brand,
      unit: c.unit,
      price: c.price.toFixed(2),
      cost: ("cost" in c ? Number(c.cost) : 0).toFixed(2),
      currency: "EGP",
      quantity: c.qty,
      status: c.status,
      location: "location" in c ? String(c.location ?? "") : null,
      supplier: "supplier" in c ? String(c.supplier ?? "") : null,
      specs: "specs" in c ? String(c.specs ?? "") : null,
    })),
  );

  const TASKS = [
    { title: "متابعة اعتماد مناقصة بنك الإقليم (22 سيارة)", entity: "contract", idx: 11, priority: "urgent", due: 2, assignee: 0, sector: "automotive" },
    { title: "تحصيل دفعة متأخرة — مصنع النيل للألبان", entity: "contract", idx: 3, priority: "high", due: 1, assignee: 2, sector: "food" },
    { title: "تجهيز كتالوج التصدير وشهادات الحلال للولو ماركت", entity: "lead", idx: 0, priority: "high", due: 4, assignee: 2, sector: "food" },
    { title: "معاينة الدور الإداري 900م مع مجموعة البرج الطبية", entity: "lead", idx: 0, priority: "normal", due: 6, assignee: 4, sector: "real_estate" },
    { title: "تجديد رخص 3 ميكروباصات — فرع القاهرة الجديدة", entity: "catalog", idx: 0, priority: "normal", due: 9, assignee: 3, sector: "automotive" },
    { title: "مراجعة مخزون السولار بمستودع مسطرد", entity: "catalog", idx: 0, priority: "high", due: 3, assignee: 5, sector: "petroleum" },
    { title: "إعداد تقرير أداء ربع سنوي لمجلس الإدارة", entity: "general", idx: 0, priority: "high", due: 12, assignee: 0, sector: null },
    { title: "زيارة هايبر وان لمراجعة خطة الإدراج الجديدة", entity: "client", idx: 0, priority: "normal", due: 5, assignee: 2, sector: "food" },
    { title: "الرد على طلبات واتساب الواردة (مشاري كار)", entity: "lead", idx: 0, priority: "normal", due: 0, assignee: 6, sector: "automotive" },
    { title: "تحديث بيانات العملاء الضريبية قبل نهاية الربع", entity: "general", idx: 0, priority: "low", due: 18, assignee: 1, sector: null },
    { title: "صيانة دورية لسيارة شيفروليه دبابة", entity: "catalog", idx: 0, priority: "normal", due: 5, assignee: 3, sector: "automotive", status: "in_progress" },
    { title: "مراجعة عقد تطوير مشروع الديار — الدفعة الثالثة", entity: "contract", idx: 15, priority: "urgent", due: 7, assignee: 4, sector: "real_estate" },
  ];

  await db.insert(tasks).values(
    TASKS.map((t) => {
      const target = t.entity === "contract" ? createdContracts[t.idx] : undefined;
      return {
        title: t.title,
        description: `مهمة مرتبطة بـ ${t.entity === "contract" ? `العقد ${target?.code ?? ""}` : t.entity === "client" ? createdClients[t.idx]!.name : t.entity === "lead" ? `طلب وارد` : "أصول المجموعة"}.`,
        dueDate: d(t.due),
        priority: t.priority,
        status: ("status" in t ? String(t.status) : "todo") as string,
        assignee: TEAM[t.assignee]!.name,
        sector: t.sector,
        entityType: t.entity,
        entityId: t.entity === "contract" ? (target?.id ?? null) : t.entity === "client" ? clientId(t.idx) : null,
      };
    }),
  );

  await db.insert(activityLogs).values([
    { entityType: "settings", entityId: 1, action: "seed", description: "تهيئة قاعدة بيانات منظومة سوا يونايتد ببيانات الأنشطة الأربعة", actor: "النظام" },
    { entityType: "client", entityId: clientId(0), action: "create", description: "إضافة عميل: هايبر وان ماركت — قطاع الأغذية", actor: TEAM[2]!.name },
    { entityType: "contract", entityId: createdContracts[0]!.id, action: "create", description: `إنشاء العقد ${createdContracts[0]!.code} — إدراج 42 صنفًا`, actor: TEAM[1]!.name },
    { entityType: "contract", entityId: createdContracts[8]!.id, action: "status", description: `تفعيل العقد ${createdContracts[8]!.code} — إدارة أسطول النيل للسياحة`, actor: TEAM[3]!.name },
    { entityType: "lead", entityId: 1, action: "create", description: "طلب توزيع جديد عبر إنستجرام — sawa.united.egypt", actor: TEAM[6]!.name },
    { entityType: "contract", entityId: createdContracts[21]!.id, action: "payment", description: `تحصيل دفعة من عقد ${createdContracts[21]!.code} — مصر للبترول`, actor: TEAM[5]!.name },
    { entityType: "catalog", entityId: 1, action: "create", description: "تحديث كتالوج المنتجات والأصول عبر القطاعات الأربعة", actor: "النظام" },
  ]);

  return {
    clients: createdClients.length,
    contracts: createdContracts.length,
    payments: await db.select({ c: sql<number>`count(*)::int` }).from(contractPayments).then((r) => r[0]!.c),
    leads: LEADS.length,
    items: CATALOG.length,
    tasks: TASKS.length,
  };
}
