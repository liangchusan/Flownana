import { prisma } from "@/lib/prisma";
import { getExcludedAccountFilter } from "./auth.ts";
import {
  resolveCampaign,
  UNATTRIBUTED_CAMPAIGN_KEY,
  MISSING_CAMPAIGN_ID_KEY,
} from "./campaigns.ts";
import {
  enumerateDays,
  losAngelesDayRangeToUtc,
  previousEqualRange,
} from "./dates.ts";
import { fetchGa4RangeUsers } from "./ga4.ts";
import { SUCCESS_GENERATION_STATUS } from "./query-shared.ts";

type Range = { startDate: string; endDate: string };
type Options = Range & { campaignId?: string; excludeTestAccounts: boolean };
export type DashboardOptions = Options & { market?: string; tab?: "overview" | "ads" | "product" | "revenue"; preset?: "7" | "14" | "30" };
type Identity = { userId: string };
export function dedupeUsers(...groups: Identity[][]) {
  return [...new Set(groups.flat().map((row) => row.userId))];
}
export function excludeUsers<T extends Identity>(
  rows: T[],
  excluded: readonly string[],
) {
  const ids = new Set(excluded);
  return rows.filter((row) => !ids.has(row.userId));
}
export function previousPeriodDelta(
  value: number | null,
  previousValue: number | null,
) {
  return value === null || previousValue === null || previousValue === 0
    ? null
    : (value - previousValue) / previousValue;
}
export function mergeCounts(...maps: Record<string, number>[]) {
  const result: Record<string, number> = {};
  for (const map of maps)
    for (const [key, value] of Object.entries(map))
      result[key] = (result[key] ?? 0) + value;
  return result;
}
export function buildCampaignRow(
  id: string,
  values: Partial<CampaignRow> = {},
): CampaignRow {
  const { name, market } = resolveCampaign(id);
  return {
    id,
    name,
    market,
    cost: null,
    currency: null,
    impressions: null,
    clicks: null,
    ctr: null,
    sessions: null,
    ga4SignUps: null,
    signups: 0,
    imageCreators: 0,
    videoCreators: 0,
    pricingViewUsers: null,
    checkoutUsers: 0,
    payers: null,
    revenue: null,
    refunds: null,
    ...values,
  };
}
type Money = { currency: string; amountMinor: string }[];
type CampaignRow = {
  id: string;
  name: string | null;
  market: string | null;
  cost: number | null;
  currency: string | null;
  impressions: number | null;
  clicks: number | null;
  ctr: number | null;
  sessions: number | null;
  ga4SignUps: number | null;
  signups: number;
  imageCreators: number;
  videoCreators: number;
  pricingViewUsers: number | null;
  checkoutUsers: number;
  payers: number | null;
  revenue: Money | null;
  refunds: Money | null;
};
const sourceNames = ["google_ads", "ga4", "stripe"] as const;
const dateWhere = (range: Range) => ({
  gte: range.startDate,
  lte: range.endDate,
});
const monetary = (rows: { currency: string; amount: bigint }[]): Money => {
  const sums = new Map<string, bigint>();
  for (const row of rows)
    sums.set(row.currency, (sums.get(row.currency) ?? 0n) + row.amount);
  return [...sums].map(([currency, amount]) => ({
    currency,
    amountMinor: amount.toString(),
  }));
};

async function business(range: Range, excluded: string[]) {
  const { startUtc, endUtc } = losAngelesDayRangeToUtc(
    range.startDate,
    range.endDate,
  );
  const date = { gte: startUtc, lt: endUtc },
    userId = { notIn: excluded };
  const [signups, completed, submitted, checkout, legacy, purchases] =
    await Promise.all([
      prisma.user.findMany({
        where: { createdAt: date, id: userId },
        select: {
          id: true,
          createdAt: true,
          signupCampaign: { select: { environment: true, campaignId: true } },
        },
      }),
      prisma.generation.groupBy({
        by: ["userId", "type"],
        where: {
          createdAt: date,
          userId,
          status: SUCCESS_GENERATION_STATUS,
          type: { in: ["image", "video"] },
        },
        _count: { _all: true },
      }),
      prisma.generation.groupBy({
        by: ["userId"],
        where: { createdAt: date, userId, type: { in: ["image", "video"] } },
      }),
      prisma.checkoutReservation.groupBy({
        by: ["userId"],
        where: { createdAt: date, userId, stripeSessionId: { not: null } },
      }),
      prisma.legacyCheckout.groupBy({
        by: ["userId"],
        where: { createdAt: date, userId },
      }),
      prisma.analyticsReport.groupBy({
        by: ["userId"],
        where: {
          occurredAt: date,
          userId,
          environment: "production",
          name: "purchase",
        },
        _count: { _all: true },
      }),
    ]);
  const ids = dedupeUsers(completed, submitted, checkout, legacy, purchases);
  const users = ids.length
    ? await prisma.user.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          signupCampaign: { select: { environment: true, campaignId: true } },
        },
      })
    : [];
  const attribution = new Map(
    [...users, ...signups].map((user) => [
      user.id,
      user.signupCampaign?.environment === "production"
        ? user.signupCampaign.campaignId || UNATTRIBUTED_CAMPAIGN_KEY
        : UNATTRIBUTED_CAMPAIGN_KEY,
    ]),
  );
  return {
    signups,
    completed,
    submitted,
    checkout: dedupeUsers(checkout, legacy).map((userId) => ({ userId })),
    purchases,
    attribution,
  };
}

type Business = Awaited<ReturnType<typeof business>>;
function businessMetrics(data: Business, campaignId?: string) {
  const belongs = (id: string) =>
    !campaignId ||
    (data.attribution.get(id) ?? UNATTRIBUTED_CAMPAIGN_KEY) === campaignId;
  const completed = data.completed.filter((row) => belongs(row.userId));
  const purchases = data.purchases.filter((row) => belongs(row.userId));
  return {
    signups: data.signups.filter((row) => belongs(row.id)).length,
    creators: dedupeUsers(completed).length,
    imageCreators: dedupeUsers(completed.filter((row) => row.type === "image"))
      .length,
    videoCreators: dedupeUsers(completed.filter((row) => row.type === "video"))
      .length,
    imageGenerations: completed
      .filter((row) => row.type === "image")
      .reduce((n, r) => n + r._count._all, 0),
    videoGenerations: completed
      .filter((row) => row.type === "video")
      .reduce((n, r) => n + r._count._all, 0),
    submittedUsers: data.submitted.filter((row) => belongs(row.userId)).length,
    checkoutUsers: data.checkout.filter((row) => belongs(row.userId)).length,
    purchaseReports: purchases.reduce((n, row) => n + row._count._all, 0),
    purchaseReportUsers: purchases.length,
  };
}

export async function getDashboardData(options: Options) {
  const { startDate, endDate, campaignId, excludeTestAccounts } = options;
  const range = { startDate, endDate },
    previous = previousEqualRange(startDate, endDate);
  const days = enumerateDays(startDate, endDate),
    previousDays = enumerateDays(previous.startDate, previous.endDate);
  if (days.length > 120) throw new RangeError("Invalid date range");
  const excluded = excludeTestAccounts ? await getExcludedAccountFilter() : [];
  const [
    latestRuns,
    successRuns,
    coverageRuns,
    currentBusiness,
    previousBusiness,
    ads,
    sessions,
    events,
    stripe,
    currentGa,
    previousGa,
  ] = await Promise.all([
    Promise.all(
      sourceNames.map((source) =>
        prisma.marketingSyncRun.findFirst({
          where: { source },
          orderBy: { startedAt: "desc" },
        }),
      ),
    ),
    Promise.all(
      sourceNames.map((source) =>
        prisma.marketingSyncRun.findFirst({
          where: { source, status: "success" },
          orderBy: { finishedAt: "desc" },
          select: { finishedAt: true },
        }),
      ),
    ),
    prisma.marketingSyncRun.findMany({
      where: {
        source: { in: [...sourceNames] },
        status: "success",
        windowStart: { lte: endDate },
        windowEnd: { gte: previous.startDate },
      },
      orderBy: { startedAt: "desc" },
      take: 1000,
      select: { source: true, coveredDates: true },
    }),
    business(range, excluded),
    business(previous, excluded),
    prisma.marketingGoogleAdsDaily.findMany({
      where: {
        reportDate: { gte: previous.startDate, lte: endDate },
        ...(campaignId ? { campaignId } : {}),
      },
    }),
    prisma.marketingGa4SessionDaily.findMany({
      where: {
        reportDate: { gte: previous.startDate, lte: endDate },
        ...(campaignId ? { campaignKey: campaignId } : {}),
      },
    }),
    prisma.marketingGa4EventDaily.findMany({
      where: {
        reportDate: { gte: previous.startDate, lte: endDate },
        ...(campaignId ? { campaignKey: campaignId } : {}),
      },
    }),
    prisma.marketingStripePaymentDaily.findMany({
      where: {
        reportDate: { gte: previous.startDate, lte: endDate },
        ...(campaignId ? { campaignKey: campaignId } : {}),
        ...(excludeTestAccounts ? { excludedAccount: false } : {}),
      },
    }),
    campaignId?.startsWith("__")
      ? Promise.resolve({
          status: "degraded" as const,
          reason: "GA4 reserved campaign range users unavailable",
        })
      : fetchGa4RangeUsers({ ...range, campaignId }),
    campaignId?.startsWith("__")
      ? Promise.resolve({
          status: "degraded" as const,
          reason: "GA4 reserved campaign range users unavailable",
        })
      : fetchGa4RangeUsers({ ...previous, campaignId }),
  ]);
  const covered = (source: string, dates: string[]) => {
    const set = new Set(
      coverageRuns
        .filter((run) => run.source === source)
        .flatMap((run) => run.coveredDates),
    );
    return dates.every((day) => set.has(day));
  };
  const coverage = Object.fromEntries(
    sourceNames.map((source) => [
      source,
      {
        current: covered(source, days),
        previous: covered(source, previousDays),
      },
    ]),
  );
  const sources = Object.fromEntries(
    sourceNames.map((source, i) => [
      source,
      {
        latestRun: latestRuns[i],
        lastSuccessAt: successRuns[i]?.finishedAt ?? null,
        coverage: coverage[source],
      },
    ]),
  );
  const inRange = <T extends { reportDate: string }>(
    rows: T[],
    period: Range,
  ) =>
    rows.filter(
      (row) =>
        row.reportDate >= period.startDate && row.reportDate <= period.endDate,
    );
  const a = inRange(ads, range),
    pa = inRange(ads, previous),
    s = inRange(sessions, range),
    e = inRange(events, range),
    st = inRange(stripe, range),
    pst = inRange(stripe, previous);
  const b = businessMetrics(currentBusiness, campaignId),
    pb = businessMetrics(previousBusiness, campaignId);
  function sum<T>(rows: T[], fn: (row: T) => number) {
    return rows.reduce((n, row) => n + fn(row), 0);
  }
  const gaValue = (
    ga: typeof currentGa,
    key: "siteUsers" | "pricingViewUsers",
  ) => (ga.status === "ok" && key in ga ? (ga[key] ?? null) : null);
  const steps = [
    {
      key: "impressions",
      label: "Ad impressions",
      value: coverage.google_ads.current ? sum(a, (r) => r.impressions) : null,
      previousValue: coverage.google_ads.previous
        ? sum(pa, (r) => r.impressions)
        : null,
      unit: "impressions",
      source: "google_ads",
      status: coverage.google_ads.current ? "ok" : "missing",
    },
    {
      key: "clicks",
      label: "Ad clicks",
      value: coverage.google_ads.current ? sum(a, (r) => r.clicks) : null,
      previousValue: coverage.google_ads.previous
        ? sum(pa, (r) => r.clicks)
        : null,
      unit: "clicks",
      source: "google_ads",
      status: coverage.google_ads.current ? "ok" : "missing",
    },
    {
      key: "siteUsers",
      label: "Website users",
      value: gaValue(currentGa, "siteUsers"),
      previousValue: gaValue(previousGa, "siteUsers"),
      unit: "users",
      source: "ga4",
      status: currentGa.status,
    },
    {
      key: "signups",
      label: "New signups",
      value: b.signups,
      previousValue: pb.signups,
      unit: "users",
      source: "business",
      status: "ok",
    },
    {
      key: "creators",
      label: "Creators",
      value: b.creators,
      previousValue: pb.creators,
      unit: "users",
      source: "business",
      status: "ok",
    },
    {
      key: "pricingViewUsers",
      label: "Pricing viewers",
      value: gaValue(currentGa, "pricingViewUsers"),
      previousValue: gaValue(previousGa, "pricingViewUsers"),
      unit: "users",
      source: "ga4",
      status: currentGa.status,
    },
    {
      key: "checkoutUsers",
      label: "Checkout users",
      value: b.checkoutUsers,
      previousValue: pb.checkoutUsers,
      unit: "users",
      source: "business",
      status: "ok",
    },
    {
      key: "payers",
      label: "Payers",
      value: b.purchaseReportUsers,
      previousValue: pb.purchaseReportUsers,
      unit: "users",
      source: "站内已核验购买记录",
      status: "ok",
    },
  ];
  const keys = new Set([
    ...a.map((r) => r.campaignId),
    ...s.map((r) => r.campaignKey),
    ...e.map((r) => r.campaignKey),
    ...st.map((r) => r.campaignKey),
    ...currentBusiness.attribution.values(),
  ]);
  if (campaignId) {
    keys.clear();
    keys.add(campaignId);
  }
  const campaignRows = await Promise.all(
    [...keys].sort().map(async (id) => {
      const ar = a.filter((r) => r.campaignId === id),
        sr = s.filter((r) => r.campaignKey === id),
        tr = st.filter((r) => r.campaignKey === id),
        bm = businessMetrics(currentBusiness, id);
      const reserved =
        id === UNATTRIBUTED_CAMPAIGN_KEY || id === MISSING_CAMPAIGN_ID_KEY;
      const ga = !reserved
        ? id === campaignId
          ? currentGa
          : await fetchGa4RangeUsers({ ...range, campaignId: id })
        : null;
      const currencies = [...new Set(ar.map((r) => r.currencyCode))];
      const impressions =
        coverage.google_ads.current && !reserved
          ? sum(ar, (r) => r.impressions)
          : null;
      const clicks =
        coverage.google_ads.current && !reserved
          ? sum(ar, (r) => r.clicks)
          : null;
      const name =
        ar.find((r) => r.campaignName)?.campaignName ||
        sr.find((r) => r.campaignName && r.campaignName !== "(not set)")
          ?.campaignName;
      const resolved = resolveCampaign(id, name ? { [id]: name } : {});
      return buildCampaignRow(id, {
        name: resolved.name,
        market: resolved.market,
        cost:
          coverage.google_ads.current && !reserved && currencies.length === 1
            ? sum(ar, (r) => Number(r.costMicros)) / 1_000_000
            : null,
        currency: currencies.length === 1 ? currencies[0] : null,
        impressions,
        clicks,
        ctr: impressions ? (clicks ?? 0) / impressions : null,
        sessions:
          coverage.ga4.current &&
          sr.every((r) => r.coverageStatus === "complete")
            ? sum(sr, (r) => r.sessions)
            : null,
        ga4SignUps:
          ga?.status === "ok" && "signUpUsers" in ga
            ? (ga.signUpUsers ?? null)
            : null,
        signups: bm.signups,
        imageCreators: bm.imageCreators,
        videoCreators: bm.videoCreators,
        pricingViewUsers:
          ga?.status === "ok" && "pricingViewUsers" in ga
            ? (ga.pricingViewUsers ?? null)
            : null,
        checkoutUsers: bm.checkoutUsers,
        payers: bm.purchaseReportUsers,
        revenue: coverage.stripe.current
          ? monetary(
              tr.map((r) => ({
                currency: r.currency,
                amount: r.succeededAmountMinor,
              })),
            )
          : null,
        refunds: coverage.stripe.current
          ? monetary(
              tr.map((r) => ({
                currency: r.currency,
                amount: r.refundAmountMinor,
              })),
            )
          : null,
      });
    }),
  );
  const currencies = [...new Set(a.map((row) => row.currencyCode))];
  const costCurrency = currencies.length === 1 ? currencies[0] : null;
  const mixedCostCurrency = currencies.length > 1;
  const daily: Array<{
    date: string;
    cost: number | null;
    impressions: number | null;
    clicks: number | null;
    sessions: number | null;
    signups: number;
    creators: number;
    checkoutUsers: number;
    payments: number | null;
  }> = [];
  // Limit concurrent database work for long ranges; each generation query groups by user.
  for (let offset = 0; offset < days.length; offset += 4) {
    const batch = await Promise.all(
      days.slice(offset, offset + 4).map(async (date) => {
        const dayRange = { startDate: date, endDate: date },
          bounds = losAngelesDayRangeToUtc(date, date);
        const createdAt = { gte: bounds.startUtc, lt: bounds.endUtc },
          userId = { notIn: excluded };
        const [creators, checkout, legacy] = await Promise.all([
          prisma.generation.groupBy({
            by: ["userId"],
            where: {
              createdAt,
              userId,
              status: SUCCESS_GENERATION_STATUS,
              type: { in: ["image", "video"] },
            },
          }),
          prisma.checkoutReservation.groupBy({
            by: ["userId"],
            where: { createdAt, userId, stripeSessionId: { not: null } },
          }),
          prisma.legacyCheckout.groupBy({
            by: ["userId"],
            where: { createdAt, userId },
          }),
        ]);
        const belongs = (id: string) =>
          !campaignId ||
          (currentBusiness.attribution.get(id) ?? UNATTRIBUTED_CAMPAIGN_KEY) ===
            campaignId;
        const da = inRange(a, dayRange),
          ds = inRange(s, dayRange),
          dt = inRange(st, dayRange);
        return {
          date,
          cost:
            covered("google_ads", [date]) && da.length && costCurrency
              ? sum(da, (r) => Number(r.costMicros)) / 1_000_000
              : null,
          impressions: covered("google_ads", [date])
            ? sum(da, (r) => r.impressions)
            : null,
          clicks: covered("google_ads", [date])
            ? sum(da, (r) => r.clicks)
            : null,
          sessions:
            covered("ga4", [date]) &&
            ds.every((r) => r.coverageStatus === "complete")
              ? sum(ds, (r) => r.sessions)
              : null,
          signups: currentBusiness.signups.filter(
            (user) =>
              belongs(user.id) &&
              user.createdAt >= bounds.startUtc &&
              user.createdAt < bounds.endUtc,
          ).length,
          creators: creators.filter((row) => belongs(row.userId)).length,
          checkoutUsers: dedupeUsers(checkout, legacy).filter(belongs).length,
          payments: covered("stripe", [date])
            ? sum(dt, (r) => r.succeededCount)
            : null,
        };
      }),
    );
    daily.push(...batch);
  }
  return {
    range,
    previousRange: previous,
    campaignId: campaignId ?? null,
    excludeTestAccounts,
    sources,
    ga4RangeUsers: currentGa,
    previousGa4RangeUsers: previousGa,
    funnel: steps,
    daily,
    costCurrency,
    mixedCostCurrency,
    campaigns: campaignRows,
    business: b,
    previousBusiness: pb,
    reconciliation: {
      sessions:
        coverage.ga4.current && s.every((r) => r.coverageStatus === "complete")
          ? sum(s, (r) => r.sessions)
          : null,
      ga4Events:
        coverage.ga4.current && e.every((r) => r.coverageStatus === "complete")
          ? e.reduce<Record<string, number>>((out, row) => {
              out[row.eventName] = (out[row.eventName] ?? 0) + row.eventCount;
              return out;
            }, {})
          : null,
      stripePayments: coverage.stripe.current
        ? sum(st, (r) => r.succeededCount)
        : null,
      previousStripePayments: coverage.stripe.previous
        ? sum(pst, (r) => r.succeededCount)
        : null,
      revenue: coverage.stripe.current
        ? monetary(
            st.map((r) => ({
              currency: r.currency,
              amount: r.succeededAmountMinor,
            })),
          )
        : null,
      refunds: coverage.stripe.current
        ? monetary(
            st.map((r) => ({
              currency: r.currency,
              amount: r.refundAmountMinor,
            })),
          )
        : null,
    },
  };
}

export async function getAdminDataByTab(options: DashboardOptions) {
  switch (options.tab ?? "overview") {
    case "ads": return (await import("./query-ads.ts")).getAdsData(options);
    case "product": return (await import("./query-product.ts")).getProductData(options);
    case "revenue": return (await import("./query-revenue.ts")).getRevenueData(options);
    default: return (await import("./query-overview.ts")).getOverviewData(options);
  }
}
