import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatLosAngelesDate,
  isValidDateString,
  lastNCompleteDaysInLA,
  previousEqualRange,
  losAngelesDayRangeToUtc,
} from "../lib/admin-data/dates.ts";

test("LA complete days and equal comparison", () => {
  assert.equal(
    formatLosAngelesDate(new Date("2026-03-08T07:30:00Z")),
    "2026-03-07",
  );
  assert.deepEqual(lastNCompleteDaysInLA(7, new Date("2026-03-09T12:00:00Z")), {
    startDate: "2026-03-02",
    endDate: "2026-03-08",
  });
  assert.deepEqual(previousEqualRange("2026-03-02", "2026-03-08"), {
    startDate: "2026-02-23",
    endDate: "2026-03-01",
  });
  assert.equal(isValidDateString("2026-02-29"), false);
});
test("LA spring and fall DST day boundaries", () => {
  const spring = losAngelesDayRangeToUtc("2026-03-08", "2026-03-08");
  const fall = losAngelesDayRangeToUtc("2026-11-01", "2026-11-01");
  assert.equal(spring.startUtc.toISOString(), "2026-03-08T08:00:00.000Z");
  assert.equal(spring.endUtc.toISOString(), "2026-03-09T07:00:00.000Z");
  assert.equal(fall.endUtc.getTime() - fall.startUtc.getTime(), 25 * 3600_000);
});

import { createSourceLoader } from "./helpers/load-source.ts";
import { exchangeGoogleRefreshToken } from "../lib/admin-data/google-auth.ts";
import {
  resolveCampaign,
  parseCampaignMeta,
  UNATTRIBUTED_CAMPAIGN_KEY,
} from "../lib/admin-data/campaigns.ts";
import {
  dashboardParameters,
  journeyListParameters,
  sanitizeMediaUrl,
  syncParameters,
} from "../lib/admin-data/validation.ts";

test("dashboard and sync requests reject invalid ranges and options", () => {
  assert.equal(
    dashboardParameters(new URLSearchParams()).excludeTestAccounts,
    true,
  );
  assert.equal(
    dashboardParameters(new URLSearchParams("excludeTest=false&campaignId=123"))
      .excludeTestAccounts,
    false,
  );
  assert.throws(() =>
    dashboardParameters(
      new URLSearchParams("startDate=2026-01-01&endDate=2026-05-01"),
    ),
  );
  assert.throws(() =>
    dashboardParameters(new URLSearchParams("campaignId=anything")),
  );
  assert.throws(() => syncParameters({ days: 36 }));
  assert.throws(() => syncParameters({ sources: ["invalid"] }));
  assert.throws(() =>
    syncParameters({ startDate: "2026-02-01", endDate: "2026-01-01" }),
  );
  assert.deepEqual(syncParameters({ days: 7, sources: ["ga4"] }).sources, [
    "ga4",
  ]);
});

test("sync route enforces authorization, validates requests, and returns no-store", async () => {
  let authorized = false,
    status = 401,
    calls = 0;
  const load = createSourceLoader({
    "@/lib/admin-data/auth": {
      authorizedAdminDataSync: async () => authorized,
      requireAdminDataSession: async () => ({ ok: false, status }),
    },
    "@/lib/admin-data/sync": {
      syncMarketingData: async () => {
        calls++;
        return [{ status: "success" }];
      },
    },
    "@/lib/admin-data/validation": { syncParameters },
  });
  const route = load<typeof import("../app/api/admin/data/sync/route.ts")>(
    "app/api/admin/data/sync/route.ts",
  );
  const request = (body = "{}") =>
    new Request("https://example.org/api/admin/data/sync", {
      method: "POST",
      body,
    });
  assert.equal((await route.POST(request())).status, 401);
  status = 403;
  assert.equal((await route.POST(request())).status, 403);
  authorized = true;
  assert.equal((await route.POST(request('{"days":36}'))).status, 400);
  const result = await route.POST(request());
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("cache-control"), "private, no-store");
  assert.equal(calls, 1);
});

test("campaign mapping combines known and synced names", () => {
  assert.equal(resolveCampaign("24616214861").market, "TW");
  assert.equal(
    resolveCampaign("new", { new: "FN_JP_Search_New" }).market,
    "JP",
  );
  assert.equal(resolveCampaign(UNATTRIBUTED_CAMPAIGN_KEY).name, null);
});
test("V2 campaign metadata, filters, journeys, and media URL validation", () => {
  assert.deepEqual(parseCampaignMeta("FN_TW_Search_NanoBanana3_01"), { market: "TW", theme: "NanoBanana3" });
  assert.deepEqual(parseCampaignMeta("FN_JP_Search_ImageToVideo_02"), { market: "JP", theme: "ImageToVideo" });
  for (const market of ["US", "KR"]) assert.equal(parseCampaignMeta(`FN_${market}_Search_Other_01`).market, market);
  assert.deepEqual(parseCampaignMeta("unclassified"), { market: "OTHER", theme: "Other" });
  assert.equal(dashboardParameters(new URLSearchParams("tab=ads&market=TW&preset=14")).preset, "14");
  assert.equal(journeyListParameters(new URLSearchParams("segment=paid&limit=3")).limit, 3);
  assert.equal(sanitizeMediaUrl("https://media.example/image.png"), "https://media.example/image.png");
  assert.equal(sanitizeMediaUrl("javascript:alert(1)"), null);
  assert.equal(sanitizeMediaUrl("data:image/png;base64,abc"), null);
});
test("dashboard alert rules sort severity and cap output at three", () => {
  const load = createSourceLoader({});
  const { evaluateDashboardAlerts } = load<typeof import("../lib/admin-data/alerts.ts")>("lib/admin-data/alerts.ts");
  const alerts = evaluateDashboardAlerts({ modelFailureRate: 0.2, modelSubmissions: 10, campaigns: [{ campaignId: "123", spendUsd: 40, signups: 0, successCreators: 0 }], adsConversions: 9, dbSignups: 5, clicks: 50, sessions: 20, creditsExhaustedNewUsers: 8, pricingViewRate: 0.2 });
  assert.equal(alerts.length, 3);
  assert.equal(alerts[0].targetTab, "product");
  assert.equal(alerts[1].severity, "warning");
  assert.ok(alerts.some(alert => alert.filterPatch?.campaignId === "123"));
});
test("GA4 landing page normalization removes query, hash, repeated slashes, and trailing slash", () => {
  const load = createSourceLoader({ "@/lib/prisma": { prisma: {} }, "./google-auth.ts": { getGa4AccessToken: async () => "" } });
  const { normalizeLandingPage } = load<typeof import("../lib/admin-data/ga4.ts")>("lib/admin-data/ga4.ts");
  assert.equal(normalizeLandingPage("//video//create/?source=x#top"), "/video/create");
  assert.equal(normalizeLandingPage(undefined), "(not set)");
});
test("Google token exchange never exposes provider errors", async () => {
  const fetcher = async () => {
    throw new Error("secret-token-should-not-appear");
  };
  await assert.rejects(
    exchangeGoogleRefreshToken(
      "id",
      "secret",
      "refresh",
      fetcher as typeof fetch,
    ),
    (error) =>
      error instanceof Error &&
      error.message === "Google token exchange failed",
  );
});
test("admin authorization enforces verified email and cron secret", async () => {
  const previous = { ...process.env };
  let session: unknown = null;
  const load = createSourceLoader({
    "next-auth": { getServerSession: async () => session },
    "@/lib/auth-options": { authOptions: {} },
    "@/lib/prisma": {
      prisma: { user: { findMany: async () => [{ id: "email-id" }] } },
    },
  });
  const auth = load<typeof import("../lib/admin-data/auth.ts")>(
    "lib/admin-data/auth.ts",
  );
  try {
    process.env.ADMIN_ANALYTICS_EMAILS = "  Admin@Example.org ";
    process.env.CRON_SECRET = "test-cron-secret";
    process.env.ANALYTICS_EXCLUDED_EMAILS = "example@example.org";
    process.env.ANALYTICS_EXCLUDED_USER_IDS = "id-one,email-id";
    assert.deepEqual(await auth.requireAdminDataSession(), {
      ok: false,
      status: 401,
    });
    session = { user: { email: "ADMIN@example.org", emailVerified: false } };
    assert.deepEqual(await auth.requireAdminDataSession(), {
      ok: false,
      status: 403,
    });
    session = { user: { email: "ADMIN@example.org", emailVerified: true } };
    assert.equal((await auth.requireAdminDataSession()).ok, true);
    session = null;
    assert.equal(
      await auth.authorizedAdminDataSync(
        new Request("https://example.org", {
          headers: { authorization: "Bearer test-cron-secret" },
        }),
      ),
      true,
    );
    assert.deepEqual(await auth.getExcludedAccountFilter(), [
      "id-one",
      "email-id",
    ]);
  } finally {
    process.env = previous;
  }
});

test("Ads failure leaves existing aggregates untouched", async () => {
  const previous = { ...process.env };
  let transactions = 0;
  const originalFetch = globalThis.fetch;
  try {
    Object.assign(process.env, {
      GOOGLE_ADS_CLIENT_ID: "id",
      GOOGLE_ADS_CLIENT_SECRET: "secret",
      GOOGLE_ADS_REFRESH_TOKEN: "refresh",
      GOOGLE_ADS_CUSTOMER_ID: "123",
      GOOGLE_ADS_DEVELOPER_TOKEN: "dev",
    });
    globalThis.fetch = async () => new Response("broken", { status: 500 });
    const load = createSourceLoader({
      "@/lib/prisma": {
        prisma: {
          $transaction: async () => {
            transactions++;
          },
        },
      },
      "./google-auth.ts": { exchangeGoogleRefreshToken: async () => "token" },
    });
    const ads = load<typeof import("../lib/admin-data/google-ads.ts")>(
      "lib/admin-data/google-ads.ts",
    );
    await assert.rejects(
      ads.syncGoogleAds({ startDate: "2026-01-01", endDate: "2026-01-01" }),
    );
    assert.equal(transactions, 0);
  } finally {
    process.env = previous;
    globalThis.fetch = originalFetch;
  }
});

test("GA4 maps missing paid campaign separately and degrades safely", async () => {
  const previous = { ...process.env };
  const load = createSourceLoader({
    "@/lib/prisma": { prisma: {} },
    "./google-auth.ts": {
      getGa4AccessToken: async () => {
        throw new Error("sensitive");
      },
    },
  });
  const ga4 = load<typeof import("../lib/admin-data/ga4.ts")>(
    "lib/admin-data/ga4.ts",
  );
  try {
    assert.equal(
      ga4.ga4CampaignKey("Paid Search", "(not set)"),
      "__missing_campaign_id__",
    );
    assert.equal(ga4.ga4CampaignKey("Organic Search", ""), "__unattributed__");
    process.env.GA4_PROPERTY_ID = "123";
    assert.deepEqual(
      await ga4.fetchGa4RangeUsers({
        startDate: "2026-01-01",
        endDate: "2026-01-02",
      }),
      { status: "degraded", reason: "GA4 range report unavailable" },
    );
  } finally {
    process.env = previous;
  }
});

test("sync isolates a failed source from the next source", async () => {
  const updates: { status: string; errorSummary?: string }[] = [];
  let attempts = 0;
  const load = createSourceLoader({
    "@/lib/prisma": {
      prisma: {
        marketingSyncRun: {
          create: async () => ({ id: String(updates.length) }),
          update: async ({
            data,
          }: {
            data: { status: string; errorSummary?: string };
          }) => {
            updates.push(data);
          },
        },
      },
    },
    "./google-ads.ts": {
      syncGoogleAds: async () => {
        attempts++;
        throw new Error("private secret");
      },
    },
    "./ga4.ts": {
      syncGa4: async () => ({ rowCount: 2, coveredDates: ["2026-01-01"] }),
    },
    "./stripe.ts": {
      syncStripe: async () => {
        throw new Error("unused");
      },
    },
  });
  const { syncMarketingData } = load<
    typeof import("../lib/admin-data/sync.ts")
  >("lib/admin-data/sync.ts");
  const results = await syncMarketingData({
    sources: ["google_ads", "ga4"],
    startDate: "2026-01-01",
    endDate: "2026-01-01",
  });
  assert.equal(attempts, 2);
  assert.deepEqual(
    results.map((item) => item.status),
    ["failed", "success"],
  );
  assert.ok(updates.some((update) => update.errorSummary === "Source sync failed"));
});

test("dashboard helpers deduplicate, exclude and distinguish missing values", () => {
  const load = createSourceLoader({
    "@/lib/prisma": { prisma: {} },
    "./auth.ts": {},
    "./ga4.ts": {},
  });
  const {
    dedupeUsers,
    excludeUsers,
    previousPeriodDelta,
    mergeCounts,
    buildCampaignRow,
  } = load<typeof import("../lib/admin-data/query.ts")>(
    "lib/admin-data/query.ts",
  );
  assert.deepEqual(
    dedupeUsers(
      [{ userId: "a" }, { userId: "a" }],
      [{ userId: "a" }, { userId: "b" }],
    ),
    ["a", "b"],
  );
  assert.deepEqual(excludeUsers([{ userId: "a" }, { userId: "b" }], ["a"]), [
    { userId: "b" },
  ]);
  assert.equal(previousPeriodDelta(3, 2), 0.5);
  assert.equal(previousPeriodDelta(3, 0), null);
  assert.equal(previousPeriodDelta(null, 2), null);
  assert.deepEqual(mergeCounts({ a: 2 }, { a: 1, b: 0 }), { a: 3, b: 0 });
  const row = buildCampaignRow(UNATTRIBUTED_CAMPAIGN_KEY, { signups: 0 });
  assert.equal(row.id, UNATTRIBUTED_CAMPAIGN_KEY);
  assert.equal(row.signups, 0);
  assert.equal(row.sessions, null);
  assert.equal(row.name, null);
});

test("dashboard GET authorizes before validation and returns private results", async () => {
  let status: 200 | 401 | 403 = 401,
    calls = 0;
  const load = createSourceLoader({
    "@/lib/admin-data/auth": {
      requireAdminDataSession: async () =>
        status === 200 ? { ok: true } : { ok: false, status },
    },
    "@/lib/admin-data/query": {
      getAdminDataByTab: async () => {
        calls++;
        return { funnel: [] };
      },
    },
    "@/lib/admin-data/validation": { dashboardParameters },
  });
  const route = load<typeof import("../app/api/admin/data/route.ts")>(
    "app/api/admin/data/route.ts",
  );
  const request = (query = "") =>
    new Request(`https://example.org/api/admin/data${query}`);
  let response = await route.GET(request("?preset=invalid"));
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Unauthorized" });
  status = 403;
  response = await route.GET(request());
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Unauthorized" });
  status = 200;
  for (const query of [
    "?preset=invalid",
    "?startDate=2026-01-01",
    "?campaignId=no",
    "?excludeTest=1",
    "?startDate=2026-01-01&endDate=2026-05-01",
  ])
    assert.equal((await route.GET(request(query))).status, 400);
  response = await route.GET(request("?preset=7"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), { funnel: [] });
  assert.equal(calls, 1);
});

test("dashboard query keeps GA4 range users distinct from daily rows and combines checkout users", async () => {
  const run = {
    source: "google_ads",
    status: "success",
    coveredDates: ["2026-01-01", "2025-12-31"],
  };
  const gaCalls: unknown[] = [];
  const generationFilters: Array<Record<string, unknown>> = [];
  const group = async ({ by, where }: { by: string[]; where?: Record<string, unknown> }) => {
    if (where && "status" in where) generationFilters.push(where);
    return by.includes("type")
      ? [
          { userId: "u1", type: "image", _count: { _all: 2 } },
          { userId: "u1", type: "video", _count: { _all: 1 } },
        ]
      : [{ userId: "u1" }];
  };
  const prisma = {
    marketingSyncRun: {
      findFirst: async () => run,
      findMany: async () => [
        run,
        { ...run, source: "ga4" },
        { ...run, source: "stripe" },
      ],
    },
    user: {
      findMany: async ({ where }: { where: { createdAt?: unknown } }) =>
        where.createdAt
          ? [
              {
                id: "u1",
                createdAt: new Date("2026-01-01T12:00:00Z"),
                signupCampaign: null,
              },
            ]
          : [{ id: "u1", signupCampaign: null }],
    },
    generation: { groupBy: group },
    checkoutReservation: { groupBy: group },
    legacyCheckout: { groupBy: group },
    analyticsReport: { groupBy: async () => [] },
    marketingGoogleAdsDaily: { findMany: async () => [] },
    marketingGa4SessionDaily: {
      findMany: async () => [
        {
          reportDate: "2026-01-01",
          campaignKey: UNATTRIBUTED_CAMPAIGN_KEY,
          campaignName: "(not set)",
          sessions: 3,
          activeUsers: 999,
          coverageStatus: "complete",
        },
      ],
    },
    marketingGa4EventDaily: { findMany: async () => [] },
    marketingStripePaymentDaily: { findMany: async () => [] },
  };
  const load = createSourceLoader({
    "@/lib/prisma": { prisma },
    "./auth.ts": { getExcludedAccountFilter: async () => ["excluded"] },
    "./ga4.ts": {
      fetchGa4RangeUsers: async (args: unknown) => {
        gaCalls.push(args);
        return { status: "ok", siteUsers: 2, pricingViewUsers: 1 };
      },
    },
  });
  const { getDashboardData } = load<
    typeof import("../lib/admin-data/query.ts")
  >("lib/admin-data/query.ts");
  const result = await getDashboardData({
    startDate: "2026-01-01",
    endDate: "2026-01-01",
    excludeTestAccounts: true,
  });
  assert.equal(
    result.funnel.find((step) => step.key === "siteUsers")?.value,
    2,
  );
  assert.equal(result.funnel.find((step) => step.key === "creators")?.value, 1);
  assert.equal(
    result.funnel.find((step) => step.key === "checkoutUsers")?.value,
    1,
  );
  assert.equal(result.funnel.find((step) => step.key === "payers")?.value, 0);
  assert.equal(result.campaigns[0].id, UNATTRIBUTED_CAMPAIGN_KEY);
  assert.equal(result.campaigns[0].sessions, 3);
  assert.equal(gaCalls.length, 2);
  assert.ok(generationFilters.some(where => where.status === "success"));
  assert.equal(generationFilters.some(where => where.status === "completed"), false);
});

test("payer headcount uses production purchase users and signup campaign attribution", async () => {
  const purchaseQueries: Array<{
    name: string;
    environment: string;
    userId: { notIn: string[] };
  }> = [];
  const prisma = {
    marketingSyncRun: { findFirst: async () => null, findMany: async () => [] },
    user: {
      findMany: async ({ where }: { where: { createdAt?: unknown } }) =>
        where.createdAt
          ? []
          : [
              {
                id: "a",
                signupCampaign: {
                  environment: "production",
                  campaignId: "123",
                },
              },
              {
                id: "b",
                signupCampaign: {
                  environment: "production",
                  campaignId: "456",
                },
              },
            ],
    },
    generation: { groupBy: async () => [] },
    checkoutReservation: { groupBy: async () => [] },
    legacyCheckout: { groupBy: async () => [] },
    analyticsReport: {
      groupBy: async ({
        where,
      }: {
        where: {
          name: string;
          environment: string;
          userId: { notIn: string[] };
        };
      }) => {
        purchaseQueries.push(where);
        return [
          { userId: "a", _count: { _all: 3 } },
          { userId: "b", _count: { _all: 1 } },
        ];
      },
    },
    marketingGoogleAdsDaily: { findMany: async () => [] },
    marketingGa4SessionDaily: { findMany: async () => [] },
    marketingGa4EventDaily: { findMany: async () => [] },
    marketingStripePaymentDaily: { findMany: async () => [] },
  };
  const load = createSourceLoader({
    "@/lib/prisma": { prisma },
    "./auth.ts": { getExcludedAccountFilter: async () => ["excluded"] },
    "./ga4.ts": { fetchGa4RangeUsers: async () => ({ status: "degraded" }) },
  });
  const result = await load<typeof import("../lib/admin-data/query.ts")>(
    "lib/admin-data/query.ts",
  ).getDashboardData({
    startDate: "2026-01-01",
    endDate: "2026-01-01",
    campaignId: "123",
    excludeTestAccounts: true,
  });
  assert.deepEqual(
    purchaseQueries.map(({ name, environment, userId }) => ({
      name,
      environment,
      userId,
    })),
    [0, 1].map(() => ({
      name: "purchase",
      environment: "production",
      userId: { notIn: ["excluded"] },
    })),
  );
  assert.equal(result.funnel[7].value, 1);
  assert.equal(result.funnel[7].previousValue, 1);
  assert.equal(result.funnel[7].source, "站内已核验购买记录");
  assert.equal(result.campaigns[0].payers, 1);
});

test("dashboard formatting distinguishes missing, zero, and undefined comparisons", async () => {
  const { displayNumber, displayDelta, displayMoney } =
    await import("../components/blocks/admin-data/format.ts");
  assert.equal(displayNumber(null), "暂无数据");
  assert.equal(displayNumber(0), "0");
  assert.equal(displayDelta(1, 0), "环比暂无数据");
  assert.equal(displayDelta(3, 2), "环比 +50.0%");
  assert.equal(displayMoney(null), "暂无数据");
  assert.equal(displayMoney([]), "无记录");
});

test("daily ads cost preserves missing days, currencies, and campaign filtering", async () => {
  const rows = [
    {
      reportDate: "2026-01-01",
      campaignId: "123",
      currencyCode: "USD",
      costMicros: 1500000n,
      impressions: 1,
      clicks: 1,
    },
    {
      reportDate: "2026-01-01",
      campaignId: "123",
      currencyCode: "USD",
      costMicros: 500000n,
      impressions: 1,
      clicks: 1,
    },
    {
      reportDate: "2026-01-03",
      campaignId: "456",
      currencyCode: "EUR",
      costMicros: 3000000n,
      impressions: 1,
      clicks: 1,
    },
  ];
  const run = {
    source: "google_ads",
    status: "success",
    coveredDates: ["2026-01-01", "2026-01-02", "2026-01-03"],
  };
  const empty = { groupBy: async () => [] };
  const prisma = {
    marketingSyncRun: {
      findFirst: async () => null,
      findMany: async () => [run],
    },
    user: { findMany: async () => [] },
    generation: empty,
    checkoutReservation: empty,
    legacyCheckout: empty,
    analyticsReport: empty,
    marketingGoogleAdsDaily: {
      findMany: async ({ where }: { where: { campaignId?: string } }) =>
        rows.filter(
          (row) => !where.campaignId || row.campaignId === where.campaignId,
        ),
    },
    marketingGa4SessionDaily: { findMany: async () => [] },
    marketingGa4EventDaily: { findMany: async () => [] },
    marketingStripePaymentDaily: { findMany: async () => [] },
  };
  const load = createSourceLoader({
    "@/lib/prisma": { prisma },
    "./auth.ts": {},
    "./ga4.ts": { fetchGa4RangeUsers: async () => ({ status: "degraded" }) },
  });
  const { getDashboardData } = load<
    typeof import("../lib/admin-data/query.ts")
  >("lib/admin-data/query.ts");
  const options = {
    startDate: "2026-01-01",
    endDate: "2026-01-03",
    excludeTestAccounts: false,
  };
  const filtered = await getDashboardData({ ...options, campaignId: "123" });
  assert.equal(filtered.costCurrency, "USD");
  assert.deepEqual(
    filtered.daily.map((day) => day.cost),
    [2, null, null],
  );
  const mixed = await getDashboardData(options);
  assert.equal(mixed.mixedCostCurrency, true);
  assert.deepEqual(
    mixed.daily.map((day) => day.cost),
    [null, null, null],
  );
});

test("sync status retains the latest success when a later run fails", async () => {
  const finishedAt = new Date("2026-01-01T10:00:00Z");
  const latest = {
    status: "failed",
    errorSummary: "Source sync failed",
    finishedAt: new Date("2026-01-02T10:00:00Z"),
  };
  const calls: unknown[] = [];
  const empty = { groupBy: async () => [] };
  const prisma = {
    marketingSyncRun: {
      findFirst: async (args: {
        where: { status?: string };
        orderBy: unknown;
      }) => {
        calls.push(args);
        return args.where.status === "success" ? { finishedAt } : latest;
      },
      findMany: async () => [],
    },
    user: { findMany: async () => [] },
    generation: empty,
    checkoutReservation: empty,
    legacyCheckout: empty,
    analyticsReport: empty,
    marketingGoogleAdsDaily: { findMany: async () => [] },
    marketingGa4SessionDaily: { findMany: async () => [] },
    marketingGa4EventDaily: { findMany: async () => [] },
    marketingStripePaymentDaily: { findMany: async () => [] },
  };
  const load = createSourceLoader({
    "@/lib/prisma": { prisma },
    "./auth.ts": {},
    "./ga4.ts": { fetchGa4RangeUsers: async () => ({ status: "degraded" }) },
  });
  const result = await load<typeof import("../lib/admin-data/query.ts")>(
    "lib/admin-data/query.ts",
  ).getDashboardData({
    startDate: "2026-01-01",
    endDate: "2026-01-01",
    excludeTestAccounts: false,
  });
  assert.equal(result.sources.google_ads.lastSuccessAt, finishedAt);
  assert.equal(result.sources.google_ads.latestRun?.status, "failed");
  assert.equal(
    result.sources.google_ads.latestRun?.errorSummary,
    "Source sync failed",
  );
  assert.equal(
    calls.filter(
      (call) =>
        (call as { where: { status?: string } }).where.status === "success",
    ).length,
    3,
  );
});

test("V2 query modules return typed tab contracts on empty source data", async () => {
  const empty = { findMany: async () => [], findFirst: async () => null, groupBy: async () => [], count: async () => 0, findUnique: async () => null };
  const prisma = new Proxy({}, { get: () => empty });
  const load = createSourceLoader({
    "@/lib/prisma": { prisma },
    "./auth.ts": { getExcludedAccountFilter: async () => [] },
    "./query-shared.ts": { loadSyncStatus: async () => ({ allHealthy: false, latestCoveredDate: null }), loadSyncedCampaignNameMap: async () => ({}), SUCCESS_GENERATION_STATUS: "success", FAILED_GENERATION_STATUS: "failed", safeRate: (n: number, d: number) => d ? n / d : null, moneyFromMinor: (n: number | bigint) => Number(n) / 100 },
    "./campaigns.ts": { resolveCampaign: (id: string) => ({ campaignId: id, name: null, market: "OTHER", theme: "Other" }) },
    "./dates.ts": { losAngelesDayRangeToUtc: () => ({ startUtc: new Date("2026-01-01T00:00:00Z"), endUtc: new Date("2026-01-02T00:00:00Z") }), enumerateDays: () => ["2026-01-01"], formatLosAngelesDate: () => "2026-01-01", addDaysToDateString: (day: string) => day },
    "./validation.ts": { sanitizeMediaUrl: (url: string) => url },
  });
  const options = { startDate: "2026-01-01", endDate: "2026-01-01", excludeTestAccounts: false };
  const ads = await load<typeof import("../lib/admin-data/query-ads.ts")>("lib/admin-data/query-ads.ts").getAdsData(options);
  const product = await load<typeof import("../lib/admin-data/query-product.ts")>("lib/admin-data/query-product.ts").getProductData(options);
  const revenue = await load<typeof import("../lib/admin-data/query-revenue.ts")>("lib/admin-data/query-revenue.ts").getRevenueData(options);
  const journeys = await load<typeof import("../lib/admin-data/query-journeys.ts")>("lib/admin-data/query-journeys.ts").getJourneyList({ ...options, segment: "all", limit: 10 });
  assert.equal(ads.tab, "ads"); assert.deepEqual(ads.campaigns, []);
  assert.equal(product.tab, "product"); assert.equal(product.cohortFunnel.registered, 0);
  assert.equal(revenue.tab, "revenue"); assert.equal(revenue.kpis.netRevenueUsd, 0);
  assert.deepEqual(journeys.segmentCounts, { all: 0, zero_submit: 0, failed_churn: 0, credits_exhausted: 0, checkout_abandoned: 0, paid: 0 });
});

test("overview V2 output routes its legacy computation through the established compatibility query", async () => {
  const keys = ["impressions", "clicks", "siteUsers", "signups", "creators", "pricingViewUsers", "checkoutUsers", "payers"];
  const legacy = { range: { startDate: "2026-01-01", endDate: "2026-01-01" }, previousRange: { startDate: "2025-12-31", endDate: "2025-12-31" }, sources: {}, campaigns: [], daily: [], funnel: keys.map(key => ({ key, label: key, value: 0, previousValue: 0, status: "ok" })), ga4RangeUsers: { status: "ok", signUpUsers: 0, beginCheckoutUsers: 0 }, business: { imageGenerations: 0, videoGenerations: 0, submittedUsers: 0 }, reconciliation: { revenue: [], refunds: [], sessions: 0 } };
  const load = createSourceLoader({ "./query.ts": { getDashboardData: async () => legacy }, "./alerts.ts": { evaluateDashboardAlerts: () => [] }, "./campaigns.ts": { resolveCampaign: (id: string) => ({ name: id, market: "OTHER", theme: "Other" }) }, "./dates.ts": { enumerateDays: () => ["2026-01-01"], losAngelesDayRangeToUtc: () => ({ startUtc: new Date(0), endUtc: new Date(1) }) }, "./query-shared.ts": { previousPeriodDelta: () => null, safeRate: () => null, FAILED_GENERATION_STATUS: "failed", SUCCESS_GENERATION_STATUS: "success", loadSyncedCampaignNameMap: async () => ({}) }, "@/lib/prisma": { prisma: { generation: { findMany: async () => [] }, marketingStripePaymentDaily: { findMany: async () => [] }, signupBonusDecision: { count: async () => 0 } } }, "./auth.ts": { getExcludedAccountFilter: async () => [] } });
  const result = await load<typeof import("../lib/admin-data/query-overview.ts")>("lib/admin-data/query-overview.ts").getOverviewData({ startDate: "2026-01-01", endDate: "2026-01-01", excludeTestAccounts: false });
  assert.equal(result.tab, "overview"); assert.equal(result.trends.length, 1); assert.deepEqual(result.alerts, []);
});

test("journey detail and both journey API routes enforce privacy and response boundaries", async () => {
  const queryLoad = createSourceLoader({ "@/lib/prisma": { prisma: { user: { findUnique: async () => null } } }, "./auth.ts": { getExcludedAccountFilter: async () => [] } });
  const queries = queryLoad<typeof import("../lib/admin-data/query-journeys.ts")>("lib/admin-data/query-journeys.ts");
  assert.equal(await queries.getUserJourneyDetail("missing-user"), null);
  let authorized = false;
  const dependencies = { "@/lib/admin-data/auth": { requireAdminDataSession: async () => authorized ? { ok: true } : { ok: false, status: 401 } }, "@/lib/admin-data/query-journeys": { getJourneyList: async () => ({ segmentCounts: {}, items: [] }), getUserJourneyDetail: async () => null }, "@/lib/admin-data/validation": { journeyListParameters: () => ({ startDate: "2026-01-01", endDate: "2026-01-01", excludeTestAccounts: true, segment: "all", limit: 25 }) } };
  const listRoute = createSourceLoader(dependencies)<typeof import("../app/api/admin/data/journeys/route.ts")>("app/api/admin/data/journeys/route.ts");
  let response = await listRoute.GET(new Request("https://example.org/api/admin/data/journeys"));
  assert.equal(response.status, 401);
  authorized = true;
  response = await listRoute.GET(new Request("https://example.org/api/admin/data/journeys"));
  assert.equal(response.status, 200); assert.equal(response.headers.get("cache-control"), "private, no-store");
  const detailRoute = createSourceLoader(dependencies)<typeof import("../app/api/admin/data/journeys/[userId]/route.ts")>("app/api/admin/data/journeys/[userId]/route.ts");
  response = await detailRoute.GET(new Request("https://example.org/api/admin/data/journeys/user-1"), { params: Promise.resolve({ userId: "user-1" }) });
  assert.equal(response.status, 404);
  response = await detailRoute.GET(new Request("https://example.org/api/admin/data/journeys/invalid.user"), { params: Promise.resolve({ userId: "invalid.user" }) });
  assert.equal(response.status, 400);
});

test("Stripe analytics sync refuses non-live credentials before touching provider or database", async () => {
  const previous = process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  let calls = 0;
  const load = createSourceLoader({ "@/lib/stripe": { getStripe: () => { calls++; throw new Error("must not initialize"); } }, "@/lib/prisma": { prisma: {} }, "./auth.ts": { getExcludedAccountFilter: async () => [] } });
  const stripe = load<typeof import("../lib/admin-data/stripe.ts")>("lib/admin-data/stripe.ts");
  try { await assert.rejects(stripe.syncStripe({ startDate: "2026-01-01", endDate: "2026-01-01" }), /Stripe sync failed/); assert.equal(calls, 0); }
  finally { if (previous === undefined) delete process.env.STRIPE_SECRET_KEY; else process.env.STRIPE_SECRET_KEY = previous; }
});
