import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { enumerateDays } from "./dates.ts";
import { exchangeGoogleRefreshToken } from "./google-auth.ts";

type AdsRow = { campaign?: { id?: string; name?: string }; segments?: { date?: string; device?: string; searchTermMatchType?: string }; searchTermView?: { searchTerm?: string }; metrics?: { impressions?: string; clicks?: string; costMicros?: string; conversions?: number; allConversions?: number }; customer?: { currencyCode?: string } };
async function syncGoogleAdsInternal({ startDate, endDate }: { startDate: string; endDate: string }) {
  const dates = enumerateDays(startDate, endDate);
  const { GOOGLE_ADS_CLIENT_ID: client, GOOGLE_ADS_CLIENT_SECRET: secret, GOOGLE_ADS_REFRESH_TOKEN: refresh, GOOGLE_ADS_CUSTOMER_ID: customer, GOOGLE_ADS_DEVELOPER_TOKEN: developer } = process.env;
  if (!client || !secret || !refresh || !customer || !developer) throw new Error("Google Ads is unconfigured");
  const version = process.env.GOOGLE_ADS_API_VERSION || "v26";
  if (!/^v\d+$/.test(version) || !/^\d[\d-]*$/.test(customer)) throw new Error("Invalid Google Ads configuration");
  const token = await exchangeGoogleRefreshToken(client, secret, refresh), accountId = customer.replace(/-/g, "");
  const headers: Record<string, string> = { authorization: `Bearer ${token}`, "developer-token": developer, "content-type": "application/json" };
  if (process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID) headers["login-customer-id"] = process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID.replace(/-/g, "");
  const base = `FROM campaign WHERE segments.date BETWEEN '${startDate}' AND '${endDate}'`;
  const queries = {
    campaign: `SELECT campaign.id, campaign.name, segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.all_conversions, customer.currency_code ${base}`,
    device: `SELECT campaign.id, segments.date, segments.device, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, customer.currency_code ${base}`,
    search: `SELECT campaign.id, campaign.name, segments.date, search_term_view.search_term, segments.search_term_match_type, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, customer.currency_code FROM search_term_view WHERE segments.date BETWEEN '${startDate}' AND '${endDate}' AND metrics.impressions > 0`,
  };
  async function fetchRows(query: string): Promise<AdsRow[]> {
    const response = await fetch(`https://googleads.googleapis.com/${version}/customers/${accountId}/googleAds:searchStream`, { method: "POST", headers, body: JSON.stringify({ query }) });
    if (!response.ok) throw new Error("Google Ads request failed");
    const payload: unknown = await response.json();
    if (!Array.isArray(payload)) throw new Error("Invalid Google Ads response");
    return payload.flatMap((batch: { results?: AdsRow[] }) => batch.results ?? []);
  }
  const [primary, deviceResult, searchResult] = await Promise.allSettled([fetchRows(queries.campaign), fetchRows(queries.device), fetchRows(queries.search)]);
  if (primary.status === "rejected") throw new Error("Google Ads campaign query failed");
  const warnings: string[] = [];
  if (deviceResult.status === "rejected") warnings.push("Google Ads device breakdown unavailable");
  if (searchResult.status === "rejected") warnings.push("Google Ads search term breakdown unavailable");
  const syncedAt = new Date();
  function validate(row: AdsRow) { if (!row.campaign?.id || !row.segments?.date || !dates.includes(row.segments.date) || !row.customer?.currencyCode) throw new Error("Invalid Google Ads row"); }
  const campaignRows = primary.value.map(row => { validate(row); return { accountId, reportDate: row.segments!.date!, campaignId: row.campaign!.id!, campaignName: row.campaign!.name ?? "", impressions: Number(row.metrics?.impressions ?? 0), clicks: Number(row.metrics?.clicks ?? 0), costMicros: BigInt(row.metrics?.costMicros ?? 0), conversions: Number(row.metrics?.conversions ?? 0), allConversions: Number(row.metrics?.allConversions ?? 0), currencyCode: row.customer!.currencyCode!, syncedAt }; });
  const deviceRows = deviceResult.status === "fulfilled" ? deviceResult.value.map(row => { validate(row); const raw = row.segments?.device?.toUpperCase(); const device = raw === "MOBILE" || raw === "DESKTOP" || raw === "TABLET" ? raw : "OTHER"; return { accountId, reportDate: row.segments!.date!, campaignId: row.campaign!.id!, device, impressions: Number(row.metrics?.impressions ?? 0), clicks: Number(row.metrics?.clicks ?? 0), costMicros: BigInt(row.metrics?.costMicros ?? 0), conversions: Number(row.metrics?.conversions ?? 0), currencyCode: row.customer!.currencyCode!, syncedAt }; }) : [];
  const searchMap = new Map<string, { accountId: string; reportDate: string; campaignId: string; campaignName: string; searchTermHash: string; searchTerm: string; matchType: string; impressions: number; clicks: number; costMicros: bigint; conversions: number; currencyCode: string; syncedAt: Date }>();
  if (searchResult.status === "fulfilled") for (const row of searchResult.value) { validate(row); const term = (row.searchTermView?.searchTerm ?? "").trim().toLowerCase().replace(/\s+/g, " "); const searchTermHash = createHash("sha256").update(term).digest("hex"), matchType = row.segments?.searchTermMatchType ?? "UNKNOWN"; const key = JSON.stringify([row.segments!.date, row.campaign!.id, searchTermHash, matchType]); let aggregate = searchMap.get(key); if (!aggregate) { aggregate = { accountId, reportDate: row.segments!.date!, campaignId: row.campaign!.id!, campaignName: row.campaign!.name ?? "", searchTermHash, searchTerm: row.searchTermView?.searchTerm ?? "", matchType, impressions: 0, clicks: 0, costMicros: 0n, conversions: 0, currencyCode: row.customer!.currencyCode!, syncedAt }; searchMap.set(key, aggregate); } aggregate.impressions += Number(row.metrics?.impressions ?? 0); aggregate.clicks += Number(row.metrics?.clicks ?? 0); aggregate.costMicros += BigInt(row.metrics?.costMicros ?? 0); aggregate.conversions += Number(row.metrics?.conversions ?? 0); }
  await prisma.$transaction(async tx => {
    const where = { accountId, reportDate: { gte: startDate, lte: endDate } };
    await tx.marketingGoogleAdsDaily.deleteMany({ where });
    if (campaignRows.length) await tx.marketingGoogleAdsDaily.createMany({ data: campaignRows });
    if (deviceResult.status === "fulfilled") { await tx.marketingGoogleAdsDeviceDaily.deleteMany({ where }); if (deviceRows.length) await tx.marketingGoogleAdsDeviceDaily.createMany({ data: deviceRows }); }
    if (searchResult.status === "fulfilled") { await tx.marketingGoogleAdsSearchTermDaily.deleteMany({ where }); if (searchMap.size) await tx.marketingGoogleAdsSearchTermDaily.createMany({ data: [...searchMap.values()] }); }
  });
  return { rowCount: campaignRows.length + deviceRows.length + searchMap.size, coveredDates: dates, warnings: warnings.length ? warnings : undefined };
}
export async function syncGoogleAds(range: { startDate: string; endDate: string }) { try { return await syncGoogleAdsInternal(range); } catch { throw new Error("Google Ads sync failed"); } }
