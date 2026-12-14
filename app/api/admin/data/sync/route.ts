import { authorizedAdminDataSync, requireAdminDataSession } from "@/lib/admin-data/auth";
import { syncMarketingData } from "@/lib/admin-data/sync";
import { syncParameters } from "@/lib/admin-data/validation";

export const maxDuration = 60;
const headers = { "Cache-Control": "private, no-store" };
export async function POST(request: Request) {
  if (!(await authorizedAdminDataSync(request))) {
    const session = await requireAdminDataSession();
    return Response.json({ error: "Unauthorized" }, { status: session.ok ? 403 : session.status, headers });
  }
  let options;
  try {
    const body = await request.text();
    options = syncParameters(body.trim() ? JSON.parse(body) : {});
  } catch {
    return Response.json({ error: "Invalid request" }, { status: 400, headers });
  }
  try {
    const results = await syncMarketingData(options);
    return Response.json({ results }, { status: results.some(result => result.status === "failed") ? 502 : 200, headers });
  } catch {
    return Response.json({ error: "Sync unavailable" }, { status: 500, headers });
  }
}
