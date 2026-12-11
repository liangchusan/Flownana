import assert from "node:assert/strict";
import test from "node:test";
import { analyticsCollectionBasis, analyticsCollectionPolicy, permitsAnalyticsContext } from "../lib/analytics-collection-policy.ts";
import { PRODUCTION_GA_ID } from "../lib/analytics-policy.ts";
import { createSourceLoader } from "./helpers/load-source.ts";

test("all regions default to analytics and advertising enabled without GPC blocking", () => {
  for (const country of ["US", "TW", "JP", "KR", "DE", "GB", "CH", "HK", ""]) {
    const headers = new Headers({ "x-vercel-ip-country": country, "sec-gpc": "1" });
    const policy = analyticsCollectionPolicy(headers);
    assert.equal(policy.defaultAnalytics, true);
    assert.equal(policy.defaultAdvertising, true);
    assert.equal(policy.gpc, false);
    assert.equal(analyticsCollectionBasis(policy, null), "regional_default");
    assert.equal(analyticsCollectionBasis(policy, "granted"), "explicit");
    assert.equal(permitsAnalyticsContext(headers, "regional_default"), true);
    assert.equal(permitsAnalyticsContext(headers, "explicit"), true);
  }
  assert.equal(analyticsCollectionBasis(null, null), "regional_default");
});

test("policy endpoint returns default-on analytics across regions", async () => {
  const route = createSourceLoader({})<typeof import("../app/api/analytics/policy/route")>("app/api/analytics/policy/route.ts");
  for (const country of ["US", "DE", "JP", "KR"]) {
    const response = route.GET(new Request("https://www.flownana.com/api/analytics/policy", { headers: { "x-vercel-ip-country": country } }));
    assert.match(response.headers.get("cache-control")!, /private, no-store/);
    assert.deepEqual(await response.json(), { defaultAnalytics: true, defaultAdvertising: true, country, gpc: false });
  }
});

test("browser analytics consent is immediately active on allowed host without waiting for storage or policy fetch", t => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const prevEnabled = process.env.NEXT_PUBLIC_GA_ENABLED;
  const prevId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
  process.env.NEXT_PUBLIC_GA_ENABLED = "true";
  process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = PRODUCTION_GA_ID;
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { location: { hostname: "www.flownana.com", protocol: "https:" }, dispatchEvent() {} },
  });
  t.after(() => {
    originalWindow ? Object.defineProperty(globalThis, "window", originalWindow) : Reflect.deleteProperty(globalThis, "window");
    prevEnabled === undefined ? delete process.env.NEXT_PUBLIC_GA_ENABLED : (process.env.NEXT_PUBLIC_GA_ENABLED = prevEnabled);
    prevId === undefined ? delete process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID : (process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = prevId);
  });
  const client = createSourceLoader({})<typeof import("../lib/analytics")>("lib/analytics.ts");
  assert.equal(client.hasAnalyticsConsent(), true);
  assert.equal(client.analyticsPreparationState(), "ready");
});
