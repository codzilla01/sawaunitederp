import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { backups } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { canAdmin } from "@/lib/domain";
import { getObject } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user || !canAdmin(user.role)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });

  const [b] = await db.select().from(backups).where(eq(backups.id, Number(id)));
  if (!b) return Response.json({ ok: false, error: "not found" }, { status: 404 });

  const bytes = await getObject(b.storage === "s3" ? "s3" : "local", b.path);
  if (!bytes) return Response.json({ ok: false, error: "missing" }, { status: 410 });

  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${b.name}"`,
      "Content-Length": String(bytes.byteLength),
    },
  });
}

export async function HEAD(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const res = await GET(req, ctx);
  return new NextResponse(null, { status: res.status, headers: res.headers });
}
