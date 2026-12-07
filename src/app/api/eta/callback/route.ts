import { eq } from "drizzle-orm";
import { db } from "@/db";
import { etaSubmissions } from "@/db/schema";
import { safeEqual } from "@/lib/server-security";

export const dynamic = "force-dynamic";

/**
 * استقبال تحديثات حالة المستندات من منظومة ETA (Webhook).
 * يُتحقق من التوقيع المشترك عبر ETA_CALLBACK_SECRET إن كان مضبوطًا.
 */
export async function POST(req: Request) {
  // يفشل مغلقًا: بلا ETA_CALLBACK_SECRET لا يُقبل أي استدعاء (كان يقبل الجميع فيستطيع أي أحد تغيير حالات الفواتير)
  const secret = process.env.ETA_CALLBACK_SECRET;
  const provided = req.headers.get("x-eta-secret");
  if (!secret || !provided || !safeEqual(provided, secret)) {
    return Response.json({ ok: false, error: "invalid signature" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false, error: "bad json" }, { status: 400 });
  }

  const data = Array.isArray(body) ? body[0] : body;
  const payload = (data ?? {}) as Record<string, unknown>;
  const uuid = String(payload.uuid ?? payload.documentUuid ?? "");
  const status = String(payload.status ?? "");
  if (!uuid) return Response.json({ ok: false, error: "missing uuid" }, { status: 400 });

  const mapped =
    status === "Valid" ? "accepted" : status === "Invalid" ? "rejected" : status === "Submitted" ? "submitted" : status.toLowerCase() || "submitted";

  const found = await db.select().from(etaSubmissions).where(eq(etaSubmissions.documentUuid, uuid));
  const target = found[0];
  if (!target) return Response.json({ ok: false, error: "unknown document" }, { status: 404 });

  await db
    .update(etaSubmissions)
    .set({
      status: mapped,
      etaUuid: uuid,
      etaNumber: payload.number ? String(payload.number) : target.etaNumber,
      responseSummary: JSON.stringify(payload).slice(0, 1800),
    })
    .where(eq(etaSubmissions.id, target.id));

  return Response.json({ ok: true, id: target.id, status: mapped });
}

export async function GET() {
  return Response.json({ ok: true, service: "eta-callback", method: "POST" });
}
