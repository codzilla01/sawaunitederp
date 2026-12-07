import { createHash, createHmac } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * طبقة تخزين موحّدة: S3 (أو أي تخزين متوافق) إن وُجدت متغيرات البيئة، وإلا القرص المحلي.
 * S3_BUCKET · S3_REGION · S3_ACCESS_KEY · S3_SECRET_KEY · [S3_ENDPOINT]
 */

/**
 * مجلد البيانات قابل للتحويل عبر SAWA_DATA_DIR — ضروري في تطبيق سطح المكتب
 * حيث يكون مجلد البرنامج للقراءة فقط، فيُوجَّه إلى مجلد بيانات المستخدم.
 */
export const DATA_DIR = process.env.SAWA_DATA_DIR || "data";
const ROOT = path.isAbsolute(DATA_DIR) ? DATA_DIR : path.join(/*turbopackIgnore: true*/ process.cwd(), DATA_DIR);
export const dataRoot = () => ROOT;
export type StorageBackend = "s3" | "local";

export function s3Configured() {
  return Boolean(process.env.S3_BUCKET && process.env.S3_REGION && process.env.S3_ACCESS_KEY && process.env.S3_SECRET_KEY);
}
export function backendName(): StorageBackend {
  return s3Configured() ? "s3" : "local";
}
export function storageLabel() {
  return s3Configured() ? `Amazon S3 — ${process.env.S3_BUCKET}` : "قرص الخادم (data/uploads) — اضبط S3 للنشر الفعلي";
}

const sha256hex = (d: string | Uint8Array) => createHash("sha256").update(d).digest("hex");
const hmac = (key: Uint8Array | string, data: string) => createHmac("sha256", key as never).update(data).digest();

async function s3Request(method: "PUT" | "GET" | "DELETE", key: string, body?: Uint8Array, contentType?: string) {
  const region = process.env.S3_REGION!;
  const bucket = process.env.S3_BUCKET!;
  const accessKey = process.env.S3_ACCESS_KEY!;
  const secret = process.env.S3_SECRET_KEY!;
  const endpoint = process.env.S3_ENDPOINT || `https://s3.${region}.amazonaws.com`;
  const base = new URL(endpoint);
  const host = base.host;
  const prefix = base.pathname.replace(/\/$/, "");
  const encodedKey = key.split("/").map(encodeURIComponent).join("/");
  const pathname = `${prefix}/${bucket}/${encodedKey}`;
  const url = `${base.protocol}//${host}${pathname}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256hex(body ?? "");

  const headers: Record<string, string> = {
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (method === "PUT" && contentType) headers["content-type"] = contentType;

  const signedKeys = Object.keys(headers).sort();
  const canonicalHeaders = signedKeys.map((k) => `${k}:${headers[k]!.trim()}\n`).join("");
  const canonicalRequest = [method, pathname, "", canonicalHeaders, signedKeys.join(";"), payloadHash].join("\n");
  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256hex(canonicalRequest)].join("\n");

  const kDate = hmac(`AWS4${secret}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, "s3");
  const kSigning = hmac(kService, "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign).digest("hex");
  headers.Authorization = `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signedKeys.join(";")}, Signature=${signature}`;

  return fetch(url, { method, headers, body: method === "PUT" && body ? Buffer.from(body) : undefined });
}

export async function putObject(key: string, body: Uint8Array, contentType: string): Promise<{ storage: StorageBackend; path: string }> {
  if (s3Configured()) {
    const res = await s3Request("PUT", key, body, contentType);
    if (!res.ok) throw new Error(`S3 PUT failed (${res.status}): ${await res.text()}`);
    return { storage: "s3", path: key };
  }
  const abs = path.join(ROOT, key);
  await mkdir(path.dirname(abs), { recursive: true });
  await writeFile(abs, Buffer.from(body));
  return { storage: "local", path: key };
}

export async function getObject(storage: StorageBackend, key: string): Promise<Uint8Array | null> {
  try {
    if (storage === "s3" && s3Configured()) {
      const res = await s3Request("GET", key);
      if (!res.ok) return null;
      return new Uint8Array(await res.arrayBuffer());
    }
    return new Uint8Array(await readFile(path.join(ROOT, key)));
  } catch {
    // رجوع احتياطي: قد يكون الملف رُفع محليًا قبل تفعيل S3
    try {
      return new Uint8Array(await readFile(path.join(ROOT, key)));
    } catch {
      return null;
    }
  }
}

export async function removeObject(storage: StorageBackend, key: string) {
  try {
    if (storage === "s3" && s3Configured()) await s3Request("DELETE", key);
    else await rm(path.join(ROOT, key), { force: true });
  } catch {
    /* لا يُفشل الحذف المنطقي */
  }
}
