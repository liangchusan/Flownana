import { NextResponse } from "next/server";
import { authorizedAnalyticsOperator } from "@/lib/analytics-recovery-policy";
import { recoverAllStaleGenerations } from "@/lib/generation-recovery";
import { checkKieBalanceAndAlert } from "@/lib/kie-alerts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!authorizedAnalyticsOperator(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const [generations, kieBalance] = await Promise.all([
    recoverAllStaleGenerations(),
    checkKieBalanceAndAlert(),
  ]);
  return NextResponse.json(
    { generations, kieBalance },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
