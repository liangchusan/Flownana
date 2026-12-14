import { prisma } from "@/lib/prisma";
import { getDashboardData } from "./query.ts";
import { evaluateDashboardAlerts } from "./alerts.ts";
import { resolveCampaign } from "./campaigns.ts";
import { enumerateDays } from "./dates.ts";
import { losAngelesDayRangeToUtc } from "./dates.ts";
import { getExcludedAccountFilter } from "./auth.ts";
import { previousPeriodDelta, safeRate, SUCCESS_GENERATION_STATUS, FAILED_GENERATION_STATUS } from "./query-shared.ts";
import type { DashboardOptions } from "./query.ts";

export async function getOverviewData(options: DashboardOptions) {
  const legacy = await getDashboardData(options);
  const names = await import("./query-shared.ts").then(m => m.loadSyncedCampaignNameMap());
  const excluded = options.excludeTestAccounts ? await getExcludedAccountFilter() : [];
  const bounds = losAngelesDayRangeToUtc(options.startDate, options.endDate);
  const activity = await prisma.generation.findMany({ where: { createdAt: { gte: bounds.startUtc, lt: bounds.endUtc }, userId: { notIn: excluded }, type: { in: ["image", "video"] }, ...(options.campaignId ? { user: { signupCampaign: { campaignId: options.campaignId } } } : {}) }, select: { userId: true, type: true, status: true, createdAt: true, user: { select: { signupCampaign: true } } } });
  const stripeDays = await prisma.marketingStripePaymentDaily.findMany({ where: { reportDate: { gte: options.startDate, lte: options.endDate }, ...(options.campaignId ? { campaignKey: options.campaignId } : {}), ...(options.excludeTestAccounts ? { excludedAccount: false } : {}) } });
  const ids = new Set<string>(legacy.campaigns.map(row => row.id));
  const filters = { campaigns: [...ids].map(id => { const meta = resolveCampaign(id, names); return { id, name: meta.name, market: meta.market, theme: meta.theme }; }), excludedCount: options.excludeTestAccounts ? (await import("./auth.ts").then(m => m.getExcludedAccountFilter())).length : 0 };
  const previousRange = legacy.previousRange;
  const syncStatus = Object.fromEntries(Object.entries(legacy.sources).map(([source, value]) => { const run = value.latestRun; return [source, { source, status: run?.status ?? "missing", lastSuccessAt: value.lastSuccessAt, lastRunAt: run?.startedAt ?? null, coveredDates: run?.coveredDates ?? [], errorSummary: run?.errorSummary ?? null, currentRangeCovered: value.coverage.current }]; }));
  const values = Object.fromEntries(legacy.funnel.map(step => [step.key, step.value])) as Record<string, number | null>;
  const prior = Object.fromEntries(legacy.funnel.map(step => [step.key, step.previousValue])) as Record<string, number | null>;
  const kpi = (value: number | null, previous: number | null) => ({ value, previous, delta: previousPeriodDelta(value, previous) });
  const adsRows = legacy.daily;
  const spend = adsRows.reduce((sum, row) => sum + (row.cost ?? 0), 0);
  const grossUsd = (legacy.reconciliation.revenue ?? []).filter(row => row.currency.toUpperCase() === "USD").reduce((sum, row) => sum + Number(row.amountMinor) / 100, 0);
  const refundsUsd = (legacy.reconciliation.refunds ?? []).filter(row => row.currency.toUpperCase() === "USD").reduce((sum, row) => sum + Number(row.amountMinor) / 100, 0);
  const netUsd = grossUsd - refundsUsd, succeededTasks = legacy.business.imageGenerations + legacy.business.videoGenerations;
  const [bonusGrantedCount] = await Promise.all([
    prisma.signupBonusDecision.count({ where: { createdAt: { gte: bounds.startUtc, lt: bounds.endUtc }, reason: "granted", ...(options.campaignId ? { user: { signupCampaign: { campaignId: options.campaignId } } } : {}) } }),
  ]);
  const failedRows = activity.filter(row => row.status === FAILED_GENERATION_STATUS).length, succeededRows = activity.filter(row => row.status === SUCCESS_GENERATION_STATUS), succeededTasksRange = succeededRows.length;
  const totalTasks = succeededTasksRange + failedRows, rate = safeRate(succeededTasksRange, totalTasks);
  const trends = enumerateDays(options.startDate, options.endDate).map(date => { const row = legacy.daily.find(item => item.date === date), day = losAngelesDayRangeToUtc(date, date), tasks = activity.filter(item => item.createdAt >= day.startUtc && item.createdAt < day.endUtc && (!options.market || resolveCampaign(item.user.signupCampaign?.campaignId ?? "__unattributed__", names).market === options.market)), successes = tasks.filter(item => item.status === SUCCESS_GENERATION_STATUS), failures = tasks.filter(item => item.status === FAILED_GENERATION_STATUS), paid = stripeDays.filter(item => item.reportDate === date), net = paid.reduce((sum, item) => sum + Number(item.succeededAmountMinor - item.refundAmountMinor) / (item.currency.toUpperCase() === "JPY" ? 1 : 100), 0); return { date, spendUsd: row?.cost ?? null, clicks: row?.clicks ?? null, sessions: row?.sessions ?? null, signups: row?.signups ?? 0, signupCpa: row?.signups ? (row.cost ?? 0) / row.signups : null, submittedTasks: tasks.length, succeededTasks: successes.length, failedTasks: failures.length, successRate: safeRate(successes.length, tasks.length), activeCreators: new Set(successes.map(item => item.userId)).size, netRevenueUsd: net }; });
  const alerts = evaluateDashboardAlerts({ modelFailureRate: rate === null ? undefined : 1 - rate, modelSubmissions: totalTasks, campaigns: legacy.campaigns.map(row => ({ campaignId: row.id, campaignName: row.name ?? undefined, spendUsd: row.cost ?? 0, signups: row.signups, signupCpa: row.signups ? (row.cost ?? 0) / row.signups : undefined, successCreators: row.imageCreators + row.videoCreators })), overallMeanCpa: values.signups ? spend / values.signups : 0, adsConversions: legacy.campaigns.reduce((sum, row) => sum + (row.ga4SignUps ?? 0), 0), dbSignups: values.signups ?? 0, clicks: values.clicks ?? 0, sessions: values.siteUsers ?? 0 });
  const steps = Object.fromEntries(legacy.funnel.map(step => [step.key, step])) as Record<string, (typeof legacy.funnel)[number]>;
  const submitted = legacy.business.submittedUsers, succeeded = legacy.business.imageGenerations + legacy.business.videoGenerations;
  const funnel = [
    steps.impressions,
    { ...steps.clicks, costUsd: spend, ctr: safeRate(values.clicks ?? 0, values.impressions ?? 0), cpc: safeRate(spend, values.clicks ?? 0) },
    { ...steps.siteUsers, status: steps.siteUsers.status === "ok" ? "ok" : steps.siteUsers.status === "unconfigured" ? "unconfigured" : "degraded", sessions: legacy.reconciliation.sessions, engagementRate: null, clickToSessionRate: safeRate(legacy.reconciliation.sessions ?? 0, values.clicks ?? 0) },
    { ...steps.signups, ga4SignUps: legacy.ga4RangeUsers.status === "ok" ? legacy.ga4RangeUsers.signUpUsers ?? null : null, bonusGrantedCount, visitToSignupRate: safeRate(values.signups ?? 0, values.siteUsers ?? 0), signupCpa: values.signups ? spend / values.signups : null },
    { key: "submittedCreators", label: "Submitted creators", value: submitted, unit: "users", source: "business", status: "ok", imageSubmitters: null, videoSubmitters: null, agentUsers: 0, signupToSubmitRate: safeRate(submitted, values.signups ?? 0) },
    { ...steps.creators, key: "succeededCreators", label: "Succeeded creators", successTasks: succeeded, avgOutputsPerCreator: safeRate(succeeded, values.creators ?? 0), submitToSuccessRate: safeRate(values.creators ?? 0, submitted), costPerActivation: values.creators ? spend / values.creators : null },
    { ...steps.pricingViewUsers, creatorToPricingRate: safeRate(values.pricingViewUsers ?? 0, values.creators ?? 0) },
    { ...steps.checkoutUsers, ga4BeginCheckout: legacy.ga4RangeUsers.status === "ok" ? legacy.ga4RangeUsers.beginCheckoutUsers ?? null : null, pricingToCheckoutRate: safeRate(values.checkoutUsers ?? 0, values.pricingViewUsers ?? 0) },
    { ...steps.payers, netRevenueUsd: netUsd, netRevenueByCurrency: legacy.reconciliation.revenue, checkoutToPaidRate: safeRate(values.payers ?? 0, values.checkoutUsers ?? 0), cac: values.payers ? spend / values.payers : null },
  ];
  return { tab: "overview" as const, range: legacy.range, previousRange, market: options.market ?? null, campaignId: options.campaignId ?? null, excludeTestAccounts: options.excludeTestAccounts, filters, syncStatus: { ...syncStatus, allHealthy: Object.values(syncStatus).every((row: any) => row.status === "success"), latestCoveredDate: Object.values(syncStatus).flatMap((row: any) => row.coveredDates).sort().at(-1) ?? null }, alerts, kpis: { adSpendUsd: kpi(spend, null), netRevenueUsd: { ...kpi(netUsd, null), grossRevenueUsd: grossUsd, refundsUsd, roas: spend ? netUsd / spend : null }, newSignups: { ...kpi(values.signups ?? 0, prior.signups ?? 0), signupCpa: values.signups ? spend / values.signups : null, bonusGrantedRate: safeRate(bonusGrantedCount, values.signups ?? 0) }, activatedCreators: { ...kpi(values.creators ?? 0, prior.creators ?? 0), activationRate: safeRate(values.creators ?? 0, values.signups ?? 0), costPerActivation: values.creators ? spend / values.creators : null }, generationSuccessRate: { ...kpi(rate, null), successTasks: succeededTasksRange, failedTasks: failedRows }, payers: { ...kpi(values.payers ?? 0, prior.payers ?? 0), signupToPaidRate: safeRate(values.payers ?? 0, values.signups ?? 0), cac: values.payers ? spend / values.payers : null } }, funnel, trends };
}
