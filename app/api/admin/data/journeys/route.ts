import { requireAdminDataSession } from "@/lib/admin-data/auth";
import { getJourneyList } from "@/lib/admin-data/query-journeys";
import { journeyListParameters } from "@/lib/admin-data/validation";
const headers = { "Cache-Control": "private, no-store" };
export async function GET(request: Request) {
  const auth = await requireAdminDataSession();
  if (!auth.ok) return Response.json({ error: "Unauthorized" }, { status: auth.status, headers });
  let options; try { options = journeyListParameters(new URL(request.url).searchParams); } catch { return Response.json({ error: "Invalid request" }, { status: 400, headers }); }
  try { return Response.json(await getJourneyList(options), { headers }); } catch { return Response.json({ error: "Journey unavailable" }, { status: 500, headers }); }
}
