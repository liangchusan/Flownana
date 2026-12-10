import assert from "node:assert/strict";
import test from "node:test";
import { LOCALES, homepageLocale, localizedRoute, localizePath } from "../lib/locales.ts";
import { publicCampaignHref, safePage } from "../lib/analytics-policy.ts";
import { checkoutBillingUrl, checkoutCancelUrl } from "../lib/checkout-return.ts";
import { createSourceLoader } from "./helpers/load-source.ts";
import { createTranslator } from "../lib/locale-format.ts";

const origin = "https://www.flownana.com";

test("homepage prefers a valid manual language over country and falls back to English", () => {
  for (const [country, expected] of [["JP", "ja"], ["KR", "ko"], ["TW", "zh-TW"], ["US", "en"], ["HK", "en"], [null, "en"]]) {
    assert.equal(homepageLocale(undefined, country), expected);
  }
  assert.equal(homepageLocale("en", "JP"), "en");
  assert.equal(homepageLocale("ko", "US"), "ko");
  assert.equal(homepageLocale("zh", "TW"), "zh-TW");
});

test("language changes preserve the current supported route and its URL state", () => {
  assert.equal(localizePath("/ja/video?gclid=test&prompt=abc#pricing", "ko"), "/ko/video?gclid=test&prompt=abc#pricing");
  assert.equal(localizePath("/ko?mode=agent", "en"), "/?mode=agent");
  assert.equal(localizePath("/", "zh-TW"), "/zh-TW");
  assert.equal(localizePath("/assets", "ja"), "/assets");
  for (const path of ["/ja/api/auth", "/ko/agent/private-id", "/zh-TW/ja/video", "/en/video", "//ja/video"]) {
    assert.equal(localizedRoute(path), null);
  }
});

test("Next.js rewrites every explicit locale page to a relative app path", async () => {
  const { default: config } = await import("../next.config.js");
  assert.ok(config.rewrites);
  const rewrites = await config.rewrites();
  assert.ok(!Array.isArray(rewrites) && rewrites.beforeFiles);
  const expected = LOCALES.filter(locale => locale !== "en").flatMap(locale =>
    ["/", "/video", "/image", "/account/billing"].map(path => ({ source: localizePath(path, locale), destination: path }))
  );
  assert.deepEqual(new Map(rewrites.beforeFiles.map(({ source, destination }) => [source, destination])),
    new Map(expected.map(({ source, destination }) => [source, destination])));
});

test("localized campaign URLs preserve click IDs while sanitizing private paths and query", () => {
  assert.equal(publicCampaignHref("/ko/image?prompt=local", `${origin}/ko/video?gclid=qa_123&utm_source=test&prompt=private`),
    "/ko/image?prompt=local&utm_source=test&gclid=qa_123");
  assert.equal(safePage("/zh-TW/video?gclid=qa_123&session_id=private", origin).page_location,
    `${origin}/zh-TW/video?gclid=qa_123`);
  assert.equal(safePage("/ja/account/billing?gclid=qa_123&session_id=private", origin).page_location,
    `${origin}/ja/account/billing`);
  assert.equal(safePage("/ko/agent/private-id?gclid=qa_123", origin).page_location, `${origin}/other`);
});

test("checkout returns to the originating language without accepting foreign URLs or session IDs", () => {
  const source = "/ja/video?gclid=qa_123&session_id=old";
  assert.equal(checkoutBillingUrl(origin, source), `${origin}/ja/account/billing`);
  assert.equal(checkoutCancelUrl(origin, source), `${origin}/ja/video?gclid=qa_123#pricing`);
  assert.equal(checkoutBillingUrl(origin, "//elsewhere.example/ja/video"), `${origin}/account/billing`);
  assert.equal(checkoutBillingUrl(origin, "/video"), `${origin}/account/billing`);
});

test("all translations retain equivalent interpolation fields", () => {
  const load = createSourceLoader({});
  const fields = (value: string) => [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
  for (const code of ["ja", "ko", "zh-TW"]) {
    const messages = load<Record<string, string>>(`lib/messages/${code}.json`);
    for (const [key, value] of Object.entries(messages)) assert.deepEqual(fields(value), fields(key), `${code}: ${key}`);
  }
});

test("locale dictionaries load per locale and createTranslator interpolates safely", () => {
  const load = createSourceLoader({});
  const { getLocaleDictionary } = load<typeof import("../lib/locale-messages.ts")>("lib/locale-messages.ts");
  assert.equal(getLocaleDictionary("en"), undefined);
  for (const code of ["ja", "ko", "zh-TW"] as const) {
    const dict = getLocaleDictionary(code);
    assert.ok(dict && typeof dict.Billing === "string");
  }
  assert.equal(createTranslator(undefined)("Billing"), "Billing");
  assert.equal(createTranslator({ Billing: "請求" })("Billing"), "請求");
  assert.equal(createTranslator({ Hi: "こんにちは {name}" })("Hi", { name: "Leo" }), "こんにちは Leo");
});

test("next.config.js configures immutable caching for fonts and template covers", async () => {
  const { default: config } = await import("../next.config.js");
  assert.ok(config.headers);
  const rules = await config.headers();
  const bySource = new Map(rules.map((r) => [r.source, r.headers]));
  assert.equal(
    bySource.get("/fonts/:path*")?.find((h) => h.key === "Cache-Control")?.value,
    "public, max-age=31536000, immutable"
  );
  assert.equal(
    bySource.get("/templates/covers/:path*")?.find((h) => h.key === "Cache-Control")?.value,
    "public, max-age=31536000, immutable"
  );
  assert.ok(
    bySource.get("/brand/:path*")?.find((h) => h.key === "Cache-Control")?.value.includes("max-age=86400")
  );
});
