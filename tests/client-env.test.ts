import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * مكوّنات العميل لا ترى متغيرات البيئة (تُستبدل بفراغ في حزمة المتصفح)، فقراءتها هناك
 * تُنتج HTML مختلفًا بين الخادم والمتصفح ⇒ خطأ React 418. تُحسب القيم في الخادم وتُمرَّر كخصائص.
 */
function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(tsx?|jsx?)$/.test(e.name)) out.push(p);
  }
  return out;
}

describe("مكوّنات العميل لا تقرأ process.env", () => {
  it("لا استخدام لـ process.env (عدا NODE_ENV) داخل ملفات 'use client'", () => {
    const offenders: string[] = [];
    for (const file of walk(path.resolve(__dirname, "../src"))) {
      const src = fs.readFileSync(file, "utf8");
      if (!/^\s*(["'])use client\1/.test(src)) continue;
      const bad = src.match(/process\.env\.(?!NODE_ENV\b)\w+|process\.env\[/g);
      if (bad) offenders.push(`${path.relative(process.cwd(), file)}: ${bad.join(", ")}`);
    }
    expect(offenders).toEqual([]);
  });
});
