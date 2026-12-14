import type { getOverviewData } from "@/lib/admin-data/query-overview";
import type { getAdsData } from "@/lib/admin-data/query-ads";
import type { getProductData } from "@/lib/admin-data/query-product";
import type { getRevenueData } from "@/lib/admin-data/query-revenue";
import type { getJourneyList, getUserJourneyDetail } from "@/lib/admin-data/query-journeys";
import type { getDashboardData } from "@/lib/admin-data/query";

export type DashboardData = Awaited<ReturnType<typeof getDashboardData>>;
export type AdminDataTab = "overview" | "ads" | "product" | "revenue";
export type JourneySegment = "all" | "zero_submit" | "failed_churn" | "credits_exhausted" | "checkout_abandoned" | "paid";
export type DashboardAlert = { id: string; severity: "critical" | "warning" | "info"; title: string; description: string; metricLabel: string; targetTab: AdminDataTab; filterPatch?: { campaignId?: string; market?: string; segment?: string } };
export type OverviewData = Awaited<ReturnType<typeof getOverviewData>>;
export type AdsData = Awaited<ReturnType<typeof getAdsData>>;
export type ProductData = Awaited<ReturnType<typeof getProductData>>;
export type RevenueData = Awaited<ReturnType<typeof getRevenueData>>;
export type DashboardPayload = OverviewData | AdsData | ProductData | RevenueData;
export type JourneyListData = Awaited<ReturnType<typeof getJourneyList>>;
export type UserJourneyDetail = NonNullable<Awaited<ReturnType<typeof getUserJourneyDetail>>>;
