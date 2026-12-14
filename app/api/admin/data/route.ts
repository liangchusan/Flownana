import { requireAdminDataSession } from "@/lib/admin-data/auth";
import { getAdminDataByTab } from "@/lib/admin-data/query";
import { dashboardParameters } from "@/lib/admin-data/validation";

const headers = { "Cache-Control": "private, no-store" };
export async function GET(request: Request) {
  const session = await requireAdminDataSession();
  if (!session.ok) return Response.json({ error: "Unauthorized" }, { status: session.status, headers });
  let options;
  try { options = dashboardParameters(new URL(request.url).searchParams); }
  catch { return Response.json({ error: "Invalid request" }, { status: 400, headers }); }
  try { return Response.json(await getAdminDataByTab(options), { headers }); }
  catch { return Response.json({ error: "Dashboard unavailable" }, { status: 500, headers }); }
}
