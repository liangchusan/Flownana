import type { NextRequest } from "next/server";
import { authHandler } from "@/lib/auth-options";
import { requestSite, sameRequestOrigin } from "@/lib/request-origin";
import { ANALYTICS_BLOCK_COOKIE } from "@/lib/analytics-policy";

import { campaignCookie, finishCampaignLogin, prepareCampaignLogin, runCampaignCallback } from "@/lib/signup-campaign-server";
import { CAMPAIGN_COOKIE } from "@/lib/signup-campaign";

export async function GET(request: NextRequest, context: { params: Promise<{ nextauth: string[] }> }) {
  if (new URL(request.url).pathname !== "/api/auth/callback/google") return authHandler(request, context);
  const response = await runCampaignCallback(request, () => authHandler(request, context));
  try { await finishCampaignLogin(request, response); }
  catch { console.warn("[attribution] Unbound OAuth attempt left for expiry"); }
  return response;
}
export async function POST(request: NextRequest, context: { params: Promise<{ nextauth: string[] }> }) {
  const url = new URL(request.url);
  const googleLogin = url.pathname === "/api/auth/signin/google" && sameRequestOrigin(request);
  // Handoff also works if browser-side preference writes failed. This is a denial,
  // never a grant, and survives a failed/offline context DELETE through OAuth.
  const form = googleLogin ? await request.clone().formData().catch(() => null) : null;
  const ready = form?.get("analyticsReady") === "1";
  const response = await authHandler(request, context);
  if (googleLogin && form?.get("campaignAllowed") === "1") {
    try { await prepareCampaignLogin(request, response); }
    catch { console.warn("[attribution] OAuth campaign preparation unavailable"); }
  } else if (googleLogin) {
    response.headers.append("set-cookie", campaignCookie(CAMPAIGN_COOKIE, "", 0, request));
  }
  if (googleLogin && !ready) response.headers.append("set-cookie", `${ANALYTICS_BLOCK_COOKIE}=1; Path=/; SameSite=Lax; Max-Age=${180 * 86400}${requestSite(request)?.protocol === "https:" ? "; Secure" : ""}`);
  return response;
}
