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
export function normalizeLandingPage(raw: string | undefined): string {
  if (!raw || raw === "(not set)") return "(not set)";
  const path = raw.split(/[?#]/, 1)[0].replace(/\/{2,}/g, "/").replace(/\/$/, "") || "/";
  return path.slice(0, 120) || "(not set)";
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
    report(startDate, endDate, dimensions, ["sessions", "activeUsers", "engagedSessions", "userEngagementDuration"]),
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
  const sessionMap = new Map<string, { propertyId: string; reportDate: string; channelGroup: string; campaignKey: string; campaignName: string; coverageStatus: string; syncedAt: Date; sessions: number; activeUsers: number; engagedSessions: number; sessionDurationSec: number }>();
  for (const row of sessions.rows) {
    const { count, eventName: _eventName, ...rest } = parse(row, sessions.partial);
    void _eventName;
    const key = JSON.stringify([rest.reportDate, rest.channelGroup, rest.campaignKey]);
    const existing = sessionMap.get(key);
    if (!existing) {
      sessionMap.set(key, { ...rest, sessions: count, engagedSessions: Number(row.metricValues?.[2]?.value ?? 0), sessionDurationSec: Number(row.metricValues?.[3]?.value ?? 0) });
    } else {
      existing.sessions += count;
      existing.activeUsers += rest.activeUsers;
      existing.engagedSessions += Number(row.metricValues?.[2]?.value ?? 0); existing.sessionDurationSec += Number(row.metricValues?.[3]?.value ?? 0);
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
  const warnings: string[] = [];
  const breakdownRows: Array<{ propertyId: string; reportDate: string; dimensionType: string; dimensionValue: string; channelGroup: string; campaignKey: string; sessions: number; activeUsers: number; engagedSessions: number; sessionDurationSec: number; signUpEvents: number; pricingViewEvents: number; beginCheckoutEvents: number; purchaseEvents: number; coverageStatus: string; syncedAt: Date }> = [];
  const breakdownSpecs = [{ type: "landing_page", dimension: "landingPage" }, { type: "device", dimension: "deviceCategory" }, { type: "country", dimension: "country" }];
  for (const spec of breakdownSpecs) {
    try {
      const [base, eventRowsReport] = await Promise.all([
        report(startDate, endDate, ["date", spec.dimension, "sessionDefaultChannelGroup", "sessionCampaignId"], ["sessions", "activeUsers", "engagedSessions", "userEngagementDuration"]),
        report(startDate, endDate, ["date", spec.dimension, "sessionDefaultChannelGroup", "sessionCampaignId", "eventName"], ["eventCount"], ["sign_up", "pricing_view", "begin_checkout", "purchase"]),
      ]);
      const aggregate = new Map<string, (typeof breakdownRows)[number]>();
      for (const row of base.rows) {
        const d = row.dimensionValues?.map(item => item.value) ?? [], m = row.metricValues?.map(item => Number(item.value)) ?? [];
        const date = `${d[0]?.slice(0, 4)}-${d[0]?.slice(4, 6)}-${d[0]?.slice(6, 8)}`;
        if (!dates.includes(date) || d.length < 4) continue;
        const value = spec.type === "landing_page" ? normalizeLandingPage(d[1]) : d[1];
        const campaignKey = ga4CampaignKey(d[2], d[3]), key = JSON.stringify([date, spec.type, value, d[2], campaignKey]);
        let item = aggregate.get(key);
        if (!item) { item = { propertyId: sessions.property, reportDate: date, dimensionType: spec.type, dimensionValue: value, channelGroup: d[2], campaignKey, sessions: 0, activeUsers: 0, engagedSessions: 0, sessionDurationSec: 0, signUpEvents: 0, pricingViewEvents: 0, beginCheckoutEvents: 0, purchaseEvents: 0, coverageStatus: base.partial || eventRowsReport.partial ? "partial" : "complete", syncedAt }; aggregate.set(key, item); }
        item.sessions += m[0] ?? 0; item.activeUsers += m[1] ?? 0; item.engagedSessions += m[2] ?? 0; item.sessionDurationSec += m[3] ?? 0;
      }
      for (const row of eventRowsReport.rows) {
        const d = row.dimensionValues?.map(item => item.value) ?? [], count = Number(row.metricValues?.[0]?.value ?? 0), date = `${d[0]?.slice(0, 4)}-${d[0]?.slice(4, 6)}-${d[0]?.slice(6, 8)}`;
        if (!dates.includes(date) || d.length < 5) continue;
        const value = spec.type === "landing_page" ? normalizeLandingPage(d[1]) : d[1], campaignKey = ga4CampaignKey(d[2], d[3]), key = JSON.stringify([date, spec.type, value, d[2], campaignKey]), item = aggregate.get(key);
        if (item) { if (d[4] === "sign_up") item.signUpEvents += count; if (d[4] === "pricing_view") item.pricingViewEvents += count; if (d[4] === "begin_checkout") item.beginCheckoutEvents += count; if (d[4] === "purchase") item.purchaseEvents += count; }
      }
      breakdownRows.push(...aggregate.values());
    } catch { warnings.push(`GA4 ${spec.type} breakdown unavailable`); }
  }
  await prisma.$transaction(async tx => {
    const where = { propertyId: sessions.property, reportDate: { gte: startDate, lte: endDate } };
    await tx.marketingGa4SessionDaily.deleteMany({ where }); await tx.marketingGa4EventDaily.deleteMany({ where });
    if (sessionRows.length) await tx.marketingGa4SessionDaily.createMany({ data: sessionRows });
    if (eventRows.length) await tx.marketingGa4EventDaily.createMany({ data: eventRows });
    await tx.marketingGa4BreakdownDaily.deleteMany({ where: { propertyId: sessions.property, reportDate: { gte: startDate, lte: endDate } } });
    if (breakdownRows.length) await tx.marketingGa4BreakdownDaily.createMany({ data: breakdownRows });
  });
  return { rowCount: sessionRows.length + eventRows.length + breakdownRows.length, coveredDates: dates, warnings: warnings.length ? warnings : undefined };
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
