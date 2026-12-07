import { defineConfig, globalIgnores } from "eslint/config";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

// قواعد React Compiler الصارمة تُظهر كتحذيرات: صفحات الخادم الديناميكية تقرأ الوقت الحالي عمدًا،
// وتهيئة الحالة من المتصفح داخل useEffect نمط مقصود في مكونات الواجهة (PWA، سطح المكتب).
const relaxed = nextCoreWebVitals.map((cfg) =>
  cfg.plugins && cfg.plugins["react-hooks"]
    ? { ...cfg, rules: { ...cfg.rules, "react-hooks/purity": "warn", "react-hooks/set-state-in-effect": "warn" } }
    : cfg,
);

export default defineConfig([...relaxed, globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "desktop/**", "coverage/**"])]);
