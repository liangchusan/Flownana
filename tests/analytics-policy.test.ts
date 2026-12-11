import assert from "node:assert/strict";
import test from "node:test";
import { allowedAnalyticsHost, commerceEvent, measurementIdForEnvironment, PRODUCTION_GA_ID, publicCampaignHref, safeCampaignQuery, safePage, validContext } from "../lib/analytics-policy.ts";
import { createSourceLoader } from "./helpers/load-source.ts";

test("analytics requires the production property, environment and host", () => {
  for (const environment of ["preview", "development", undefined]) {
    assert.equal(measurementIdForEnvironment(environment, PRODUCTION_GA_ID), null);
  }
  assert.equal(measurementIdForEnvironment("production", "G-FIXTURE000"), null);
  assert.equal(measurementIdForEnvironment("production", PRODUCTION_GA_ID), PRODUCTION_GA_ID);
  for (const hostname of ["preview.example.test", "localhost", "127.0.0.1"]) {
    assert.equal(allowedAnalyticsHost(PRODUCTION_GA_ID, hostname), false);
  }
  assert.equal(allowedAnalyticsHost("G-FIXTURE000", "www.flownana.com"), false);
  assert.equal(allowedAnalyticsHost(PRODUCTION_GA_ID, "flownana.com"), true);
  assert.equal(allowedAnalyticsHost(PRODUCTION_GA_ID, "www.flownana.com"), true);
});
test("private paths, query strings, identity, media URLs and titles never survive page sanitization", () => {
  for (const path of ["/agent/private-thread?prompt=secret&token=secret", "/account/billing?session_id=cs_secret", "/private/person@example.com?code=secret"]) {
    const event = safePage(path, "https://www.flownana.com", "https://accounts.google.com/?email=person@example.com");
    assert.doesNotMatch(JSON.stringify(event), /private-thread|secret|person@|email|session_id|prompt/);
    assert.equal(event.page_referrer, "https://accounts.google.com");
  }
  const page = safePage("/?utm_source=google&utm_campaign=us_search&gclid=opaque_click&email=person@example.com", "https://www.flownana.com");
  assert.match(page.page_location, /utm_campaign=us_search/);
  assert.doesNotMatch(page.page_location, /email/);
});
test("public ad destinations retain safe attribution while private and arbitrary parameters stay excluded", () => {
  const campaign = "utm_source=google&utm_medium=cpc&utm_campaign=launch_2026&utm_content=image-ad&utm_term=ai_image&gclid=click-1&gbraid=braid_2&wbraid=braid.3";
  for (const route of ["/", "/image", "/video", "/pricing", "/agent"]) {
    const page = safePage(`${route}?${campaign}&prompt=private&session_id=cs_private&email=private%40example.com#private`, "https://www.flownana.com");
    assert.equal(page.page_location, `https://www.flownana.com${route}?${campaign}`);
    assert.equal(page.page_path, route);
    const unsafe = safePage(`${route}?utm_source=person%40example.com&utm_campaign=${"x".repeat(201)}&gclid=https%3A%2F%2Fprivate.example`, "https://www.flownana.com");
    assert.equal(unsafe.page_location, `https://www.flownana.com${route}`);
  }
  for (const route of ["/agent/private-thread", "/account/billing", "/account/profile", "/assets", "/unknown"]) {
    const page = safePage(`${route}?${campaign}`, "https://www.flownana.com");
    assert.equal(new URL(page.page_location).search, "");
  }
});
test("campaigns retain long IDs and Unicode labels, reject ambiguous/sensitive values and prioritize complete IDs", () => {
  for (const size of [101, 512]) assert.equal(safeCampaignQuery(new URLSearchParams({ gclid: "a".repeat(size) })).query.get("gclid"), "a".repeat(size));
  assert.equal(safeCampaignQuery(new URLSearchParams({ gclid: "a".repeat(513) })).query.has("gclid"), false);
  assert.equal(safeCampaignQuery(new URLSearchParams({ utm_campaign: "日本 夏の広告", utm_term: "AI image" })).query.get("utm_campaign"), "日本 夏の広告");
  for (const value of ["person@example.com", "https://private.test", "secret token", "label\nprivate", "hidden\u200bvalue", "eyJaaaaaa.eyJbbbbbb.signature"])
    assert.equal(safeCampaignQuery(new URLSearchParams({ utm_content: value })).query.size, 0);
  assert.equal(safeCampaignQuery(new URLSearchParams("gclid=one&gclid=two")).query.size, 0);
  assert.equal(safeCampaignQuery(new URLSearchParams("gclid=one&gclid=one")).query.get("gclid"), "one");
  const oversized = safeCampaignQuery(new URLSearchParams({ gclid: "a".repeat(512), utm_campaign: "日".repeat(200), utm_source: "google" }));
  assert.equal(oversized.query.get("gclid"), "a".repeat(512));
  assert.equal(oversized.query.get("utm_source"), "google");
  assert.equal(oversized.query.has("utm_campaign"), false);
  assert.ok(oversized.query.toString().length <= 1500);
  assert.ok(oversized.rejected.budget);
});
test("public navigation carries only sanitized campaigns, keeps target controls and never inherits private/external parameters", () => {
  const source = "https://www.flownana.com/image?utm_source=google&utm_campaign=launch&gclid=click-1&prompt=private&email=private%40example.test#private";
  for (const target of ["/", "/image", "/video", "/agent", "/pricing"]) {
    const url = new URL(publicCampaignHref(target, source), "https://www.flownana.com");
    assert.equal(url.searchParams.get("utm_campaign"), "launch"); assert.equal(url.searchParams.get("gclid"), "click-1");
    assert.doesNotMatch(url.href, /private|prompt|email/);
  }
  assert.match(publicCampaignHref("/?mode=agent", source), /mode=agent/);
  assert.match(publicCampaignHref("/agent?template=fixture", source), /template=fixture/);
  for (const target of ["/assets", "/agent/private", "/account/profile", "https://external.test/image"]) assert.equal(publicCampaignHref(target, source), target);
  assert.equal(publicCampaignHref("/image", "https://www.flownana.com/agent/private?utm_source=private"), "/image");
  assert.equal(publicCampaignHref("/video", "https://www.flownana.com/image?utm_campaign=one&utm_campaign=two&gclid=https://private"), "/video");
});
test("contexts require real GA format, correct property, nonfuture timestamp and lifetime", () => {
  const c = { clientId: "1234.5678", sessionId: 1234, capturedAt: 10000, measurementId: PRODUCTION_GA_ID };
  assert.ok(validContext(c, PRODUCTION_GA_ID, 10001));
  for (const bad of [{ ...c, clientId: "email@example.com" }, { ...c, sessionId: 0 }, { ...c, capturedAt: 10002 }, { ...c, measurementId: "G-FIXTURE000" }]) assert.equal(validContext(bad, PRODUCTION_GA_ID, 10001), null);
  assert.equal(validContext(c, PRODUCTION_GA_ID, 10000 + 72 * 3600000), null);
  assert.deepEqual(validContext({ ...c, email: "private@example.test" }, PRODUCTION_GA_ID, 10001), c);
});
test("ecommerce units are dollars, price/item/value match and invalid amounts are rejected", () => {
  assert.deepEqual(commerceEvent("starter_monthly", 1600, "usd"), { currency: "USD", value: 16, items: [{ item_id: "starter_monthly", item_name: "starter monthly", price: 16, quantity: 1 }] });
  assert.equal(commerceEvent("unknown", 1600, "USD"), null);
  assert.equal(commerceEvent("starter_monthly", -1, "USD"), null);
  assert.equal(commerceEvent("starter_monthly", 16.2, "USD"), null);
  assert.equal(commerceEvent("starter_monthly", 1600, "JPY"), null);
});

test("browser checkout requires a real Stripe URL and reports once per Checkout", t => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const storage = new Map<string, string>();
  const emitted: unknown[][] = [];
  Object.defineProperty(globalThis, "window", { configurable: true, value: {
    location: { hostname: "www.flownana.com", href: "https://www.flownana.com/pricing", origin: "https://www.flownana.com" },
    localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) },
    gtag: (...args: unknown[]) => emitted.push(args),
    dispatchEvent() {},
  } });
  Object.defineProperty(globalThis, "document", { configurable: true, value: { referrer: "" } });
  const oldEnabled = process.env.NEXT_PUBLIC_GA_ENABLED, oldId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
  process.env.NEXT_PUBLIC_GA_ENABLED = "true"; process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = PRODUCTION_GA_ID;
  t.after(() => {
    originalWindow ? Object.defineProperty(globalThis, "window", originalWindow) : Reflect.deleteProperty(globalThis, "window");
    originalDocument ? Object.defineProperty(globalThis, "document", originalDocument) : Reflect.deleteProperty(globalThis, "document");
    oldEnabled === undefined ? delete process.env.NEXT_PUBLIC_GA_ENABLED : process.env.NEXT_PUBLIC_GA_ENABLED = oldEnabled;
    oldId === undefined ? delete process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID : process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = oldId;
  });
  const load = createSourceLoader({});
  const client = load<typeof import("../lib/analytics")>("lib/analytics.ts");
  const checkout = { id: "cs_fixture", url: "https://checkout.stripe.com/c/pay/cs_fixture", event: commerceEvent("pro_yearly", 12345, "USD")! };
  for (const bad of [{ ...checkout, url: undefined }, { ...checkout, event: undefined }, { ...checkout, url: "/account/billing" },
    { ...checkout, url: "https://checkout.stripe.com.evil.test/pay" }, { ...checkout, url: "http://checkout.stripe.com/pay" }]) assert.equal(client.trackCheckout(bad), false);
  assert.equal(client.trackCheckout(checkout), true); assert.equal(client.trackCheckout(checkout), false);
  // A new module/browser lifecycle must still respect persisted Checkout deduplication.
  assert.equal(createSourceLoader({})<typeof import("../lib/analytics")>("lib/analytics.ts").trackCheckout(checkout), false);
  assert.equal(emitted.length, 1); assert.equal(emitted[0][1], "begin_checkout");
  assert.equal((emitted[0][2] as any).value, 123.45);
  assert.equal(client.trackEvent("purchase" as any, {}), false); assert.equal(emitted.length, 1);
});

test("Google tag initialization uses the SDK command object and configures one consented property", t => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const effects: Array<() => unknown> = [];
  const browser = { location: { hostname: "www.flownana.com", href: "https://www.flownana.com/", origin: "https://www.flownana.com" },
    addEventListener() {}, removeEventListener() {}, setInterval() { return 1; }, clearInterval() {}, dataLayer: [] as unknown[], gtag: undefined as any };
  Object.defineProperty(globalThis, "window", { configurable: true, value: browser });
  Object.defineProperty(globalThis, "document", { configurable: true, value: { referrer: "" } });
  t.after(() => {
    originalWindow ? Object.defineProperty(globalThis, "window", originalWindow) : Reflect.deleteProperty(globalThis, "window");
    originalDocument ? Object.defineProperty(globalThis, "document", originalDocument) : Reflect.deleteProperty(globalThis, "document");
  });
  const source = createSourceLoader({
    react: { useLayoutEffect() {}, useEffect: (work: () => unknown) => effects.push(work), useRef: () => ({ current: null }), useState: () => [false, () => {}] },
    "next-auth/react": { useSession: () => ({ data: null }) }, "next/navigation": { useSearchParams: () => new URLSearchParams(), usePathname: () => "/" },
    "@/lib/analytics": { GA_ENABLED: true, GA_MEASUREMENT_ID: PRODUCTION_GA_ID, hasAnalyticsConsent: () => true, setTagDisabled() {}, syncAnalyticsBrowserBlock() {}, captureSignupCampaign: async () => true, captureAnalyticsContext: async () => null, trackPageView: () => true },
  });
  source<any>("components/analytics/analytics-events.tsx").AnalyticsEvents({ measurementAllowed: true });
  effects[0]();
  assert.equal(browser.dataLayer.length, 3);
  for (const command of browser.dataLayer) assert.equal(Object.prototype.toString.call(command), "[object Arguments]");
  const consent = browser.dataLayer[0] as IArguments;
  assert.equal(consent[0], "consent"); assert.equal(consent[1], "default");
  assert.deepEqual(consent[2], { analytics_storage: "granted", ad_storage: "granted", ad_user_data: "granted", ad_personalization: "granted" });
  const config = browser.dataLayer[2] as IArguments;
  assert.equal(config[0], "config"); assert.equal(config[1], PRODUCTION_GA_ID);
  assert.equal(config[2].send_page_view, false); assert.equal(config[2].debug_mode, undefined);
  effects[0](); assert.equal(browser.dataLayer.length, 4);
  assert.equal((browser.dataLayer[3] as IArguments)[0], "consent");
});

test("context capture confirms the SDK identifiers after initial session startup", async t => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const previousEnabled = process.env.NEXT_PUBLIC_GA_ENABLED, previousId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
  let clientReads = 0;
  const browser = {
    dispatchEvent() {},
    location: { hostname: "www.flownana.com" },
    localStorage: { getItem: (key: string) => key === "flownana_analytics_consent" ? "granted" : null },
    gtag: (command: string, _id: string, key: string, callback: (value: unknown) => void) => {
      assert.equal(command, "get");
      callback(key === "session_id" ? 1791160000 : ++clientReads === 1 ? "111.1791160000" : "222.1791160000");
    },
  };
  Object.defineProperty(globalThis, "window", { configurable: true, value: browser });
  Object.assign(process.env, { NEXT_PUBLIC_GA_ENABLED: "true", NEXT_PUBLIC_GA_MEASUREMENT_ID: PRODUCTION_GA_ID });
  t.after(() => {
    originalWindow ? Object.defineProperty(globalThis, "window", originalWindow) : Reflect.deleteProperty(globalThis, "window");
    previousEnabled === undefined ? delete process.env.NEXT_PUBLIC_GA_ENABLED : process.env.NEXT_PUBLIC_GA_ENABLED = previousEnabled;
    previousId === undefined ? delete process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID : process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = previousId;
  });
  const client = createSourceLoader({})<typeof import("../lib/analytics")>("lib/analytics.ts");
  client.configureAnalyticsCollection({ defaultAnalytics: false, gpc: false });
  const context = await client.captureAnalyticsContext();
  assert.equal(context?.clientId, "222.1791160000");
  assert.equal(context?.sessionId, 1791160000); assert.equal(clientReads, 2);
});

test("syncAnalyticsBrowserBlock clears legacy analytics block cookies", t => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const previousEnabled = process.env.NEXT_PUBLIC_GA_ENABLED, previousId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
  const cookies = new Map<string, string>([["flownana_analytics_blocked", "1"]]);
  Object.defineProperty(globalThis, "window", { configurable: true, value: {
    location: { hostname: "www.flownana.com", protocol: "https:", href: "https://www.flownana.com/", origin: "https://www.flownana.com" },
    dispatchEvent() {},
  } });
  Object.defineProperty(globalThis, "document", { configurable: true, value: {
    referrer: "",
    get cookie() { return [...cookies].map(([k, v]) => `${k}=${v}`).join("; "); },
    set cookie(value: string) {
      const [pair] = value.split(";");
      const [k, v] = pair.split("=");
      if (value.includes("Max-Age=0")) cookies.delete(k); else cookies.set(k, v);
    },
  } });
  Object.assign(process.env, { NEXT_PUBLIC_GA_ENABLED: "true", NEXT_PUBLIC_GA_MEASUREMENT_ID: PRODUCTION_GA_ID });
  t.after(() => {
    originalWindow ? Object.defineProperty(globalThis, "window", originalWindow) : Reflect.deleteProperty(globalThis, "window");
    originalDocument ? Object.defineProperty(globalThis, "document", originalDocument) : Reflect.deleteProperty(globalThis, "document");
    previousEnabled === undefined ? delete process.env.NEXT_PUBLIC_GA_ENABLED : process.env.NEXT_PUBLIC_GA_ENABLED = previousEnabled;
    previousId === undefined ? delete process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID : process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = previousId;
  });
  const client = createSourceLoader({})<typeof import("../lib/analytics")>("lib/analytics.ts");
  client.syncAnalyticsBrowserBlock();
  assert.equal(cookies.has("flownana_analytics_blocked"), false);
  assert.equal(client.hasAnalyticsConsent(), true);
});

test("pricing counts real visibility once, not rerenders, cycle changes, failed or hidden opening", t => {
  let intersect: (entries: unknown[]) => void = () => {};
  const timers: Array<() => void> = [], effects: Array<() => (() => void)> = [], events: unknown[] = [];
  const reported = { current: false };
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window"), originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const target = {};
  Object.defineProperty(globalThis, "window", { configurable: true, value: { setInterval: (fn: () => void) => { timers.push(fn); return 1; }, clearInterval() {} } });
  const doc = { visibilityState: "visible", addEventListener() {}, removeEventListener() {} };
  Object.defineProperty(globalThis, "document", { configurable: true, value: doc });
  t.after(() => { originalWindow ? Object.defineProperty(globalThis, "window", originalWindow) : Reflect.deleteProperty(globalThis, "window"); originalDocument ? Object.defineProperty(globalThis, "document", originalDocument) : Reflect.deleteProperty(globalThis, "document"); });
  const originalObserver = Object.getOwnPropertyDescriptor(globalThis, "IntersectionObserver");
  Object.defineProperty(globalThis, "IntersectionObserver", { configurable: true, value: class { constructor(fn: any) { intersect = fn; } observe(el: any) { assert.equal(el, target); } disconnect() {} } });
  t.after(() => originalObserver ? Object.defineProperty(globalThis, "IntersectionObserver", originalObserver) : Reflect.deleteProperty(globalThis, "IntersectionObserver"));
  const load = createSourceLoader({ react: { useRef: () => ({ current: { nextElementSibling: target } }), useEffect: (fn: any) => effects.push(fn) },
    "@/lib/analytics": { trackEvent: (name: string, params: unknown) => { events.push({ name, params }); return true; } } });
  const Exposure = load<any>("components/analytics/pricing-exposure.tsx").PricingExposure;
  Exposure({ billing: "yearly", reported }); effects[0]();
  assert.equal(events.length, 0); intersect([{ isIntersecting: false }]); assert.equal(events.length, 0);
  doc.visibilityState = "hidden"; intersect([{ isIntersecting: true }]); assert.equal(events.length, 0);
  doc.visibilityState = "visible"; timers[0](); assert.equal(events.length, 1);
  intersect([{ isIntersecting: true }]); timers[0](); assert.equal(events.length, 1);
  Exposure({ billing: "monthly", reported }); effects[1](); intersect([{ isIntersecting: true }]); assert.equal(events.length, 1);
  Exposure({ billing: "monthly", reported: { current: false } }); effects[2](); intersect([{ isIntersecting: true }]); assert.equal(events.length, 2);
});
