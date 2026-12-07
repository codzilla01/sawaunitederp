import { globalSearch } from "@/lib/data";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = url.searchParams.get("q")?.trim() ?? "";
  if (q.length < 2) return Response.json({ clients: [], contracts: [], leads: [], items: [] });
  try {
    const data = await globalSearch(q);
    return Response.json(data);
  } catch {
    return Response.json({ clients: [], contracts: [], leads: [], items: [] }, { status: 500 });
  }
}
