import { prisma } from "@/lib/prisma";
import { resolveCampaign } from "./campaigns.ts";
import { getExcludedAccountFilter } from "./auth.ts";
import { safeRate, moneyFromMinor } from "./query-shared.ts";
import { losAngelesDayRangeToUtc } from "./dates.ts";
import type { QueryOptions } from "./query-types.ts";

const sum = (rows: Array<{ [key: string]: any }>, key: string) => rows.reduce((n, row) => n + Number(row[key] ?? 0), 0);
export async function getAdsData(options: QueryOptions) {
  const date = { gte: options.startDate, lte: options.endDate };
  const bounds = losAngelesDayRangeToUtc(options.startDate, options.endDate);
  const excluded = options.excludeTestAccounts ? await getExcludedAccountFilter() : [];
  const [ads, terms, breakdowns, deviceAds, syncStatus, names, users, generations, checkouts, legacy, stripe, ineligibleCount] = await Promise.all([
    prisma.marketingGoogleAdsDaily.findMany({ where: { reportDate: date, ...(options.campaignId ? { campaignId: options.campaignId } : {}) } }),
    prisma.marketingGoogleAdsSearchTermDaily.findMany({ where: { reportDate: date, ...(options.campaignId ? { campaignId: options.campaignId } : {}) } }),
    prisma.marketingGa4BreakdownDaily.findMany({ where: { reportDate: date, ...(options.campaignId ? { campaignKey: options.campaignId } : {}) } }),
    prisma.marketingGoogleAdsDeviceDaily.findMany({ where: { reportDate: date, ...(options.campaignId ? { campaignId: options.campaignId } : {}) } }),
    import("./query-shared.ts").then(m => m.loadSyncStatus(options.startDate, options.endDate)),
    import("./query-shared.ts").then(m => m.loadSyncedCampaignNameMap()),
    prisma.user.findMany({ where: { createdAt: { gte: bounds.startUtc, lt: bounds.endUtc }, id: { notIn: excluded } }, select: { id: true, signupCampaign: true } }),
    prisma.generation.findMany({ where: { createdAt: { gte: bounds.startUtc, lt: bounds.endUtc }, userId: { notIn: excluded }, type: { in: ["image", "video"] } }, select: { userId: true, status: true, type: true, user: { select: { signupCampaign: true } } } }),
    prisma.checkoutReservation.findMany({ where: { createdAt: { gte: bounds.startUtc, lt: bounds.endUtc }, userId: { notIn: excluded }, stripeSessionId: { not: null } }, select: { userId: true, user: { select: { signupCampaign: true } } } }),
    prisma.legacyCheckout.findMany({ where: { createdAt: { gte: bounds.startUtc, lt: bounds.endUtc }, userId: { notIn: excluded } }, select: { userId: true } }),
    prisma.marketingStripePaymentDaily.findMany({ where: { reportDate: date, ...(options.campaignId ? { campaignKey: options.campaignId } : {}), ...(options.excludeTestAccounts ? { excludedAccount: false } : {}) } }),
    prisma.signupBonusDecision.count({ where: { createdAt: { gte: bounds.startUtc, lt: bounds.endUtc }, reason: "country_ineligible", user: { id: { notIn: excluded } } } }),
  ]);
  const belongs = (row: any) => {
    const campaign = row.user?.signupCampaign?.campaignId ?? users.find((user: any) => user.id === row.userId)?.signupCampaign?.campaignId;
    const market = resolveCampaign(campaign ?? "__unattributed__", names).market;
    return (!options.campaignId || campaign === options.campaignId) && (!options.market || market === options.market);
  };
  const campaignIds = new Set<string>([...ads.map((r: any) => r.campaignId), ...breakdowns.map((r: any) => r.campaignKey), ...stripe.map((r: any) => r.campaignKey), ...users.map((u: any) => u.signupCampaign?.campaignId).filter(Boolean)]);
  if (options.campaignId) { campaignIds.clear(); campaignIds.add(options.campaignId); }
  const campaigns = [...campaignIds].map(id => {
    const ar = ads.filter((r: any) => r.campaignId === id), ga = breakdowns.filter((r: any) => r.campaignKey === id);
    const meta = resolveCampaign(id, names), impressions = sum(ar, "impressions"), clicks = sum(ar, "clicks"), costUsd = sum(ar, "costMicros") / 1e6;
    const userRows = users.filter((u: any) => (u.signupCampaign?.campaignId ?? "__unattributed__") === id);
    const submitted = new Set(generations.filter((g: any) => belongs(g) && (g.user.signupCampaign?.campaignId ?? "__unattributed__") === id).map((g: any) => g.userId));
    const succeeded = new Set(generations.filter((g: any) => belongs(g) && g.status === "success" && (g.user.signupCampaign?.campaignId ?? "__unattributed__") === id).map((g: any) => g.userId));
    const payers = stripe.filter((p: any) => p.campaignKey === id).reduce((n: number, p: any) => n + p.succeededCount, 0);
    const net = stripe.filter((p: any) => p.campaignKey === id).reduce((n: number, p: any) => n + moneyFromMinor(p.succeededAmountMinor - p.refundAmountMinor, p.currency), 0);
    const sessions = sum(ga, "sessions"), signups = userRows.length;
    const activationRate = safeRate(succeeded.size, signups);
    const signupCpa = signups ? costUsd / signups : null;
    const statusTag = signups < 3 ? "low_sample" : signupCpa !== null && signupCpa > 30 ? "high_cpa" : activationRate !== null && activationRate < .1 ? "low_activation" : net / (costUsd || Infinity) > 1 ? "scale" : "normal";
    return { id, name: ar[0]?.campaignName ?? meta.name, market: meta.market, theme: meta.theme, statusTag, impressions, clicks, ctr: safeRate(clicks, impressions), costUsd, cpc: safeRate(costUsd, clicks), currency: ar[0]?.currencyCode ?? "USD", sessions, arrivalRate: safeRate(sessions, clicks), engagementRate: safeRate(sum(ga, "engagedSessions"), sessions), avgDurationSec: sessions ? sum(ga, "sessionDurationSec") / sessions : null, signups, signupCpa, adsConversions: sum(ar, "conversions"), adsConversionDelta: null, submittedCreators: submitted.size, succeededCreators: succeeded.size, activationRate, costPerActivation: succeeded.size ? costUsd / succeeded.size : null, pricingViewEvents: sum(ga, "pricingViewEvents"), checkoutUsers: new Set([...checkouts, ...legacy].filter((r: any) => belongs(r) && (users.find((u: any) => u.id === r.userId)?.signupCampaign?.campaignId ?? "__unattributed__") === id).map((r: any) => r.userId)).size, payers, netRevenueUsd: net, roas: costUsd ? net / costUsd : null };
  }).filter(row => !options.market || row.market === options.market);
  const rollup = (key: "market" | "theme") => [...new Set(campaigns.map(c => c[key]))].map(value => { const rows = campaigns.filter(c => c[key] === value), impressions = rows.reduce((n, row) => n + row.impressions, 0), clicks = rows.reduce((n, row) => n + row.clicks, 0), costUsd = rows.reduce((n, row) => n + row.costUsd, 0), sessions = rows.reduce((n, row) => n + row.sessions, 0), signups = rows.reduce((n, row) => n + row.signups, 0), succeededCreators = rows.reduce((n, row) => n + row.succeededCreators, 0), payers = rows.reduce((n, row) => n + row.payers, 0), netRevenueUsd = rows.reduce((n, row) => n + row.netRevenueUsd, 0); return { [key]: value, campaigns: rows, impressions, clicks, ctr: safeRate(clicks, impressions), costUsd, cpc: safeRate(costUsd, clicks), sessions, arrivalRate: safeRate(sessions, clicks), signups, signupCpa: safeRate(costUsd, signups), submittedCreators: rows.reduce((n, row) => n + row.submittedCreators, 0), succeededCreators, activationRate: safeRate(succeededCreators, signups), payers, netRevenueUsd, roas: safeRate(netRevenueUsd, costUsd) }; });
  const groupedTerms = new Map<string, any>();
  for (const row of terms) { const key = JSON.stringify([row.searchTerm, row.campaignId, row.matchType]); const value = groupedTerms.get(key) ?? { searchTerm: row.searchTerm, campaignId: row.campaignId, campaignName: row.campaignName, matchType: row.matchType, impressions: 0, clicks: 0, costUsd: 0, conversions: 0 }; value.impressions += row.impressions; value.clicks += row.clicks; value.costUsd += Number(row.costMicros) / 1e6; value.conversions += row.conversions; groupedTerms.set(key, value); }
  const searchTerms = [...groupedTerms.values()].map(row => ({ ...row, ctr: safeRate(row.clicks, row.impressions), cpc: safeRate(row.costUsd, row.clicks), cpa: safeRate(row.costUsd, row.conversions), suggestNegative: row.clicks >= 10 && row.conversions === 0 }));
  const landingPages = [...new Map(breakdowns.filter(r => r.dimensionType === "landing_page").map(r => [JSON.stringify([r.dimensionValue, r.channelGroup]), r])).values()].map((seed: any) => { const rows = breakdowns.filter(r => r.dimensionType === "landing_page" && r.dimensionValue === seed.dimensionValue && r.channelGroup === seed.channelGroup); const sessions = sum(rows, "sessions"); return { landingPage: seed.dimensionValue, channelGroup: seed.channelGroup, sessions, activeUsers: sum(rows, "activeUsers"), engagementRate: safeRate(sum(rows, "engagedSessions"), sessions), avgDurationSec: sessions ? sum(rows, "sessionDurationSec") / sessions : null, signUpEvents: sum(rows, "signUpEvents"), signUpRate: safeRate(sum(rows, "signUpEvents"), sessions), pricingViewEvents: sum(rows, "pricingViewEvents"), pricingViewRate: safeRate(sum(rows, "pricingViewEvents"), sessions), beginCheckoutEvents: sum(rows, "beginCheckoutEvents") }; });
  const devices = ["MOBILE", "DESKTOP", "TABLET", "OTHER"].map(device => { const adsRows = deviceAds.filter(r => r.device === device); const gaRows = breakdowns.filter(r => r.dimensionType === "device" && r.dimensionValue.toUpperCase() === device); return { device, impressions: sum(adsRows, "impressions"), clicks: sum(adsRows, "clicks"), costUsd: sum(adsRows, "costMicros") / 1e6, sessions: sum(gaRows, "sessions"), activeUsers: sum(gaRows, "activeUsers") }; });
  const countries: Array<{ country: string; sessions: number; ineligibleBonusCount: number | null }> = [...new Set(breakdowns.filter(r => r.dimensionType === "country").map(r => r.dimensionValue))].map(country => ({ country, sessions: sum(breakdowns.filter(r => r.dimensionType === "country" && r.dimensionValue === country), "sessions"), ineligibleBonusCount: null }));
  countries.push({ country: "(country unavailable)", sessions: 0, ineligibleBonusCount: ineligibleCount });
  const filters = { campaigns: [...campaignIds].map(id => { const item = resolveCampaign(id, names); return { id, name: item.name, market: item.market, theme: item.theme }; }), excludedCount: excluded.length };
  return { tab: "ads" as const, range: { startDate: options.startDate, endDate: options.endDate }, market: options.market ?? null, campaignId: options.campaignId ?? null, excludeTestAccounts: options.excludeTestAccounts, filters, syncStatus, campaigns, marketGroups: rollup("market"), themeGroups: rollup("theme"), searchTerms, landingPages, devices, countries };
}
