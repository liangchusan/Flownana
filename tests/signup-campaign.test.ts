import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { landingCampaign, readCampaignTouch, CAMPAIGN_COOKIE, CAMPAIGN_RECEIPT, SEARCH_CAMPAIGNS, CAMPAIGN_TTL } from "../lib/signup-campaign.ts";
import { publicCampaignHref, safePage, PRODUCTION_GA_ID } from "../lib/analytics-policy.ts";
import { createSourceLoader } from "./helpers/load-source.ts";
import { isolatedTestDatabase } from "./helpers/test-database.ts";
import { sameRequestOrigin } from "../lib/request-origin.ts";

const tw = "24534842366", jp = "24534838985";
test("a normalized local URL accepts only its actual browser origin, not a forwarded or cross-site origin", () => {
  const call = (host: string, origin: string) => new Request("http://localhost:4387/api/auth/signin/google", {
    headers: { host, origin, "x-forwarded-host": "other.example" },
  });
  assert.ok(sameRequestOrigin(call("127.0.0.1:4387", "http://127.0.0.1:4387")));
  assert.equal(sameRequestOrigin(call("127.0.0.1:4387", "http://localhost:4387")), false);
  assert.equal(sameRequestOrigin(call("localhost:4387", "https://other.example")), false);
  assert.equal(sameRequestOrigin(call("other.example", "https://other.example")), false);
});
test("four locale entry points preserve Google's aggregate tags and map all five verified campaigns", () => {
  for (const path of ["/video", "/ja/video", "/ko/video", "/zh-TW/video"]) {
    for (const [id, name] of Object.entries(SEARCH_CAMPAIGNS)) {
      const auto = new URL(`https://example.test${path}?gad_source=1&gad_campaignid=${id}`);
      assert.equal(landingCampaign(auto), id);
      assert.equal(new URL(safePage(auto.href, auto.origin, "").page_location).searchParams.get("gad_campaignid"), id);
      assert.equal(landingCampaign(new URL(publicCampaignHref("/pricing", auto.href), auto)), id);
      for (const label of [id, name]) {
        assert.equal(landingCampaign(new URL(`?utm_source=google&utm_medium=cpc&utm_campaign=${label}`, auto)), id);
      }
    }
  }
  for (const path of ["/video?gclid=123", "/video?gad_campaignid=999", "/agent/private?gad_campaignid=" + tw,
    "/video?gad_campaignid=" + tw + "&gad_campaignid=" + jp,
    "/video?gad_campaignid=" + tw + "&utm_medium=cpc&utm_source=google&utm_campaign=" + jp,
    "/video?gad_campaignid=" + tw + "&utm_source=other",
    "/video?utm_source=google&utm_medium=cpc&utm_campaign=" + tw + "&gad_campaignid=invalid",
    "/video?utm_source=google&utm_source=other&gad_campaignid=" + tw]) {
    const url = new URL(path, "https://example.test");
    assert.equal(landingCampaign(url), null);
    assert.equal(landingCampaign(new URL(publicCampaignHref("/video", url.href), url)), null);
  }
  assert.equal(safePage("/account?gad_source=1&gad_campaignid=" + tw, "https://example.test").page_location.includes("?"), false);
});
test("a first-touch cookie has a fixed deadline and only recognized fields", () => {
  const now = Date.now();
  const v = { nonce: randomUUID(), at: now, campaignId: tw, basis: "explicit", country: null };
  assert.deepEqual(readCampaignTouch(encodeURIComponent(JSON.stringify({ ...v, gclid: "omit" })), now), v);
  assert.equal(readCampaignTouch(JSON.stringify(v), now + CAMPAIGN_TTL * 1000), null);
  assert.equal(readCampaignTouch(JSON.stringify(v), now - 1), null);
  assert.deepEqual(readCampaignTouch(encodeURIComponent(JSON.stringify({ ...v, basis: "regional_default", country: "JP" })), now), {
    ...v, basis: "regional_default", country: "JP",
  });
  assert.equal(readCampaignTouch(JSON.stringify({ ...v, basis: "unknown", country: "JP" }), now), null);
});

test("browser keeps the first eligible visit, clears on withdrawal, and cannot reuse a consumed visit for a second account", async t => {
  const browser = createSourceLoader({})<typeof import("../lib/signup-campaign-browser")>("lib/signup-campaign-browser.ts");
  let jar = "", writes = 0;
  const location = new URL("https://example.test/ja/video?gad_campaignid=" + jp);
  for (const [key, value] of Object.entries({ window: { location }, navigator: {}, document: {
    get cookie() { return jar; },
    set cookie(raw: string) { writes++; jar = raw.includes("Max-Age=0;") || raw.endsWith("Max-Age=0") ? "" : raw.split(";")[0]; },
  } })) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => { if (old) Object.defineProperty(globalThis, key, old); else Reflect.deleteProperty(globalThis, key); });
  }
  const allow = () => ({ basis: "explicit" as const, country: null });
  await browser.rememberSignupCampaign(() => null);
  assert.equal(writes, 0);
  await browser.rememberSignupCampaign(allow);
  const original = jar;
  assert.equal(readCampaignTouch(jar.split("=")[1])?.campaignId, jp);
  location.search = "?gad_campaignid=" + tw;
  await browser.rememberSignupCampaign(allow);
  assert.equal(jar, original);
  jar = CAMPAIGN_COOKIE + "=used." + jp;
  location.search = "?gad_campaignid=" + jp;
  await browser.rememberSignupCampaign(allow);
  assert.equal(writes, 1);
  location.search = "?gad_campaignid=" + tw;
  await browser.rememberSignupCampaign(allow);
  assert.equal(readCampaignTouch(jar.split("=")[1])?.campaignId, tw);
  browser.clearSignupCampaign();
  assert.equal(jar, "");
});

const dbUrl = process.env.FLOWNANA_TEST_DATABASE_URL;
test("only the approved Google OAuth attempt binds a new account; retry, withdrawal and deletion are isolated", { skip: !dbUrl }, async t => {
  const db = isolatedTestDatabase(dbUrl!);
  const saved = { ...process.env };
  Object.assign(process.env, { NEXT_PUBLIC_GA_ENABLED: "true", NEXT_PUBLIC_GA_MEASUREMENT_ID: PRODUCTION_GA_ID,
    NEXT_PUBLIC_GA_ENHANCED_CONVERSIONS_ENABLED: "true", VERCEL_ENV: "production" });
  const load = createSourceLoader({ "@/lib/prisma": { prisma: db }, "next/server": { after: () => {} } });
  const server = load<typeof import("../lib/signup-campaign-server")>("lib/signup-campaign-server.ts");
  const users = load<typeof import("../lib/user-sync")>("lib/user-sync.ts");
  const prefix = "campaign_fixture_" + randomUUID();
  t.after(async () => {
    await db.user.deleteMany({ where: { id: { startsWith: prefix } } });
    await db.$disconnect();
    for (const k of ["NEXT_PUBLIC_GA_ENABLED","NEXT_PUBLIC_GA_MEASUREMENT_ID","NEXT_PUBLIC_GA_ENHANCED_CONVERSIONS_ENABLED","VERCEL_ENV"]) {
      if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k];
    }
  });
  function visit(id: string, basis = "explicit") {
    const state = randomUUID();
    const value = { campaignId: id, nonce: randomUUID(), at: Date.now(), country: basis === "regional_default" ? "TW" : null, basis };
    return { state, cookie: `${CAMPAIGN_COOKIE}=${encodeURIComponent(JSON.stringify(value))}` };
  }
  async function prepare(v: ReturnType<typeof visit>, country: string, extra = {}) {
    const response = Response.json({ url: "https://accounts.google.com/o/oauth2/v2/auth?state=" + v.state });
    const request = new Request("https://www.flownana.com/api/auth/signin/google", { headers: { cookie: v.cookie, "x-vercel-ip-country": country, ...extra } });
    await server.prepareCampaignLogin(request, response);
    const receipt = response.headers.get("set-cookie")?.split(";")[0];
    if (receipt) v.cookie += "; " + receipt;
    return receipt;
  }
  function signup(v: ReturnType<typeof visit>, name: string, state = v.state, extra = {}) {
    const request = new Request("https://www.flownana.com/api/auth/callback/google?state=" + state,
      { headers: { cookie: v.cookie, "x-vercel-ip-country": "TW", ...extra } });
    return server.runCampaignCallback(request, () => users.upsertAppUser({ id: prefix + name, email: prefix + name + "@example.test" }));
  }
  const a = visit(tw, "regional_default"), b = visit(jp);
  const [access] = await db.$queryRaw<{rls: boolean; anon: boolean; authenticated: boolean; backend: boolean}[]>`
    SELECT relrowsecurity AS rls, has_table_privilege('anon', oid, 'SELECT') AS anon,
      has_table_privilege('authenticated', oid, 'INSERT') AS authenticated,
      has_table_privilege('flownana_app', oid, 'UPDATE') AS backend
    FROM pg_class WHERE oid = '"SignupCampaign"'::regclass`;
  assert.deepEqual(access, {rls: true, anon: false, authenticated: false, backend: true});
  const receipt = await prepare(a, "TW");
  assert.ok(receipt?.startsWith(CAMPAIGN_RECEIPT + "="));
  await prepare(b, "JP");
  await signup(a, "wrongState", b.state);
  await Promise.all([signup(a, "A"), signup(a, "A")]);
  await signup(a, "replayed");
  await signup(b, "A");
  assert.equal(await db.signupCampaign.count({ where: { userId: { startsWith: prefix } } }), 1);
  assert.equal((await db.signupCampaign.findUniqueOrThrow({ where: { userId: prefix + "A" } })).campaignId, tw);
  // A genuinely separate visit and account may have its own first touch.
  const c = visit(jp); await prepare(c, "JP"); await signup(c, "C");
  const completedLogin = Response.json({}, { headers: { "set-cookie": "__Secure-next-auth.session-token=local-fixture; HttpOnly" } });
  await server.finishCampaignLogin(new Request("https://www.flownana.com/api/auth/callback/google?state=" + c.state, { headers: { cookie: c.cookie } }), completedLogin);
  assert.ok(completedLogin.headers.getSetCookie().some(v => v.includes(CAMPAIGN_COOKIE + "=used." + jp)));
  // Exercise the exact operator's query against two acquisition cohorts.
  for (const name of ["A", "C"]) {
    const userId = prefix + name;
    const generation = await db.generation.create({ data: { userId, type: "image", prompt: "fixture", status: "success" } });
    await db.analyticsReport.create({ data: { id: generation.id, userId, name: "generation_completed", params: {}, environment: "production", status: "missing_context", occurredAt: new Date(), nextAttemptAt: new Date() } });
  }
  const sql = readFileSync(new URL("../docs/operations/SIGNUP-CAMPAIGN.md", import.meta.url), "utf8").split("\x60\x60\x60sql\n")[1].split("\n\x60\x60\x60")[0];
  const query = sql.slice(sql.indexOf("WITH cohort"), sql.lastIndexOf(";"));
  const cohorts = await db.$queryRawUnsafe<{ campaign: string; submitted_users: bigint; successful_users: bigint }[]>(query,
    new Date(Date.now() - 3600_000), new Date(Date.now() + 1000), new Date(Date.now() + 1000), [], "production");
  for (const id of [tw, jp]) {
    const row = cohorts.find(r => r.campaign === id);
    assert.equal(row?.submitted_users, 1n); assert.equal(row?.successful_users, 1n);
  }
  const withdraw = (cookie: string) => db.$transaction(tx => server.withdrawSignupCampaign(tx, new Request("http://localhost", { headers: { cookie } })));
  await withdraw(CAMPAIGN_RECEIPT + "=" + "f".repeat(64));
  assert.ok(await db.signupCampaign.findUnique({ where: { userId: prefix + "A" } }));
  await withdraw(receipt!);
  assert.equal(await db.signupCampaign.findUnique({ where: { userId: prefix + "A" } }), null);
  await signup(a, "late");
  assert.equal(await db.signupCampaign.count({ where: { userId: { startsWith: prefix } } }), 1);
  await db.user.delete({ where: { id: prefix + "C" } });
  assert.equal(await db.signupCampaign.findUnique({ where: { userId: prefix + "C" } }), null);
  await withdraw(b.cookie);
});
