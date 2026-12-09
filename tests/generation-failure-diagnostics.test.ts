import assert from "node:assert/strict";
import test from "node:test";
import { createSourceLoader } from "./helpers/load-source.ts";

test("extractGenerationFailureDiagnostics captures provider status/code, redacts tokens, and truncates long errors", () => {
  const errors = createSourceLoader({})<typeof import("../lib/generation-errors")>("lib/generation-errors.ts");
  const providerErr = new errors.ProviderGenerationError(
    `Bearer secret_kie_token_12345 failed with api_key=sk-abcdefghijklmnop ${"x".repeat(2500)}`,
    402,
    402
  );
  const display = errors.getGenerationErrorDisplay(providerErr, { mediaType: "video", source: "provider" });
  const diag = errors.extractGenerationFailureDiagnostics(providerErr, display);

  assert.equal(diag.errorCode, "provider_unavailable");
  assert.equal(diag.providerHttpStatus, 402);
  assert.equal(diag.providerErrorCode, "402");
  assert.ok(diag.rawError);
  assert.ok(diag.rawError.length <= 2000);
  assert.doesNotMatch(diag.rawError, /secret_kie_token_12345/);
  assert.doesNotMatch(diag.rawError, /sk-abcdefghijklmnop/);
  assert.match(diag.rawError, /Bearer \[REDACTED\]/);
});

test("generationResponse never leaks rawError, providerErrorCode, or providerHttpStatus to end users", async () => {
  const { generationResponse } = createSourceLoader({
    "@/lib/prisma": { prisma: {} },
    "@/lib/analytics-server": {},
    "@/lib/credit-consumption": {},
    "@/lib/media-assets": {},
    "@/lib/video-entitlements": {},
    "@/lib/generation-pricing": { AVAILABLE_VIDEO_MODEL_IDS: new Set(), VIDEO_MODEL_OPTION_MAP: {} },
  })<typeof import("../lib/generation-response")>("lib/generation-response.ts");

  const res = generationResponse({
    id: "gen_1",
    userId: "user_1",
    type: "video",
    status: "failed",
    urls: [],
    inputUrls: [],
    prompt: "Animate photo",
    taskId: null,
    error: "The selected model cannot accept this request right now. Your credits were returned automatically.",
    errorCode: "provider_unavailable",
    providerErrorCode: "402",
    providerHttpStatus: 402,
    rawError: "KIE_INTERNAL_SECRET_DIAGNOSTIC_402",
    modelOptionId: "seedance2mini_480_4",
    parameters: { creditOutcome: "refunded" },
    creditsCost: 3,
    creditConsumption: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  } as any);

  const json = await res.json();
  assert.equal(res.status, 503);
  assert.equal(json.errorCode, "provider_unavailable");
  assert.equal(json.rawError, undefined);
  assert.equal(json.providerErrorCode, undefined);
  assert.equal(json.providerHttpStatus, undefined);
  assert.doesNotMatch(JSON.stringify(json), /KIE_INTERNAL_SECRET_DIAGNOSTIC_402/);
});
