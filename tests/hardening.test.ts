import { describe, expect, it } from "vitest";
import { appBaseUrl, escapeHtml, isValidEmail, safeNext, trustProxy } from "@/lib/security";
import { nextSequentialCode, sequenceOf, yearPrefix } from "@/lib/numbering";
import { isForeignKeyViolation, isUniqueViolation, pgCode } from "@/lib/db-errors";
import { ACCEPT_ATTR, checkUpload, downloadHeaders, extensionOf, matchesSignature } from "@/lib/upload-policy";
import { hashResetToken, isCronRequest, safeEqual } from "@/lib/server-security";
import { parseBackupFile } from "@/lib/backup";

describe("safeNext — منع إعادة التوجيه المفتوحة", () => {
  it("يقبل المسارات الداخلية", () => {
    expect(safeNext("/contracts/5?tab=payments")).toBe("/contracts/5?tab=payments");
    expect(safeNext("/dashboard")).toBe("/dashboard");
  });

  it("يرفض الروابط الخارجية بكل صورها", () => {
    for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "\\\\evil.com", "javascript:alert(1)", "evil.com", "", "/a\r\nSet-Cookie: x=1", "/a\\b"]) {
      expect(safeNext(bad)).toBe("/dashboard");
    }
  });

  it("يرفض غير النصوص ويستعمل البديل المحدد", () => {
    expect(safeNext(null)).toBe("/dashboard");
    expect(safeNext(undefined, "/x")).toBe("/x");
    expect(safeNext(["/a"])).toBe("/dashboard");
  });

  it("لا يعيد التوجيه إلى صفحات الدخول والإعداد (حلقات)", () => {
    expect(safeNext("/login?next=/x")).toBe("/dashboard");
    expect(safeNext("/setup")).toBe("/dashboard");
    expect(safeNext("/api/logout")).toBe("/dashboard");
    expect(safeNext("/loginfo")).toBe("/loginfo");
  });
});

describe("أدوات HTML والبريد", () => {
  it("escapeHtml يعطّل الوسوم", () => {
    expect(escapeHtml(`<img src=x onerror="a()">&'`)).toBe("&lt;img src=x onerror=&quot;a()&quot;&gt;&amp;&#39;");
    expect(escapeHtml(null)).toBe("");
  });

  it("isValidEmail", () => {
    expect(isValidEmail("a@b.co")).toBe(true);
    expect(isValidEmail("no-at.com")).toBe(false);
    expect(isValidEmail("a b@c.com")).toBe(false);
    expect(isValidEmail("a@b")).toBe(false);
  });

  it("appBaseUrl يعتمد APP_URL فقط وبروتوكولات http/https", () => {
    expect(appBaseUrl({ APP_URL: "https://erp.example.com/" })).toBe("https://erp.example.com");
    expect(appBaseUrl({ APP_URL: "https://x.com/app/" })).toBe("https://x.com/app");
    expect(appBaseUrl({ APP_URL: "javascript:alert(1)" })).toBeNull();
    expect(appBaseUrl({})).toBeNull();
  });

  it("trustProxy افتراضيًا مغلق", () => {
    expect(trustProxy({})).toBe(false);
    expect(trustProxy({ TRUST_PROXY: "true" })).toBe(true);
    expect(trustProxy({ TRUST_PROXY: "0" })).toBe(false);
  });
});

describe("الترقيم التسلسلي", () => {
  const prefix = yearPrefix("SU", 2026);
  it("البادئة", () => expect(prefix).toBe("SU-2026-"));

  it("أول رقم", () => expect(nextSequentialCode(prefix, [])).toBe("SU-2026-0001"));

  it("يتجاوز أكبر رقم لا عدد السجلات (بعد الحذف لا يتكرر)", () => {
    // محذوفة 0002 — العدد 2 لكن أكبر رقم 3
    expect(nextSequentialCode(prefix, ["SU-2026-0001", "SU-2026-0003"])).toBe("SU-2026-0004");
  });

  it("يتجاهل الأرقام اليدوية الشاذة وسنوات أخرى", () => {
    expect(nextSequentialCode(prefix, ["SU-2026-ABC", "SU-2025-0099", "CUSTOM-1", "SU-2026-0007"])).toBe("SU-2026-0008");
    expect(sequenceOf("SU-2026-0042", prefix)).toBe(42);
    expect(sequenceOf("SU-2026-0042x", prefix)).toBeNull();
  });

  it("يتسع لأكثر من أربع خانات", () => {
    expect(nextSequentialCode(prefix, ["SU-2026-9999"])).toBe("SU-2026-10000");
  });
});

describe("قراءة أخطاء PostgreSQL", () => {
  // drizzle يغلّف خطأ pg: الرسالة «Failed query» والرمز في cause
  const wrapped = Object.assign(new Error("Failed query: insert into ..."), {
    cause: Object.assign(new Error("duplicate key value violates unique constraint"), { code: "23505", constraint: "contracts_code_idx" }),
  });

  it("يكتشف 23505 داخل cause", () => {
    expect(pgCode(wrapped)).toBe("23505");
    expect(isUniqueViolation(wrapped)).toBe(true);
    expect(isUniqueViolation(wrapped, "contracts_code")).toBe(true);
    expect(isUniqueViolation(wrapped, "other_idx")).toBe(false);
  });

  it("لا يخلط بين الأخطاء", () => {
    expect(isUniqueViolation(new Error("unique"))).toBe(false);
    expect(isForeignKeyViolation({ code: "23503" })).toBe(true);
    expect(isUniqueViolation(null)).toBe(false);
  });
});

describe("سياسة رفع المستندات", () => {
  const pdf = new TextEncoder().encode("%PDF-1.7\n...");
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
  const html = new TextEncoder().encode("<html><script>alert(1)</script>");

  it("يقبل PDF وصور حقيقية", () => {
    expect(checkUpload("عقد.pdf", 1000, pdf)).toMatchObject({ ok: true, ext: "pdf", inline: true });
    expect(checkUpload("a.PNG", 1000, png)).toMatchObject({ ok: true, ext: "png", mime: "image/png" });
  });

  it("يرفض الامتدادات الخطرة والمجهولة", () => {
    for (const name of ["x.html", "x.svg", "x.js", "x.exe", "x.php", "x", ".htaccess", "x.pdf.html"]) {
      expect(checkUpload(name, 100, html).ok).toBe(false);
    }
  });

  it("يرفض ملفًا أعيدت تسميته (التوقيع لا يطابق الامتداد)", () => {
    expect(checkUpload("evil.pdf", 100, html).ok).toBe(false);
    expect(checkUpload("evil.png", 100, pdf).ok).toBe(false);
    expect(matchesSignature("docx", Uint8Array.from([0x50, 0x4b, 0x03, 0x04]))).toBe(true);
  });

  it("يرفض الفارغ والكبير", () => {
    expect(checkUpload("a.pdf", 0, pdf).ok).toBe(false);
    expect(checkUpload("a.pdf", 16 * 1024 * 1024, pdf).ok).toBe(false);
  });

  it("يشتق الامتداد من آخر جزء فقط", () => {
    expect(extensionOf("C:\\x\\y.tar.gz")).toBe("gz");
    expect(extensionOf("noext")).toBe("");
    expect(ACCEPT_ATTR).toContain(".pdf");
    expect(ACCEPT_ATTR).not.toContain(".html");
  });

  it("ترويسات التقديم: inline للـ PDF فقط وnosniff دائمًا", () => {
    const p = downloadHeaders("a.pdf", "text/html", 10);
    expect(p["Content-Type"]).toBe("application/pdf");
    expect(p["Content-Disposition"]).toMatch(/^inline/);
    const d = downloadHeaders("a.docx", "text/html", 10);
    expect(d["Content-Disposition"]).toMatch(/^attachment/);
    const unknown = downloadHeaders("evil.html", "text/html", 10);
    expect(unknown["Content-Type"]).toBe("application/octet-stream");
    expect(unknown["Content-Disposition"]).toMatch(/^attachment/);
    expect(unknown["X-Content-Type-Options"]).toBe("nosniff");
    expect(unknown["Content-Security-Policy"]).toContain("sandbox");
  });
});

describe("أسرار الخادم", () => {
  it("safeEqual", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
    expect(safeEqual("", "")).toBe(true);
  });

  it("isCronRequest يفشل مغلقًا بلا CRON_SECRET", () => {
    const prev = process.env.CRON_SECRET;
    try {
      delete process.env.CRON_SECRET;
      expect(isCronRequest(new Request("http://x", { headers: { "x-cron-secret": "" } }))).toBe(false);
      expect(isCronRequest(new Request("http://x", { headers: { "x-cron-secret": "anything" } }))).toBe(false);
      process.env.CRON_SECRET = "s3cret-value";
      expect(isCronRequest(new Request("http://x", { headers: { "x-cron-secret": "s3cret-value" } }))).toBe(true);
      expect(isCronRequest(new Request("http://x", { headers: { "x-cron-secret": "wrong" } }))).toBe(false);
      expect(isCronRequest(new Request("http://x"))).toBe(false);
    } finally {
      if (prev === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = prev;
    }
  });

  it("رمز الاستعادة يُجزَّأ بثبات ولا يساوي الخام", () => {
    expect(hashResetToken("abc")).toBe(hashResetToken("abc"));
    expect(hashResetToken("abc")).not.toBe("abc");
    expect(hashResetToken("abc")).toHaveLength(64);
  });
});

describe("التحقق من ملف النسخة الاحتياطية", () => {
  const admin = { id: 1, role: "admin", active: true };
  const base = { version: 2, dump: { users: [admin], company_settings: [{ id: 1 }] } };

  it("يقبل نسخة سليمة", () => {
    expect(parseBackupFile(JSON.stringify(base)).ok).toBe(true);
  });

  it("يرفض JSON تالفًا وصيغًا غريبة", () => {
    expect(parseBackupFile("{").ok).toBe(false);
    expect(parseBackupFile("[]").ok).toBe(false);
    expect(parseBackupFile(JSON.stringify({ version: 2 })).ok).toBe(false);
    expect(parseBackupFile(JSON.stringify({ ...base, version: 9 })).ok).toBe(false);
  });

  it("يرفض نسخة بلا مدير فعّال حتى لا تُقفل المنظومة", () => {
    const noAdmin = { version: 2, dump: { users: [{ id: 1, role: "viewer", active: true }], company_settings: [] } };
    const r = parseBackupFile(JSON.stringify(noAdmin));
    expect(r.ok).toBe(false);
    const inactive = { version: 2, dump: { users: [{ id: 1, role: "admin", active: false }], company_settings: [] } };
    expect(parseBackupFile(JSON.stringify(inactive)).ok).toBe(false);
  });

  it("يرفض جدولًا ليس قائمة", () => {
    const bad = { version: 2, dump: { users: [admin], company_settings: [], clients: "x" } };
    expect(parseBackupFile(JSON.stringify(bad)).ok).toBe(false);
  });
});
