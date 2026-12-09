import { prisma } from "@/lib/prisma";
import { analyticsEnvironment, recoverAnalyticsReports } from "@/lib/analytics-server";
import { NextResponse } from "next/server";
import { CONTEXT_MAX_AGE_MS } from "@/lib/analytics-policy";
import { authorizedAnalyticsOperator } from "@/lib/analytics-recovery-policy";
import { notifyAnalyticsHealth, readAnalyticsHealth, recordAnalyticsRecoveryRun, refreshAnalyticsPaymentAudit } from "@/lib/analytics-monitor";
import { recoverAllStaleGenerations } from "@/lib/generation-recovery";
import { checkKieBalanceAndAlert } from "@/lib/kie-alerts";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function GET(request: Request) {
  if (!authorizedAnalyticsOperator(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const result = await recoverAnalyticsReports(22_000);
  const environment = analyticsEnvironment();
  await prisma.signupCampaign.deleteMany({ where: { environment, userId: null, expiresAt: { lte: new Date() } } });
  await prisma.$executeRaw`DELETE FROM "AnalyticsContext" WHERE environment = ${environment}
    AND id ~ ':browser:[0-9a-f]{64}$' AND "updatedAt" < ${new Date(Date.now() - CONTEXT_MAX_AGE_MS)}`;
  if (!result.disabled) await recordAnalyticsRecoveryRun();
  await refreshAnalyticsPaymentAudit();
  const health = await readAnalyticsHealth();
  const notification = await notifyAnalyticsHealth(health);
  const [generations, kieBalance] = await Promise.all([
    recoverAllStaleGenerations({ limit: 20, budgetMs: 12_000 }),
    checkKieBalanceAndAlert(),
  ]);
  return NextResponse.json({ ...result, health, notification, generations, kieBalance }, { headers: { "Cache-Control": "private, no-store" } });
}
