import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { isolatedTestDatabase } from "./helpers/test-database.ts";
import { createSourceLoader } from "./helpers/load-source.ts";
import { ACCOUNT_SCOPE_HEADER, getAccountScope } from "../lib/account-scope.ts";
import { PRODUCTION_GA_ID } from "../lib/analytics-policy.ts";

const databaseUrl = process.env.FLOWNANA_TEST_DATABASE_URL;
function barrier() {
  let release!: () => void;
  const promise = new Promise<void>(resolve => { release = resolve; });
  return { promise, release };
}

test("scan fixes: entitlement admission and acknowledged consent withdrawal", { skip: !databaseUrl }, async t => {
  const db = isolatedTestDatabase(databaseUrl!);
  t.after(() => db.$disconnect());
  Object.assign(process.env, { VERCEL_ENV: "production", NEXT_PUBLIC_GA_ENABLED: "false",
    NEXT_PUBLIC_GA_MEASUREMENT_ID: PRODUCTION_GA_ID, NEXTAUTH_SECRET: "isolated_scan_fix_fixture",
    GA_API_SECRET: "isolated_transport_fixture" });
  const json = (value: unknown, init?: ResponseInit) => {
    const response = Response.json(value, init) as Response & { cookies: object };
    response.cookies = { delete() {}, set() {} };
    return response;
  };
  async function fixture() {
    const id = `scan_fix_${randomUUID()}`;
    const user = await db.user.create({ data: { id, email: `${id}@example.test` } });
    const account = { id, accountCreatedAt: user.createdAt.toISOString() };
    const batch = await db.creditBatch.create({ data: { userId: id, amount: 1000, remaining: 1000,
      expiresAt: new Date(Date.now() + 86400_000), source: "isolated_fixture" } });
    return { user, account, batch, cleanup: () => db.user.delete({ where: { id } }) };
  }

  await t.test("direct requests enforce current plan before debit or Provider dispatch", async t => {
    let calls = 0;
    t.mock.method(console, "error", () => {});
    t.mock.method(globalThis, "fetch", async () => {
      calls++;
      return Response.json({ code: 200, data: { taskId: `fixture_${randomUUID()}` } });
    });
    for (const [plan, active, model, allowed, expectedCredits] of [
      [null, true, "geminiomni12_720_4", true, 7],
      [null, true, "geminiomni12_1080_4", false, 8],
      ["starter", true, "geminiomni12_1080_4", false, 8],
      ["pro", true, "geminiomni12_1080_4", true, 8],
      ["max", true, "geminiomni12_1080_4", true, 8],
      ["pro", false, "geminiomni12_1080_4", false, 8],
      ["max", true, "geminiomni12_4k_4", false, 18],
    ] as const) {
      const f = await fixture();
      try {
        if (plan) await db.subscription.create({ data: { userId: f.user.id, stripeSubscriptionId: `sub_${f.user.id}`,
          stripePriceId: "price_1UM5q4RohkvhKuAJ8Ie0xeqr", planType: plan, billingCycle: "monthly", status: "active",
          currentPeriodStart: new Date(Date.now() - 86400_000), currentPeriodEnd: new Date(Date.now() + (active ? 1 : -1) * 3600_000) } });
        const load = createSourceLoader({ "@/lib/prisma": { prisma: db }, "@/lib/auth-options": { authOptions: {} },
          "next-auth": { getServerSession: async () => ({ user: f.account }) },
          "next/server": { NextResponse: { json } }, "@/lib/kie": { getKieApiKey: () => "isolated_fixture" } });
        const api = load<typeof import("../app/api/veo/generate/route")>("app/api/veo/generate/route.ts");
        const before = calls;
        const url = "http://localhost/api/veo/generate";
        const request = Object.assign(new Request(url, { method: "POST", headers: { "Content-Type": "application/json",
          [ACCOUNT_SCOPE_HEADER]: getAccountScope(f.account)! }, body: JSON.stringify({ prompt: "A scenic coast", modelOptionId: model, aspectRatio: "16:9" }) }), { nextUrl: new URL(url) });
        const response = await api.POST(request as NextRequest);
        assert.equal(response.status, allowed ? 200 : 403, `${plan ?? "free"}/${active}/${model}`);
        assert.equal(calls - before, allowed ? 1 : 0);
        assert.equal(await db.generation.count({ where: { userId: f.user.id } }), allowed ? 1 : 0);
        assert.equal((await db.creditBatch.findUniqueOrThrow({ where: { id: f.batch.id } })).remaining, allowed ? 1000 - expectedCredits : 1000);
        if (!allowed) assert.equal((await response.json()).errorCode, "resolution_not_allowed");
      } finally { await f.cleanup(); }
    }
  });

  process.env.NEXT_PUBLIC_GA_ENABLED = "true";
  async function analyticsFixture(name: "sign_up" | "purchase" | "generation_completed", authenticated: boolean, pauseClaim = false, enhanced = false) {
    const f = await fixture();
    const claimed = barrier(), resume = barrier();
    const reportsDb = new Proxy(db, { get(target, key) {
      if (key === "analyticsReport") return new Proxy(target.analyticsReport, { get(model, method) {
        if (method === "updateMany") return async (args: Parameters<typeof db.analyticsReport.updateMany>[0]) => {
          const result = await model.updateMany(args);
          if (pauseClaim && args?.data?.status === "sending" && result.count) { claimed.release(); await resume.promise; }
          return result;
        };
        const value = Reflect.get(model, method);
        return typeof value === "function" ? value.bind(model) : value;
      } });
      const value = Reflect.get(target, key);
      return typeof value === "function" ? value.bind(target) : value;
    } });
    const load = createSourceLoader({ "@/lib/prisma": { prisma: reportsDb }, "@/lib/auth-options": { authOptions: {} },
      "next-auth": { getServerSession: async () => authenticated ? { user: f.account } : null },
      "next/server": { NextResponse: { json }, after() {} } });
    const reports = load<typeof import("../lib/analytics-server")>("lib/analytics-server.ts");
    const api = load<typeof import("../app/api/analytics/context/route")>("app/api/analytics/context/route.ts");
    const context = { clientId: "111.222", sessionId: 12345, capturedAt: Date.now(), measurementId: PRODUCTION_GA_ID,
      withdrawalToken: randomUUID().replaceAll("-", "").repeat(2) };
    process.env.NEXT_PUBLIC_GA_ENHANCED_CONVERSIONS_ENABLED = String(enhanced);
    let receipt: string | undefined;
    if (enhanced) {
      const ads = load<typeof import("../lib/enhanced-conversions")>("lib/enhanced-conversions.ts");
      const grant = ads.newAdsConsent(f.user.email);
      receipt = ads.adsWithdrawalReceipt(f.user.id, f.account.accountCreatedAt, grant.token);
      await db.analyticsContext.create({ data: { id: ads.adsConsentKey(f.user.id), userId: f.user.id,
        accountCreatedAt: f.user.createdAt, environment: "production", context: grant } });
    }
    await db.$transaction(async tx => {
      await reports.saveAnalyticsContext(tx, f.user, context);
      await reports.queueAnalyticsReport(tx, { userId: f.user.id, key: f.user.id, name, params: {}, context });
    });
    const cookie = `flownana_analytics=${reports.signAnalyticsContext(context)}`;
    const withdraw = () => api.DELETE(new Request("https://www.flownana.com/api/analytics/context", { method: "DELETE",
      headers: { origin: "https://www.flownana.com", cookie, ...(authenticated ? { [ACCOUNT_SCOPE_HEADER]: getAccountScope(f.account)! } : {}) } }));
    const withdrawAdvertising = () => load<typeof import("../app/api/analytics/advertising/route")>("app/api/analytics/advertising/route.ts")
      .DELETE(new Request("https://www.flownana.com/api/analytics/advertising", { method: "DELETE", headers: { origin: "https://www.flownana.com" }, body: JSON.stringify({ receipt }) }));
    return { ...f, reports, withdraw, withdrawAdvertising, claimed, resume };
  }

  await t.test("withdrawal after a claim prevents all basic event transports, including after logout", async () => {
    for (const [name, enhanced] of [["sign_up", false], ["purchase", false], ["generation_completed", false], ["purchase", true]] as const) for (const authenticated of [false, true]) {
      const f = await analyticsFixture(name, authenticated, true, enhanced);
      let calls = 0;
      const pending = f.reports.flushAnalyticsReports(50, (async () => { calls++; return new Response(null, { status: 204 }); }) as typeof fetch);
      try {
        await f.claimed.promise;
        assert.equal((await f.withdraw()).status, 200);
        f.resume.release();
        await pending;
        assert.equal(calls, 0, `${name}/${authenticated}`);
        const row = await db.analyticsReport.findFirstOrThrow({ where: { userId: f.user.id } });
        assert.equal(row.status, "revoked"); assert.equal(row.context, null);
      } finally { f.resume.release(); await pending; await f.cleanup(); }
    }
  });

  await t.test("a worker with a replaced lease cannot send a cached claimed event", async () => {
    const f = await analyticsFixture("generation_completed", false, true);
    let calls = 0;
    const pending = f.reports.flushAnalyticsReports(50, (async () => { calls++; return new Response(null, { status: 204 }); }) as typeof fetch);
    try {
      await f.claimed.promise;
      await db.analyticsReport.updateMany({ where: { userId: f.user.id }, data: { leaseUntil: new Date(Date.now() + 120_000) } });
      f.resume.release(); await pending;
      assert.equal(calls, 0);
    } finally { f.resume.release(); await pending; await f.cleanup(); }
  });

  await t.test("withdrawal acknowledgement waits for a started bounded send, basic and enhanced", async () => {
    for (const enhanced of [false, true]) {
      const f = await analyticsFixture("purchase", true, false, enhanced);
      const started = barrier(), finish = barrier();
      const pending = f.reports.flushAnalyticsReports(50, (async () => { started.release(); await finish.promise; return new Response(null, { status: 204 }); }) as typeof fetch);
      let withdrawal: Promise<Response> | undefined;
      try {
        await started.promise;
        let acknowledged = false;
        withdrawal = f.withdraw().then(response => { acknowledged = true; return response; });
        await new Promise(resolve => setTimeout(resolve, 75));
        assert.equal(acknowledged, false, `enhanced=${enhanced}`);
        finish.release(); await pending;
        assert.equal((await withdrawal).status, 200);
      } finally { finish.release(); await pending; await withdrawal; await f.cleanup(); }
    }
  });

  await t.test("withdrawal can wait beyond the default transaction timeout for a bounded send", async () => {
    for (const mode of ["anonymous", "authenticated", "advertising"] as const) {
      const enhanced = mode === "advertising";
      const f = await analyticsFixture(enhanced ? "purchase" : "generation_completed", mode === "authenticated", false, enhanced);
      const started = barrier();
      const pending = f.reports.flushAnalyticsReports(50, (async () => {
        started.release(); await new Promise(resolve => setTimeout(resolve, 6100));
        return new Response(null, { status: 204 });
      }) as typeof fetch);
      try {
        await started.promise;
        assert.equal((await (enhanced ? f.withdrawAdvertising() : f.withdraw())).status, 200);
        await pending;
      } finally { await pending; await f.cleanup(); }
    }
  });
});
