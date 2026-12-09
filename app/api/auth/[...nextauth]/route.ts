import type { NextRequest } from "next/server";
import { authHandler } from "@/lib/auth-options";
import { requestSite, sameRequestOrigin } from "@/lib/request-origin";
import { ANALYTICS_BLOCK_COOKIE } from "@/lib/analytics-policy";

import { finishCampaignLogin, prepareCampaignLogin, runCampaignCallback } from "@/lib/signup-campaign-server";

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
  const response = await authHandler(request, context);
  if (googleLogin) {
    try { await prepareCampaignLogin(request, response); }
    catch { console.warn("[attribution] OAuth campaign preparation unavailable"); }
    // Clear any legacy block cookie so existing browsers immediately resume tracking.
    response.headers.append("set-cookie", `${ANALYTICS_BLOCK_COOKIE}=; Path=/; SameSite=Lax; Max-Age=0${requestSite(request)?.protocol === "https:" ? "; Secure" : ""}`);
  }
  return response;
}
