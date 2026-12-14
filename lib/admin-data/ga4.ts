import { prisma } from "@/lib/prisma";
import { enumerateDays } from "./dates.ts";
import { getGa4AccessToken } from "./google-auth.ts";
import { MISSING_CAMPAIGN_ID_KEY, UNATTRIBUTED_CAMPAIGN_KEY } from "./campaigns.ts";

const events = ["sign_up", "generation_completed", "pricing_view", "begin_checkout", "purchase"];
type GaRow = { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] };
type GaResponse = { rows?: GaRow[]; rowCount?: number; metadata?: { subjectToThresholding?: boolean; samplingMetadatas?: unknown[] } };
export function ga4CampaignKey(channel: string, id: string) {
  return !id || id === "(not set)" ? (channel === "Paid Search" ? MISSING_CAMPAIGN_ID_KEY : UNATTRIBUTED_CAMPAIGN_KEY) : id;
}
async function report(startDate: string, endDate: string, dimensions: string[], metrics: string[], event?: string | string[], campaignId?: string) {
  const property = process.env.GA4_PROPERTY_ID;
  if (!property || !/^\d+$/.test(property)) throw new Error("GA4 is unconfigured");
  const token = await getGa4AccessToken();
  const filters = [event && { filter: { fieldName: "eventName", ...(Array.isArray(event) ? { inListFilter: { values: event } } : { stringFilter: { value: event } }) } }, campaignId && { filter: { fieldName: "sessionCampaignId", stringFilter: { value: campaignId } } }].filter(Boolean);
  const rows: GaRow[] = []; let partial = false; let count = 0;
  do {
    const body = { dateRanges: [{ startDate, endDate }], dimensions: dimensions.map(name => ({ name })), metrics: metrics.map(name => ({ name })), limit: "10000", offset: String(rows.length), ...(filters.length ? { dimensionFilter: { andGroup: { expressions: filters } } } : {}) };
    let data: GaResponse;
    try {
      const response = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${property}:runReport`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) });
      if (!response.ok) throw new Error();
      data = await response.json() as GaResponse;
    } catch { throw new Error("GA4 report request failed"); }
    if (!Number.isInteger(data.rowCount ?? 0) || !Array.isArray(data.rows ?? [])) throw new Error("Invalid GA4 response");
    const page = data.rows ?? []; count = data.rowCount ?? 0;
    partial ||= !!data.metadata?.subjectToThresholding || !!data.metadata?.samplingMetadatas?.length;
    rows.push(...page);
    if (rows.length < count && page.length === 0) throw new Error("Incomplete GA4 response");
  } while (rows.length < count);
  return { rows, partial, property };
}
async function syncGa4Internal({ startDate, endDate }: { startDate: string; endDate: string }) {
  const dates = enumerateDays(startDate, endDate);
  const dimensions = ["date", "sessionDefaultChannelGroup", "sessionCampaignId", "sessionCampaignName"];
  const [sessions, eventReport] = await Promise.all([
    report(startDate, endDate, dimensions, ["sessions", "activeUsers"]),
    report(startDate, endDate, [...dimensions, "eventName"], ["eventCount", "activeUsers"], events),
  ]);
  const syncedAt = new Date();
  const parse = (row: GaRow, partial: boolean) => {
    const d = row.dimensionValues?.map(v => v.value) ?? [], m = row.metricValues?.map(v => v.value) ?? [];
    if (!/^\d{8}$/.test(d[0] ?? "") || d.length < 4 || m.length < 2) throw new Error("Invalid GA4 row");
    const reportDate = `${d[0].slice(0,4)}-${d[0].slice(4,6)}-${d[0].slice(6,8)}`;
    if (!dates.includes(reportDate)) throw new Error("Invalid GA4 date");
    return { propertyId: sessions.property, reportDate, channelGroup: d[1], campaignKey: ga4CampaignKey(d[1], d[2]), campaignName: d[3], coverageStatus: partial ? "partial" : "complete", syncedAt, count: Number(m[0]), activeUsers: Number(m[1]), eventName: d[4] };
  };
  const sessionMap = new Map<string, { propertyId: string; reportDate: string; channelGroup: string; campaignKey: string; campaignName: string; coverageStatus: string; syncedAt: Date; sessions: number; activeUsers: number }>();
  for (const row of sessions.rows) {
    const { count, eventName: _eventName, ...rest } = parse(row, sessions.partial);
    void _eventName;
    const key = JSON.stringify([rest.reportDate, rest.channelGroup, rest.campaignKey]);
    const existing = sessionMap.get(key);
    if (!existing) {
      sessionMap.set(key, { ...rest, sessions: count });
    } else {
      existing.sessions += count;
      existing.activeUsers += rest.activeUsers;
      if (existing.campaignName === "(not set)" && rest.campaignName && rest.campaignName !== "(not set)") {
        existing.campaignName = rest.campaignName;
      }
    }
  }
  const sessionRows = [...sessionMap.values()];

  const eventMap = new Map<string, { propertyId: string; reportDate: string; channelGroup: string; campaignKey: string; campaignName: string; eventName: string; coverageStatus: string; syncedAt: Date; eventCount: number; activeUsers: number }>();
  for (const row of eventReport.rows) {
    const { count, eventName, ...rest } = parse(row, eventReport.partial);
    if (!events.includes(eventName)) throw new Error("Invalid GA4 event");
    const key = JSON.stringify([rest.reportDate, rest.channelGroup, rest.campaignKey, eventName]);
    const existing = eventMap.get(key);
    if (!existing) {
      eventMap.set(key, { ...rest, eventName, eventCount: count });
    } else {
      existing.eventCount += count;
      existing.activeUsers += rest.activeUsers;
      if (existing.campaignName === "(not set)" && rest.campaignName && rest.campaignName !== "(not set)") {
        existing.campaignName = rest.campaignName;
      }
    }
  }
  const eventRows = [...eventMap.values()];
  await prisma.$transaction(async tx => {
    const where = { propertyId: sessions.property, reportDate: { gte: startDate, lte: endDate } };
    await tx.marketingGa4SessionDaily.deleteMany({ where }); await tx.marketingGa4EventDaily.deleteMany({ where });
    if (sessionRows.length) await tx.marketingGa4SessionDaily.createMany({ data: sessionRows });
    if (eventRows.length) await tx.marketingGa4EventDaily.createMany({ data: eventRows });
  });
  return { rowCount: sessionRows.length + eventRows.length, coveredDates: dates };
}
const cache = new Map<string, { until: number; value: Ga4RangeUsers }>();
type Ga4RangeUsers = { status: "ok" | "degraded" | "unconfigured"; reason?: string; siteUsers?: number; pricingViewUsers?: number; signUpUsers?: number; generationCompletedUsers?: number; beginCheckoutUsers?: number; purchaseUsers?: number };
export async function fetchGa4RangeUsers({ startDate, endDate, campaignId }: { startDate: string; endDate: string; campaignId?: string }): Promise<Ga4RangeUsers> {
  try {
    enumerateDays(startDate, endDate);
    if (!process.env.GA4_PROPERTY_ID) return { status: "unconfigured", reason: "GA4 is unconfigured" };
    const key = JSON.stringify([process.env.GA4_PROPERTY_ID, startDate, endDate, campaignId]);
    const cached = cache.get(key); if (cached && cached.until > Date.now()) return cached.value;
    const results = await Promise.all([undefined, ...events].map(event => report(startDate, endDate, [], ["activeUsers"], event, campaignId)));
    if (results.some(result => result.partial)) return { status: "degraded", reason: "GA4 report is sampled or thresholded" };
    const [siteUsers, signUpUsers, generationCompletedUsers, pricingViewUsers, beginCheckoutUsers, purchaseUsers] = results.map(result => Number(result.rows[0]?.metricValues?.[0]?.value ?? 0));
    const value: Ga4RangeUsers = { status: "ok", siteUsers, pricingViewUsers, signUpUsers, generationCompletedUsers, beginCheckoutUsers, purchaseUsers };
    cache.set(key, { until: Date.now() + 300_000, value }); return value;
  } catch { return { status: "degraded", reason: "GA4 range report unavailable" }; }
}

export async function syncGa4(range: { startDate: string; endDate: string }) {
  try { return await syncGa4Internal(range); } catch { throw new Error("GA4 sync failed"); }
}
