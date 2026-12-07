/**
 * سياسة رفع المستندات وتقديمها.
 * لا نثق باسم الملف ولا بنوع MIME القادم من المتصفح: النوع يُشتق من الامتثال لقائمة بيضاء
 * من الامتدادات، ونتحقق من توقيع البايتات الأولى للصيغ التي لها توقيع معروف،
 * ولا نعرض «داخل الصفحة» (inline) إلا PDF والصور — وكل ما عداه تنزيل صريح.
 * (رفع ملف HTML/SVG وعرضه من نفس نطاق المنظومة يتيح تنفيذ سكربت بصلاحيات المستخدم المسجّل.)
 */

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

type TypeInfo = { mime: string; inline: boolean };

const OFFICE = "application/vnd.openxmlformats-officedocument";

export const ALLOWED_TYPES: Record<string, TypeInfo> = {
  pdf: { mime: "application/pdf", inline: true },
  png: { mime: "image/png", inline: true },
  jpg: { mime: "image/jpeg", inline: true },
  jpeg: { mime: "image/jpeg", inline: true },
  webp: { mime: "image/webp", inline: true },
  gif: { mime: "image/gif", inline: true },
  txt: { mime: "text/plain; charset=utf-8", inline: false },
  csv: { mime: "text/csv; charset=utf-8", inline: false },
  doc: { mime: "application/msword", inline: false },
  docx: { mime: `${OFFICE}.wordprocessingml.document`, inline: false },
  xls: { mime: "application/vnd.ms-excel", inline: false },
  xlsx: { mime: `${OFFICE}.spreadsheetml.sheet`, inline: false },
  ppt: { mime: "application/vnd.ms-powerpoint", inline: false },
  pptx: { mime: `${OFFICE}.presentationml.presentation`, inline: false },
  zip: { mime: "application/zip", inline: false },
};

export const ALLOWED_EXTENSIONS = Object.keys(ALLOWED_TYPES);
/** قيمة خاصية accept في عنصر الإدخال */
export const ACCEPT_ATTR = ALLOWED_EXTENSIONS.map((e) => `.${e}`).join(",");

export function extensionOf(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
}

const startsWith = (bytes: Uint8Array, sig: number[], offset = 0) => sig.every((b, i) => bytes[offset + i] === b);

/** تحقق من توقيع الملف للصيغ المعروفة. الصيغ بلا توقيع واضح تُقبل بحسب الامتداد. */
export function matchesSignature(ext: string, bytes: Uint8Array): boolean {
  switch (ext) {
    case "pdf":
      // %PDF- قد يسبقها بضعة بايتات في بعض الملفات، فنبحث في أول 1024 بايت
      return new TextDecoder("latin1").decode(bytes.slice(0, 1024)).includes("%PDF-");
    case "png":
      return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "jpg":
    case "jpeg":
      return startsWith(bytes, [0xff, 0xd8, 0xff]);
    case "gif":
      return startsWith(bytes, [0x47, 0x49, 0x46, 0x38]);
    case "webp":
      return startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8);
    case "docx":
    case "xlsx":
    case "pptx":
    case "zip":
      return startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) || startsWith(bytes, [0x50, 0x4b, 0x05, 0x06]);
    case "doc":
    case "xls":
    case "ppt":
      return startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    default:
      return true;
  }
}

export type UploadCheck =
  | { ok: true; ext: string; mime: string; inline: boolean }
  | { ok: false; error: string };

export function checkUpload(filename: string, size: number, head: Uint8Array): UploadCheck {
  if (!filename) return { ok: false, error: "اسم الملف غير صالح" };
  if (size <= 0) return { ok: false, error: "الملف فارغ" };
  if (size > MAX_UPLOAD_BYTES) return { ok: false, error: "حجم الملف يتجاوز 15 ميجابايت" };
  const ext = extensionOf(filename);
  const info = ALLOWED_TYPES[ext];
  if (!info) {
    return { ok: false, error: `نوع الملف غير مسموح (.${ext || "؟"}) — المسموح: PDF وصور وملفات Office وCSV وTXT وZIP` };
  }
  if (!matchesSignature(ext, head)) {
    return { ok: false, error: `محتوى الملف لا يطابق امتداده (.${ext}) — قد يكون تالفًا أو مُعاد تسميته` };
  }
  return { ok: true, ext, mime: info.mime, inline: info.inline };
}

/** ترويسات التقديم الآمنة لملف مخزَّن */
export function downloadHeaders(name: string, storedMime: string, size: number): Record<string, string> {
  const ext = extensionOf(name);
  const info = ALLOWED_TYPES[ext];
  const inline = Boolean(info?.inline);
  const encoded = encodeURIComponent(name);
  return {
    "Content-Type": info?.mime ?? "application/octet-stream",
    "Content-Length": String(size),
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${encoded}"; filename*=UTF-8''${encoded}`,
    "X-Content-Type-Options": "nosniff",
    // حتى لو فُسِّر الملف كصفحة، لا ينفّذ سكربتًا ولا يصل إلى كوكي/واجهة المنظومة
    "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
    "Cache-Control": "private, max-age=300",
    ...(storedMime ? {} : {}),
  };
}
