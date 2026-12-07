import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  // قيود لا تكسر سكربتات Next الداخلية: منع التأطير، وحصر النماذج والـ base، ومنع الكائنات المضمّنة
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  /**
   * إخراج مستقل (standalone) يحمل كل ما يلزم لتشغيل الخادم (Docker/تطبيق سطح المكتب)
   * دون node_modules الكامل — يُنتج .next/standalone/server.js
   */
  output: "standalone",
  poweredByHeader: false,
  // رفع المستندات (حتى 15MB) يمرّ عبر Server Actions — الحدّ الافتراضي 1MB كان يفشل الرفع الأكبر
  experimental: {
    serverActions: { bodySizeLimit: "16mb" },
  },
  // ملفات الترحيل تُقرأ وقت التشغيل (لا تُستورد) فلا يلتقطها التتبّع تلقائيًا
  outputFileTracingIncludes: {
    "/*": ["./drizzle/**/*"],
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
