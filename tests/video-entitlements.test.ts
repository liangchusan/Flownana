import test from "node:test";
import assert from "node:assert/strict";
import { isVideoResolutionAllowed, maxVideoResolutionForSubscription } from "../lib/video-entitlements.ts";
import { getGenerationErrorDisplay, getGenerationErrorHttpStatus } from "../lib/generation-errors.ts";

test("video entitlements fail closed for unknown resolution, plan, status and expiry", () => {
  const now = Date.now();
  const active = { planType: "pro", status: "active", currentPeriodEnd: new Date(now + 1000) };
  assert.equal(maxVideoResolutionForSubscription(active, now), "1080P");
  assert.equal(maxVideoResolutionForSubscription({ ...active, planType: "max" }, now), "1080P");
  assert.equal(maxVideoResolutionForSubscription({ ...active, planType: "starter" }, now), "720P");
  for (const changed of [null, { ...active, planType: "constructor" }, { ...active, status: "past_due" },
    { ...active, status: "trialing" }, { ...active, currentPeriodEnd: new Date(now) },
    { ...active, currentPeriodEnd: "invalid" }, { ...active, currentPeriodEnd: undefined }]) {
    assert.equal(maxVideoResolutionForSubscription(changed, now), "720P");
  }
  assert.equal(isVideoResolutionAllowed("480P", "720P"), true);
  assert.equal(isVideoResolutionAllowed("1080p", "1080P"), true);
  assert.equal(isVideoResolutionAllowed("1080P", "720P"), false);
  assert.equal(isVideoResolutionAllowed("4K", "1080P"), false);
  for (const value of ["", "Auto", "/", "constructor", "__proto__", "8K"]) {
    assert.equal(isVideoResolutionAllowed(value, "1080P"), false);
    assert.equal(isVideoResolutionAllowed("720P", value), false);
  }
  assert.equal(getGenerationErrorHttpStatus("resolution_not_allowed"), 403);
  assert.match(getGenerationErrorDisplay({ errorCode: "resolution_not_allowed" }).action, /allowed resolution/);
});
