import assert from "node:assert/strict";
import test from "node:test";
import { createSourceLoader } from "./helpers/load-source.ts";
import { PRODUCTION_ADS_SIGNUP_SEND_TO, PRODUCTION_GA_ID } from "../lib/analytics-policy.ts";

function setupBrowser(t: test.TestContext, hostname: string) {
  const storage = new Map<string, string>();
  const gtagCalls: unknown[][] = [];
  const prevEnv = {
    NEXT_PUBLIC_GA_MEASUREMENT_ID: process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID,
    NEXT_PUBLIC_GA_ENABLED: process.env.NEXT_PUBLIC_GA_ENABLED,
    NEXT_PUBLIC_GOOGLE_ADS_SIGNUP_SEND_TO: process.env.NEXT_PUBLIC_GOOGLE_ADS_SIGNUP_SEND_TO,
  };
  process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = PRODUCTION_GA_ID;
  process.env.NEXT_PUBLIC_GA_ENABLED = "true";
  delete process.env.NEXT_PUBLIC_GOOGLE_ADS_SIGNUP_SEND_TO;

  const mockWindow = {
    location: { hostname, href: `https://${hostname}/video`, origin: `https://${hostname}`, protocol: "https:" },
    localStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => { storage.set(k, v); },
    },
    gtag: (...args: unknown[]) => { gtagCalls.push(args); },
    dispatchEvent: () => true,
  };
  const mockDocument = { referrer: "", cookie: "" };
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const oldDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "window", { configurable: true, value: mockWindow });
  Object.defineProperty(globalThis, "document", { configurable: true, value: mockDocument });

  t.after(() => {
    if (oldWindow) Object.defineProperty(globalThis, "window", oldWindow);
    else Reflect.deleteProperty(globalThis, "window");
    if (oldDocument) Object.defineProperty(globalThis, "document", oldDocument);
    else Reflect.deleteProperty(globalThis, "document");
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  const analytics = createSourceLoader({})<typeof import("../lib/analytics")>("lib/analytics.ts");
  return { analytics, gtagCalls, storage };
}

test("trackAdsSignUp fires once per new account on production host and deduplicates across reloads", t => {
  const { analytics, gtagCalls, storage } = setupBrowser(t, "www.flownana.com");
  const now = Date.now();
  const createdAt = new Date(now - 15_000).toISOString();

  assert.equal(analytics.trackAdsSignUp("user_new_1:epoch1", createdAt, now), true);
  assert.equal(analytics.trackAdsSignUp("user_new_1:epoch1", createdAt, now + 1000), false);
  assert.equal(gtagCalls.length, 1);
  assert.deepEqual(gtagCalls[0], [
    "event",
    "conversion",
    { send_to: PRODUCTION_ADS_SIGNUP_SEND_TO, transaction_id: "user_new_1:epoch1" },
  ]);
  assert.equal(storage.get("flownana:ads-signup:user_new_1:epoch1"), "1");

  // Simulate full page reload with fresh module instance reading localStorage.
  const reloaded = createSourceLoader({})<typeof import("../lib/analytics")>("lib/analytics.ts");
  assert.equal(reloaded.trackAdsSignUp("user_new_1:epoch1", createdAt, now + 5000), false);
  assert.equal(gtagCalls.length, 1);
});

test("trackAdsSignUp ignores existing accounts, invalid timestamps, and non-production hosts", t => {
  const prod = setupBrowser(t, "www.flownana.com");
  const now = Date.now();
  assert.equal(prod.analytics.trackAdsSignUp("user_old:e1", new Date(now - 10 * 60_000).toISOString(), now), false);
  assert.equal(prod.analytics.trackAdsSignUp("user_bad:e1", "not-a-date", now), false);
  assert.equal(prod.analytics.trackAdsSignUp("", new Date(now - 10_000).toISOString(), now), false);
  assert.equal(prod.gtagCalls.length, 0);

  const local = setupBrowser(t, "localhost");
  assert.equal(local.analytics.trackAdsSignUp("user_local:e1", new Date(now - 10_000).toISOString(), now), false);
  assert.equal(local.gtagCalls.length, 0);
});
