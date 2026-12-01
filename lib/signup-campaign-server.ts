import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { analyticsCollectionPolicy } from "./analytics-collection-policy";
import { allowedAnalyticsHost } from "./analytics-policy";
import { analyticsEnvironment, serverMeasurementId } from "./analytics-server";
import { enhancedConversionsEnabled } from "./enhanced-conversions";
import { requestSite } from "./request-origin";
import { CAMPAIGN_COOKIE, CAMPAIGN_RECEIPT, CAMPAIGN_TTL, readCampaignTouch } from "./signup-campaign";

const digest = (value: string) => createHash("sha256").update(value).digest("hex");
function cookie(request: Request, name: string) {
  return request.headers.get("cookie")?.split(";").map(c => c.trim()).find(c => c.startsWith(name + "="))?.slice(name.length + 1);
}
function receipt(request: Request) {
  const value = cookie(request, CAMPAIGN_RECEIPT);
  return value && /^[0-9a-f]{64}$/.test(value) ? value : null;
}
function permittedTouch(request: Request) {
  const measurement = serverMeasurementId();
  if (!enhancedConversionsEnabled() || !measurement || !allowedAnalyticsHost(measurement, requestSite(request)?.hostname ?? "")) return null;
  const touch = readCampaignTouch(cookie(request, CAMPAIGN_COOKIE));
  const policy = analyticsCollectionPolicy(request.headers);
  if (!touch || policy.gpc || (touch.basis === "regional_default" && !(policy.defaultAdvertising && policy.country === touch.country))) return null;
  return touch;
}
function proofs(touch: NonNullable<ReturnType<typeof permittedTouch>>, state: string, browser: string) {
  return { touchHash: digest(JSON.stringify(touch)), flowHash: digest(state), browserHash: digest(browser), environment: analyticsEnvironment() };
}
export function campaignCookie(name: string, value: string, seconds: number, request: Request) {
  return `${name}=${value}; Path=/; Max-Age=${seconds}; SameSite=Lax${name === CAMPAIGN_RECEIPT ? "; HttpOnly" : ""}${requestSite(request)?.protocol === "https:" ? "; Secure" : ""}`;
}
export async function prepareCampaignLogin(request: Request, response: Response) {
  const touch = permittedTouch(request);
  if (!touch) return;
  const location = response.headers.get("location") || (await response.clone().json().catch(() => null))?.url;
  if (typeof location !== "string") return;
  const redirect = new URL(location, request.url);
  const state = redirect.searchParams.get("state");
  if (redirect.origin !== "https://accounts.google.com" || !state) return;
  const browser = receipt(request) || randomBytes(32).toString("hex");
  const proof = proofs(touch, state, browser);
  const expiresAt = new Date(Math.min(touch.at + CAMPAIGN_TTL * 1000, Date.now() + 15 * 60_000));
  // A cancelled redirect can be retried. Only its latest OAuth state may claim an unbound touch.
  const armed = await prisma.$transaction(async tx => {
    await tx.signupCampaign.createMany({ data: { ...proof, expiresAt }, skipDuplicates: true });
    return tx.signupCampaign.updateMany({ where: { touchHash: proof.touchHash, userId: null, browserHash: proof.browserHash },
      data: { flowHash: proof.flowHash, expiresAt } });
  });
  if (!armed.count) return;
  response.headers.append("set-cookie", campaignCookie(CAMPAIGN_RECEIPT, browser, 180 * 86400, request));
}
const callbacks = new AsyncLocalStorage<Request>();
export function runCampaignCallback<T>(request: Request, action: () => T): T { return callbacks.run(request, action); }
export function signupCampaignClaim() {
  const request = callbacks.getStore();
  if (!request) return null;
  const touch = permittedTouch(request), browser = receipt(request), state = new URL(request.url).searchParams.get("state");
  if (!touch || !browser || !state) return null;
  return { proof: proofs(touch, state, browser), campaignId: touch.campaignId, basis: touch.basis, capturedAt: new Date(touch.at) };
}
export async function finishCampaignLogin(request: Request, response: Response) {
  const browser = receipt(request), state = new URL(request.url).searchParams.get("state");
  if (!browser || !state) return;
  const touch = permittedTouch(request);
  const attempt = await prisma.signupCampaign.findUnique({ where: { flowHash: digest(state) } });
  if (!attempt || attempt.browserHash !== digest(browser) || attempt.environment !== analyticsEnvironment()) return;
  await prisma.signupCampaign.deleteMany({ where: { flowHash: attempt.flowHash, browserHash: attempt.browserHash, userId: null } });
  if (!touch || digest(JSON.stringify(touch)) !== attempt.touchHash) return;
  const signedIn = response.headers.getSetCookie().some(value => /^(?:__Secure-)?next-auth\.session-token(?:\.\d+)?=[^;]/.test(value));
  if (signedIn) {
    // Returning to a still-tagged page after signing out is the same visit.
    // Keep only its series marker until the original first-touch deadline.
    const remaining = Math.max(0, Math.floor((touch.at + CAMPAIGN_TTL * 1000 - Date.now()) / 1000));
    response.headers.append("set-cookie", campaignCookie(CAMPAIGN_COOKIE, `used.${touch.campaignId}`, remaining, request));
  }
}
export async function bindSignupCampaign(tx: Prisma.TransactionClient, userId: string, claim: NonNullable<ReturnType<typeof signupCampaignClaim>>) {
  // Optional attribution must not roll back a new account or its signup bonus.
  await tx.$executeRaw`SAVEPOINT signup_campaign_binding`;
  try {
    await tx.signupCampaign.updateMany({ where: { ...claim.proof, userId: null, expiresAt: { gt: new Date() } },
      data: { userId, campaignId: claim.campaignId, basis: claim.basis, capturedAt: claim.capturedAt, boundAt: new Date() } });
  } catch {
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT signup_campaign_binding`;
    console.warn("[attribution] Signup completed without campaign binding");
  }
  await tx.$executeRaw`RELEASE SAVEPOINT signup_campaign_binding`;
}
export async function withdrawSignupCampaign(tx: Prisma.TransactionClient, request: Request, userId?: string | null) {
  const browser = receipt(request);
  if (!browser && !userId) return;
  await tx.signupCampaign.deleteMany({ where: { environment: analyticsEnvironment(), OR: [
    ...(browser ? [{ browserHash: digest(browser), ...(userId ? { userId: null } : {}) }] : []),
    ...(userId ? [{ userId }] : []),
  ] } });
}
export function hasCampaignReceipt(request: Request) { return !!receipt(request); }
