import { prisma } from "@/lib/prisma";
import { PLAN_CATALOG, getPriceKeyFromStripePriceId } from "@/lib/plans";
import { parseCampaignMeta, resolveCampaign } from "./campaigns.ts";
import { enumerateDays } from "./dates.ts";

export const SUCCESS_GENERATION_STATUS = "success";
export const FAILED_GENERATION_STATUS = "failed";
export const monthlyPrice = (planType: string, billingCycle: string) => {
  const plan = PLAN_CATALOG[planType as keyof typeof PLAN_CATALOG];
  return plan ? (billingCycle === "yearly" ? plan.yearlyPrice / 12 : plan.monthlyPrice) : 0;
};
export { getPriceKeyFromStripePriceId, parseCampaignMeta, resolveCampaign };
export function dedupeUsers(...groups: Array<Array<{ userId: string }>>) { return [...new Set(groups.flat().map(row => row.userId))]; }
export function excludeUsers<T extends { userId: string }>(rows: T[], excluded: readonly string[]) { const ids = new Set(excluded); return rows.filter(row => !ids.has(row.userId)); }
export function previousPeriodDelta(value: number | null, previousValue: number | null) { return value === null || previousValue === null || previousValue === 0 ? null : (value - previousValue) / previousValue; }
export function mergeCounts(...maps: Array<Record<string, number>>) { const result: Record<string, number> = {}; for (const map of maps) for (const [key, value] of Object.entries(map)) result[key] = (result[key] ?? 0) + value; return result; }
export function safeRate(numerator: number, denominator: number) { return denominator > 0 ? numerator / denominator : null; }
export function percentile(values: number[], p: number) { if (!values.length) return null; const sorted = [...values].sort((a, b) => a - b); return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)]; }
export function moneyFromMinor(amount: bigint | number, currency = "USD") { return Number(amount) / (currency.toUpperCase() === "JPY" ? 1 : 100); }
export async function loadSyncStatus(startDate?: string, endDate?: string) {
  const sources = ["google_ads", "ga4", "stripe"] as const;
  const [runs, successfulRuns] = await Promise.all([Promise.all(sources.map(source => prisma.marketingSyncRun.findFirst({ where: { source }, orderBy: { startedAt: "desc" } }))), Promise.all(sources.map(source => prisma.marketingSyncRun.findFirst({ where: { source, status: "success" }, orderBy: { finishedAt: "desc" }, select: { finishedAt: true } })))]);
  const coverage = startDate && endDate ? await prisma.marketingSyncRun.findMany({ where: { source: { in: [...sources] }, status: "success", windowStart: { lte: endDate }, windowEnd: { gte: startDate } }, select: { source: true, coveredDates: true } }) : [];
  const coveredDates = (source: string) => [...new Set(coverage.filter(run => run.source === source).flatMap(run => run.coveredDates))].sort();
  const entries = Object.fromEntries(sources.map((source, index) => { const run = runs[index], dates = coveredDates(source), currentRangeCovered = !!(startDate && endDate && enumerateDays(startDate, endDate).every(day => dates.includes(day))); return [source, { source, status: run?.status ?? "missing", lastSuccessAt: successfulRuns[index]?.finishedAt ?? null, lastRunAt: run?.startedAt ?? null, coveredDates: dates, errorSummary: run?.errorSummary ?? null, currentRangeCovered }]; }));
  return { ...entries, allHealthy: runs.every(run => run?.status === "success"), latestCoveredDate: Object.values(entries).flatMap(row => row.coveredDates).sort().at(-1) ?? null };
}
export async function loadSyncedCampaignNameMap() { const rows = await prisma.marketingGoogleAdsDaily.findMany({ distinct: ["campaignId"], select: { campaignId: true, campaignName: true } }); return Object.fromEntries(rows.map(row => [row.campaignId, row.campaignName])); }
export function campaignMatchesMarket(campaignId: string, market?: string, names: Readonly<Record<string, string>> = {}) { return !market || resolveCampaign(campaignId, names).market === market; }
