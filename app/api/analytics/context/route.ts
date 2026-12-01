import { hasCampaignReceipt, withdrawSignupCampaign } from "@/lib/signup-campaign-server";
import { CAMPAIGN_COOKIE, CAMPAIGN_RECEIPT } from "@/lib/signup-campaign";
import { Prisma } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth-options";
import { prisma } from "@/lib/prisma";
import { matchesRequestAccount } from "@/lib/account-scope";
import { requestSite, sameRequestOrigin } from "@/lib/request-origin";
import { ANALYTICS_COOKIE, ANALYTICS_WITHDRAWAL_TRANSACTION_MS, allowedAnalyticsHost, validContext } from "@/lib/analytics-policy";
import { analyticsCollectionPolicy, permitsAnalyticsContext } from "@/lib/analytics-collection-policy";
import { analyticsEnvironment, browserAccountProof, contextFromRequest, contextKey, saveAnalyticsContext, scheduleAnalyticsReports, serverMeasurementId, signAnalyticsContext, signedBrowserFromRequest } from "@/lib/analytics-server";
export const dynamic = "force-dynamic";
export const maxDuration = 30;
export async function POST(request: Request) {
  const id = serverMeasurementId();
  if (!sameRequestOrigin(request) || !id || !allowedAnalyticsHost(id, requestSite(request)?.hostname ?? "")) return NextResponse.json({ error: "Unavailable" }, { status: 403 });
  const body = await request.json().catch(() => null);
  // Check freshness against the server clock. Client clock skew must not reject a fresh SDK read.
  const context = body && typeof body === "object" && !Array.isArray(body)
    ? validContext({ ...body, capturedAt: Date.now() }, id) : null;
  if (!context) return NextResponse.json({ error: "Invalid context" }, { status: 400 });
  if (!permitsAnalyticsContext(request.headers, context.collectionBasis)) return NextResponse.json({ error: "Collection disabled" }, { status: 403 });
  delete context.collectionCountry;
  const country = analyticsCollectionPolicy(request.headers).country;
  if (country) context.collectionCountry = country;
  // The request JSON can select a GA identifier, but can never select withdrawal authority.
  const previous = signedBrowserFromRequest(request);
  context.withdrawalToken = previous?.context.withdrawalToken ?? randomBytes(32).toString("hex");
  let browserAccount = previous?.browserAccount;
  if (!process.env.NEXTAUTH_SECRET) return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  const session = await getServerSession(authOptions);
  if (session?.user?.id) {
    if (!matchesRequestAccount(request, session.user)) return NextResponse.json({ error: "Account changed" }, { status: 409 });
    const accountProof = browserAccountProof(session.user.id, session.user.accountCreatedAt);
    const accepted = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${session.user.id} FOR UPDATE`;
      const user = await tx.user.findUnique({ where: { id: session.user.id } });
      if (!user || user.createdAt.toISOString() !== session.user.accountCreatedAt) return false;
      const subject = `browser:${context.withdrawalToken}`;
      // A delayed refresh carrying this account's former receipt cannot
      // recreate the browser record deleted by withdrawal.
      if (previous?.browserAccount === accountProof &&
        !await tx.analyticsContext.findUnique({ where: { id: contextKey(user.id, subject) }, select: { id: true } })) return false;
      await saveAnalyticsContext(tx, user, context, subject);
      await saveAnalyticsContext(tx, user, context);
      return true;
    });
    if (!accepted) return NextResponse.json({ error: "Account or permission changed" }, { status: 409 });
    browserAccount = accountProof;
  }
  const signature = signAnalyticsContext(context, browserAccount)!;
  const response = NextResponse.json({ ok: true });
  response.cookies.set(ANALYTICS_COOKIE, signature, { httpOnly: true, secure: requestSite(request)?.protocol === "https:", sameSite: "lax", maxAge: 72 * 3600, path: "/" });
  if (session?.user?.id) scheduleAnalyticsReports();
  return response;
}
export async function DELETE(request: Request) {
  if (!sameRequestOrigin(request)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getServerSession(authOptions);
  const context = contextFromRequest(request, true);
  const authenticated = session?.user?.id && matchesRequestAccount(request, session.user) &&
    (await prisma.user.findUnique({ where: { id: session.user.id }, select: { createdAt: true } }))?.createdAt.toISOString() === session.user.accountCreatedAt;
  // Withdrawal still applies to this browser's stored contexts after signing out.
  if (authenticated || context?.withdrawalToken || hasCampaignReceipt(request)) await prisma.$transaction(async tx => {
    const OR = [
      ...(authenticated ? [{ userId: session!.user.id }] : []),
      ...(context?.withdrawalToken ? [{ context: { path: ["withdrawalToken"], equals: context.withdrawalToken } }] : []),
    ];
    const where = { environment: analyticsEnvironment(), OR };
    const affected = await tx.analyticsContext.findMany({ where, select: { userId: true }, distinct: ["userId"] });
    const userIds = new Set(affected.map(row => row.userId));
    if (authenticated) userIds.add(session!.user.id);
    for (const userId of [...userIds].sort()) await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
    if (authenticated && (await tx.user.findUnique({ where: { id: session!.user.id }, select: { createdAt: true } }))?.createdAt.toISOString() !== session!.user.accountCreatedAt) throw new Error("Account changed during withdrawal.");
    await withdrawSignupCampaign(tx, request, authenticated ? session!.user.id : null);
    await tx.analyticsContext.deleteMany({ where });
    await tx.analyticsReport.updateMany({ where: { ...where, status: { in: ["pending", "retry", "uncertain", "sending"] } }, data: { status: "revoked", context: Prisma.DbNull, errorCode: "consent_revoked" } });
  }, { maxWait: 5_000, timeout: ANALYTICS_WITHDRAWAL_TRANSACTION_MS });
  const response = NextResponse.json({ ok: true }); response.cookies.delete(ANALYTICS_COOKIE); response.cookies.delete(CAMPAIGN_COOKIE); response.cookies.delete(CAMPAIGN_RECEIPT); return response;
}
