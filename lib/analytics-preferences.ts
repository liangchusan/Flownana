import type { AnalyticsCollectionPolicy } from "./analytics-collection-policy";

export const PRIVACY_SETTINGS_EVENT = "flownana:privacy-settings";

export function analyticsPromptDismissed() {
  return true;
}

export function dismissAnalyticsPrompt() {
  // Privacy consent prompt has been retired; analytics is enabled by default.
}

export function shouldPromptForAnalytics(_policy: AnalyticsCollectionPolicy, _choice: string | null, _dismissed: boolean) {
  return false;
}
