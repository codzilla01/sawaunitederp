import type { MetadataRoute } from "next";

/**
 * بيان تطبيق الويب القابل للتثبيت (PWA) — يجعل المنظومة تُثبَّت كتطبيق سطح مكتب
 * من Chrome/Edge بنافذة مستقلة وأيقونة في شريط المهام والقائمة «ابدأ».
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "منظومة سوا يونايتد — إدارة النشاط والتعاقدات",
    short_name: "سوا يونايتد",
    description:
      "إدارة العملاء والتعاقدات والدفعات والفواتير والفرص والأصول عبر قطاعات الأغذية والسيارات والعقارات والبترول.",
    lang: "ar",
    dir: "rtl",
    scope: "/",
    start_url: "/dashboard",
    id: "/dashboard",
    display: "standalone",
    display_override: ["window-controls-overlay", "standalone", "minimal-ui"],
    orientation: "any",
    background_color: "#f5f3ed",
    theme_color: "#0e1512",
    categories: ["business", "finance", "productivity"],
    shortcuts: [
      { name: "التعاقدات", url: "/contracts", description: "دورة حياة العقود والتجديدات" },
      { name: "العملاء", url: "/clients", description: "قاعدة جهات التعاقد" },
      { name: "الدفعات والتحصيل", url: "/payments", description: "الاستحقاقات والمتأخرات" },
      { name: "الفواتير والضرائب", url: "/invoices", description: "الفواتير وربط ETA" },
      { name: "حالة النظام", url: "/system", description: "الجاهزية والنسخ الاحتياطي" },
    ],
    icons: [
      { src: "/icon", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icon", sizes: "192x192", type: "image/png", purpose: "any" },
    ],
  };
}
