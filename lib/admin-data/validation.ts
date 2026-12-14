import { enumerateDays, isValidDateString, lastNCompleteDaysInLA } from "./dates.ts";
import { MARKETS, MISSING_CAMPAIGN_ID_KEY, UNATTRIBUTED_CAMPAIGN_KEY } from "./campaigns.ts";

export const ADMIN_DATA_TABS = ["overview", "ads", "product", "revenue"] as const;
export const JOURNEY_SEGMENTS = ["all", "zero_submit", "failed_churn", "credits_exhausted", "checkout_abandoned", "paid"] as const;
function dateRange(start: unknown, end: unknown, maxDays: number) {
  if (typeof start !== "string" || typeof end !== "string" || !isValidDateString(start) || !isValidDateString(end)) throw new Error("Invalid date range");
  const count = enumerateDays(start, end).length;
  if (count > maxDays) throw new Error("Date range too long");
  return { startDate: start, endDate: end };
}
export function dashboardParameters(params: URLSearchParams) {
  const tab = params.get("tab") ?? "overview";
  if (!(ADMIN_DATA_TABS as readonly string[]).includes(tab)) throw new Error("Invalid tab");
  const preset = params.get("preset");
  if (preset !== null && !["7", "14", "30"].includes(preset)) throw new Error("Invalid preset");
  const start = params.get("startDate"), end = params.get("endDate");
  if ((start === null) !== (end === null)) throw new Error("Both dates are required");
  const range = start !== null ? dateRange(start, end, 120) : lastNCompleteDaysInLA(preset ? Number(preset) : 7);
  if (start !== null) enumerateDays(range.startDate, range.endDate);
  const market = params.get("market") ?? undefined;
  if (market && !(MARKETS as readonly string[]).includes(market)) throw new Error("Invalid market");
  const campaignId = params.get("campaignId") ?? undefined;
  if (campaignId && !/^\d+$/.test(campaignId) && ![MISSING_CAMPAIGN_ID_KEY, UNATTRIBUTED_CAMPAIGN_KEY].includes(campaignId)) throw new Error("Invalid campaign");
  const exclude = params.get("excludeTest");
  if (exclude !== null && exclude !== "true" && exclude !== "false") throw new Error("Invalid excludeTest");
  return { ...range, tab: tab as typeof ADMIN_DATA_TABS[number], preset: (preset ?? "7") as "7" | "14" | "30", market, campaignId, excludeTestAccounts: exclude !== "false" };
}
export function journeyListParameters(params: URLSearchParams) {
  const start = params.get("startDate"), end = params.get("endDate");
  if ((start === null) !== (end === null)) throw new Error("Both dates are required");
  const range = start !== null ? dateRange(start, end, 120) : lastNCompleteDaysInLA(7);
  const market = params.get("market") ?? undefined;
  if (market && !(MARKETS as readonly string[]).includes(market)) throw new Error("Invalid market");
  const campaignId = params.get("campaignId") ?? undefined;
  if (campaignId && !/^\d+$/.test(campaignId) && ![MISSING_CAMPAIGN_ID_KEY, UNATTRIBUTED_CAMPAIGN_KEY].includes(campaignId)) throw new Error("Invalid campaign");
  const segment = params.get("segment") ?? "all", rawLimit = params.get("limit") ?? "25", limit = Number(rawLimit);
  if (!(JOURNEY_SEGMENTS as readonly string[]).includes(segment)) throw new Error("Invalid segment");
  if (!/^\d+$/.test(rawLimit) || !Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error("Invalid limit");
  const exclude = params.get("excludeTest");
  if (exclude !== null && exclude !== "true" && exclude !== "false") throw new Error("Invalid excludeTest");
  return { ...range, market, campaignId, excludeTestAccounts: exclude !== "false", segment: segment as typeof JOURNEY_SEGMENTS[number], limit };
}
export function sanitizeMediaUrl(url: string): string | null {
  try { const parsed = new URL(url); return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : null; } catch { return null; }
}
export function syncParameters(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Invalid body");
  const data = input as Record<string, unknown>;
  if (Object.keys(data).some(key => !["sources", "days", "startDate", "endDate"].includes(key))) throw new Error("Invalid field");
  const sources = data.sources;
  if (sources !== undefined && (!Array.isArray(sources) || sources.length === 0 || sources.some(s => typeof s !== "string" || !["google_ads", "ga4", "stripe"].includes(s)))) throw new Error("Invalid sources");
  const days = data.days;
  if (days !== undefined && (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > 35)) throw new Error("Invalid days");
  const { startDate, endDate } = data;
  if ((startDate === undefined) !== (endDate === undefined)) throw new Error("Both dates are required");
  if (startDate !== undefined) dateRange(startDate, endDate, 35);
  return { sources: sources as ("google_ads" | "ga4" | "stripe")[] | undefined, days: days as number | undefined, startDate: startDate as string | undefined, endDate: endDate as string | undefined };
}
