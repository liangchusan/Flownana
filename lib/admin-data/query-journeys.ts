import { prisma } from "@/lib/prisma";
import { getExcludedAccountFilter } from "./auth.ts";
import { resolveCampaign } from "./campaigns.ts";
import { losAngelesDayRangeToUtc } from "./dates.ts";
import { sanitizeMediaUrl } from "./validation.ts";
import type { QueryOptions } from "./query-types.ts";

export type JourneySegment = "all" | "zero_submit" | "failed_churn" | "credits_exhausted" | "checkout_abandoned" | "paid";
type JourneyOptions = QueryOptions & { segment: JourneySegment; limit: number };
function tagsFor(user: any) {
  const tags: JourneySegment[] = [];
  if (!user.generations.length) tags.push("zero_submit");
  if (user.generations.some((g: any) => g.status === "failed") && !user.generations.some((g: any) => g.status === "success")) tags.push("failed_churn");
  if (user.creditBatches.length && user.creditBatches.every((b: any) => b.remaining === 0)) tags.push("credits_exhausted");
  if (user.checkoutReservations.some((c: any) => c.status === "expired" || c.status === "abandoned" || c.closedAt)) tags.push("checkout_abandoned");
  if (user.subscriptions.some((s: any) => s.status === "active" || s.status === "trialing")) tags.push("paid");
  return tags;
}
export async function getJourneyList(options: JourneyOptions) {
  const bounds = losAngelesDayRangeToUtc(options.startDate, options.endDate), excluded = options.excludeTestAccounts ? await getExcludedAccountFilter() : [], names = await import("./query-shared.ts").then(m => m.loadSyncedCampaignNameMap());
  const users = await prisma.user.findMany({ where: { createdAt: { gte: bounds.startUtc, lt: bounds.endUtc }, id: { notIn: excluded }, ...(options.campaignId ? { signupCampaign: { campaignId: options.campaignId } } : {}) }, orderBy: { createdAt: "desc" }, include: { signupCampaign: true, signupBonusDecision: true, creditBatches: true, generations: true, checkoutReservations: true, subscriptions: true, agentConversations: { include: { turns: true } } } });
  const filtered = users.filter(user => { const market = resolveCampaign(user.signupCampaign?.campaignId ?? "__unattributed__", names).market; return !options.market || market === options.market; }).map(user => ({ user, tags: tagsFor(user) }));
  const segments: JourneySegment[] = ["all", "zero_submit", "failed_churn", "credits_exhausted", "checkout_abandoned", "paid"];
  const segmentCounts = Object.fromEntries(segments.map(segment => [segment, segment === "all" ? filtered.length : filtered.filter(item => item.tags.includes(segment)).length])) as Record<JourneySegment, number>;
  const items = filtered.filter(item => options.segment === "all" || item.tags.includes(options.segment)).slice(0, options.limit).map(({ user, tags }) => { const campaignId = user.signupCampaign?.campaignId ?? null, meta = resolveCampaign(campaignId ?? "__unattributed__", names); return { userId: user.id, email: user.email, createdAt: user.createdAt, campaignId, campaignName: meta.name, market: meta.market, theme: meta.theme, bonusReason: user.signupBonusDecision?.reason ?? null, creditsGranted: user.creditBatches.reduce((sum, row) => sum + row.amount, 0), creditsRemaining: user.creditBatches.reduce((sum, row) => sum + row.remaining, 0), submittedCount: user.generations.filter(g => g.type === "image" || g.type === "video").length, succeededCount: user.generations.filter(g => g.status === "success").length, failedCount: user.generations.filter(g => g.status === "failed").length, agentTurnCount: user.agentConversations.reduce((sum, conversation) => sum + conversation.turns.length, 0), checkoutCount: user.checkoutReservations.length, isPaid: tags.includes("paid"), segmentTags: tags }; });
  return { segmentCounts, items };
}
export async function getUserJourneyDetail(userId: string) {
  const excluded = await getExcludedAccountFilter(); if (excluded.includes(userId)) return null;
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { signupCampaign: true, signupBonusDecision: true, creditBatches: true, subscriptions: true, generations: true, checkoutReservations: true, agentConversations: { include: { turns: true } } } });
  if (!user) return null;
  const names = await import("./query-shared.ts").then(m => m.loadSyncedCampaignNameMap()), campaignId = user.signupCampaign?.campaignId ?? null, meta = resolveCampaign(campaignId ?? "__unattributed__", names);
  const timeline: Array<{ kind: string; createdAt: Date; [key: string]: unknown }> = [{ kind: "signup", createdAt: user.createdAt, userId: user.id }];
  for (const row of user.generations) timeline.push({ kind: "generation", id: row.id, createdAt: row.createdAt, prompt: row.prompt, inputUrls: row.inputUrls.map(sanitizeMediaUrl).filter((url): url is string => !!url), urls: row.urls.map(sanitizeMediaUrl).filter((url): url is string => !!url), parameters: row.parameters, creditsCost: row.creditsCost, durationSec: (row.updatedAt.getTime() - row.createdAt.getTime()) / 1000, status: row.status, type: row.type, modelOptionId: row.modelOptionId, error: row.error, errorCode: row.errorCode, providerErrorCode: row.providerErrorCode, providerHttpStatus: row.providerHttpStatus, rawError: row.rawError });
  for (const conversation of user.agentConversations) for (const turn of conversation.turns) timeline.push({ kind: "agent_turn", id: turn.id, conversationId: conversation.id, prompt: turn.prompt, response: turn.response, status: turn.status, error: turn.error, createdAt: turn.createdAt });
  for (const row of user.checkoutReservations) timeline.push({ kind: "checkout", id: row.id, priceKey: row.priceKey, status: row.status, createdAt: row.createdAt, closedAt: row.closedAt, stripeSessionId: row.stripeSessionId });
  for (const row of user.subscriptions) timeline.push({ kind: "subscription", id: row.id, planType: row.planType, billingCycle: row.billingCycle, status: row.status, cancelAtPeriodEnd: row.cancelAtPeriodEnd, createdAt: row.createdAt, currentPeriodStart: row.currentPeriodStart, currentPeriodEnd: row.currentPeriodEnd });
  timeline.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  return { profile: { userId: user.id, email: user.email, name: user.name, createdAt: user.createdAt, campaignId, campaignName: meta.name, market: meta.market, theme: meta.theme, bonusReason: user.signupBonusDecision?.reason ?? null, creditBatches: user.creditBatches, subscriptions: user.subscriptions }, timeline };
}
