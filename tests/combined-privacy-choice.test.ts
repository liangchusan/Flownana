import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

const root = resolve(import.meta.dirname, "..");

test("privacy consent banner and settings triggers are completely removed from UI and pages", () => {
  assert.equal(existsSync(resolve(root, "components/analytics/analytics-preferences.tsx")), false);
  assert.equal(existsSync(resolve(root, "components/analytics/privacy-settings-trigger.tsx")), false);

  for (const file of [
    "app/layout.tsx",
    "components/blocks/workspace-sidebar.tsx",
    "components/layout/footer.tsx",
    "components/layout/user-menu.tsx",
    "app/privacy-policy/page.tsx",
  ]) {
    const content = readFileSync(resolve(root, file), "utf8");
    assert.doesNotMatch(content, /AnalyticsPreferences|PrivacySettingsTrigger|analytics-preferences|privacy-settings-trigger/);
  }

  const privacyPolicy = readFileSync(resolve(root, "app/privacy-policy/page.tsx"), "utf8");
  assert.match(privacyPolicy, /Analytics and ad measurement are enabled by default/);
});
