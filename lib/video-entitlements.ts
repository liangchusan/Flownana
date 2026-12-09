import type { Prisma } from "@prisma/client";
import { isPlanKey, PLAN_RESOLUTION } from "./plans.ts";

const RESOLUTION_RANK: Readonly<Record<string, number>> = { "480P": 0, "720P": 1, "1080P": 2, "2K": 3, "4K": 4 };

export function isVideoResolutionAllowed(resolution: string, maximum: string) {
  const requestedKey = resolution.toUpperCase(), allowedKey = maximum.toUpperCase();
  if (!Object.hasOwn(RESOLUTION_RANK, requestedKey) || !Object.hasOwn(RESOLUTION_RANK, allowedKey)) return false;
  const requested = RESOLUTION_RANK[requestedKey];
  const allowed = RESOLUTION_RANK[allowedKey];
  return requested !== undefined && allowed !== undefined && requested <= allowed;
}

export function maxVideoResolutionForSubscription(subscription?: {
  planType?: string; status?: string; currentPeriodEnd?: Date | string;
} | null, now = Date.now()): string {
  if (subscription?.status !== "active" || !subscription.currentPeriodEnd ||
      new Date(subscription.currentPeriodEnd).getTime() <= now ||
      !Number.isFinite(new Date(subscription.currentPeriodEnd).getTime())) return "720P";
  return subscription.planType && isPlanKey(subscription.planType) ? PLAN_RESOLUTION[subscription.planType] : "720P";
}

/** Call under the same User lock as admission, before debit. Never recheck accepted tasks. */
export async function readVideoEntitlement(tx: Prisma.TransactionClient, userId: string) {
  const subscription = await tx.subscription.findFirst({
    where: { userId, status: "active", currentPeriodEnd: { gt: new Date() } }, orderBy: { currentPeriodEnd: "desc" },
  });
  return { paid: !!subscription, maxVideoResolution: maxVideoResolutionForSubscription(subscription) };
}
