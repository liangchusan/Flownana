import assert from "node:assert/strict";
import test from "node:test";
import { analyticsPromptDismissed, dismissAnalyticsPrompt, shouldPromptForAnalytics } from "../lib/analytics-preferences.ts";

test("privacy consent prompt is permanently retired across all regions and states", () => {
  for (const defaultAnalytics of [false, true]) {
    for (const choice of [null, "granted", "denied"]) {
      for (const dismissed of [false, true]) {
        assert.equal(shouldPromptForAnalytics({ defaultAnalytics, defaultAdvertising: defaultAnalytics, gpc: false }, choice, dismissed), false);
      }
    }
  }
  assert.equal(analyticsPromptDismissed(), true);
  assert.doesNotThrow(() => dismissAnalyticsPrompt());
});
