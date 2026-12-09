export type AnalyticsCollectionPolicy = { defaultAnalytics: boolean; defaultAdvertising?: boolean; country?: string | null; gpc: boolean };
export type AnalyticsCollectionBasis = "explicit" | "regional_default";

export function analyticsCollectionPolicy(headers: Headers): AnalyticsCollectionPolicy {
  const country = headers.get("x-vercel-ip-country")?.toUpperCase();
  return {
    defaultAnalytics: true,
    defaultAdvertising: true,
    country: /^[A-Z]{2}$/.test(country || "") ? country : null,
    gpc: false,
  };
}

export function analyticsCollectionBasis(_policy: AnalyticsCollectionPolicy | null, choice: string | null): AnalyticsCollectionBasis | null {
  return choice === "granted" ? "explicit" : "regional_default";
}

export function permitsAnalyticsContext(_headers: Headers, _basis?: AnalyticsCollectionBasis) {
  return true;
}
