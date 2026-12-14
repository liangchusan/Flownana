import { enumerateDays, isValidDateString, lastNCompleteDaysInLA } from "./dates.ts";
import { MISSING_CAMPAIGN_ID_KEY, UNATTRIBUTED_CAMPAIGN_KEY } from "./campaigns.ts";

export function dashboardParameters(params: URLSearchParams) {
  const preset = params.get("preset");
  if (preset !== null && preset !== "7" && preset !== "30") throw new Error("Invalid preset");
  const start = params.get("startDate"), end = params.get("endDate");
  if ((start === null) !== (end === null)) throw new Error("Both dates are required");
  const range = start !== null && end !== null ? { startDate: start, endDate: end } : lastNCompleteDaysInLA(preset === "30" ? 30 : 7);
  if (!isValidDateString(range.startDate) || !isValidDateString(range.endDate) || enumerateDays(range.startDate, range.endDate).length > 120) throw new Error("Invalid date range");
  const campaignId = params.get("campaignId") ?? undefined;
  if (campaignId !== undefined && !/^\d+$/.test(campaignId) && ![MISSING_CAMPAIGN_ID_KEY, UNATTRIBUTED_CAMPAIGN_KEY].includes(campaignId)) throw new Error("Invalid campaign");
  const exclude = params.get("excludeTest");
  if (exclude !== null && exclude !== "true" && exclude !== "false") throw new Error("Invalid excludeTest");
  return { ...range, campaignId, excludeTestAccounts: exclude !== "false" };
}

export function syncParameters(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Invalid body");
  const data = input as Record<string, unknown>;
  if (Object.keys(data).some(key => !["sources", "days", "startDate", "endDate"].includes(key))) throw new Error("Invalid field");
  const sources = data.sources;
  if (sources !== undefined && (!Array.isArray(sources) || sources.length === 0 || sources.some(s => typeof s !== "string" || !["google_ads", "ga4", "stripe"].includes(s)))) throw new Error("Invalid sources");
  const days = data.days;
  if (days !== undefined && (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > 30)) throw new Error("Invalid days");
  const { startDate, endDate } = data;
  if ((startDate === undefined) !== (endDate === undefined)) throw new Error("Both dates are required");
  if (startDate !== undefined) {
    if (typeof startDate !== "string" || typeof endDate !== "string" || !isValidDateString(startDate) || !isValidDateString(endDate)) throw new Error("Invalid date range");
    enumerateDays(startDate, endDate);
  }
  return { sources: sources as ("google_ads" | "ga4" | "stripe")[] | undefined, days: days as number | undefined, startDate: startDate as string | undefined, endDate: endDate as string | undefined };
}
