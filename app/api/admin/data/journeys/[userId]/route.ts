import { requireAdminDataSession } from "@/lib/admin-data/auth";
import { getUserJourneyDetail } from "@/lib/admin-data/query-journeys";
const headers = { "Cache-Control": "private, no-store" };
export async function GET(request: Request, context: { params: Promise<{ userId: string }> }) {
  const auth = await requireAdminDataSession();
  if (!auth.ok) return Response.json({ error: "Unauthorized" }, { status: auth.status, headers });
  const { userId } = await context.params;
  if (!userId || !/^[A-Za-z0-9_-]+$/.test(userId)) return Response.json({ error: "Invalid user" }, { status: 400, headers });
  try { const detail = await getUserJourneyDetail(userId); return detail ? Response.json(detail, { headers }) : Response.json({ error: "Not found" }, { status: 404, headers }); } catch { return Response.json({ error: "Journey unavailable" }, { status: 500, headers }); }
}
