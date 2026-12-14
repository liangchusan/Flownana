import { prisma } from "@/lib/prisma";
import { enumerateDays } from "./dates.ts";
import { exchangeGoogleRefreshToken } from "./google-auth.ts";

async function syncGoogleAdsInternal({ startDate, endDate }: { startDate: string; endDate: string }) {
  const dates = enumerateDays(startDate, endDate);
  const { GOOGLE_ADS_CLIENT_ID: client, GOOGLE_ADS_CLIENT_SECRET: secret, GOOGLE_ADS_REFRESH_TOKEN: refresh, GOOGLE_ADS_CUSTOMER_ID: customer, GOOGLE_ADS_DEVELOPER_TOKEN: developer } = process.env;
  if (!client || !secret || !refresh || !customer || !developer) throw new Error("Google Ads is unconfigured");
  const version = process.env.GOOGLE_ADS_API_VERSION || "v26";
  if (!/^v\d+$/.test(version) || !/^\d[\d-]*$/.test(customer)) throw new Error("Invalid Google Ads configuration");
  const token = await exchangeGoogleRefreshToken(client, secret, refresh);
  const headers: Record<string, string> = { authorization: `Bearer ${token}`, "developer-token": developer, "content-type": "application/json" };
  if (process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID) headers["login-customer-id"] = process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID.replace(/-/g, "");
  const query = `SELECT campaign.id, campaign.name, segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, customer.currency_code FROM campaign WHERE segments.date BETWEEN '${startDate}' AND '${endDate}'`;
  let payload: unknown;
  try {
    const response = await fetch(`https://googleads.googleapis.com/${version}/customers/${customer.replace(/-/g, "")}/googleAds:searchStream`, { method: "POST", headers, body: JSON.stringify({ query }) });
    if (!response.ok) throw new Error();
    payload = await response.json();
  } catch { throw new Error("Google Ads request failed"); }
  if (!Array.isArray(payload)) throw new Error("Invalid Google Ads response");
  const syncedAt = new Date();
  const rows = payload.flatMap((batch: { results?: Array<{ campaign?: { id?: string; name?: string }; segments?: { date?: string }; metrics?: { impressions?: string; clicks?: string; costMicros?: string }; customer?: { currencyCode?: string } }> }) => {
    if (batch.results !== undefined && !Array.isArray(batch.results)) throw new Error("Invalid Google Ads response");
    return (batch.results ?? []).map(row => {
      if (!row.campaign?.id || !row.segments?.date || !dates.includes(row.segments.date) || !row.customer?.currencyCode) throw new Error("Invalid Google Ads row");
      return { accountId: customer.replace(/-/g, ""), reportDate: row.segments.date, campaignId: row.campaign.id, campaignName: row.campaign.name ?? "", impressions: Number(row.metrics?.impressions ?? 0), clicks: Number(row.metrics?.clicks ?? 0), costMicros: BigInt(row.metrics?.costMicros ?? 0), currencyCode: row.customer.currencyCode, syncedAt };
    });
  });
  await prisma.$transaction(async tx => {
    await tx.marketingGoogleAdsDaily.deleteMany({ where: { accountId: customer.replace(/-/g, ""), reportDate: { gte: startDate, lte: endDate } } });
    if (rows.length) await tx.marketingGoogleAdsDaily.createMany({ data: rows });
  });
  return { rowCount: rows.length, coveredDates: dates };
}

export async function syncGoogleAds(range: { startDate: string; endDate: string }) {
  try { return await syncGoogleAdsInternal(range); } catch { throw new Error("Google Ads sync failed"); }
}
