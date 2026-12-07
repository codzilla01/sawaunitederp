import { eq } from "drizzle-orm";
import { db } from "@/db";
import { documents } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getObject } from "@/lib/storage";
import { downloadHeaders } from "@/lib/upload-policy";

export const dynamic = "force-dynamic";

/**
 * تقديم مستند. PDF والصور فقط تُعرض داخل الصفحة؛ كل ما عداها تنزيل صريح،
 * مع nosniff وCSP مقيِّدة — فلا يمكن لمستند مرفوع أن ينفّذ سكربتًا بصلاحيات المستخدم المسجَّل.
 * النوع يُشتق من امتداد الاسم المخزَّن (قائمة بيضاء) لا من MIME المحفوظ.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });

  const docId = Number(id);
  if (!Number.isInteger(docId) || docId <= 0) return Response.json({ ok: false, error: "not found" }, { status: 404 });

  const [doc] = await db.select().from(documents).where(eq(documents.id, docId));
  if (!doc) return Response.json({ ok: false, error: "not found" }, { status: 404 });

  const bytes = await getObject(doc.storage === "s3" ? "s3" : "local", doc.path);
  if (!bytes) return Response.json({ ok: false, error: "file missing" }, { status: 410 });

  return new Response(Buffer.from(bytes), { headers: downloadHeaders(doc.name, doc.mime, bytes.byteLength) });
}
