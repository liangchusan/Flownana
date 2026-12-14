import { prisma } from "@/lib/prisma";
import { enumerateDays, lastNCompleteDaysInLA } from "./dates.ts";
import { syncGoogleAds } from "./google-ads.ts";
import { syncGa4 } from "./ga4.ts";
import { syncStripe } from "./stripe.ts";

type Source = "google_ads" | "ga4" | "stripe";
const handlers = { google_ads: syncGoogleAds, ga4: syncGa4, stripe: syncStripe };
export async function syncMarketingData(options: { sources?: Source[]; days?: number; startDate?: string; endDate?: string } = {}) {
  if (!!options.startDate !== !!options.endDate) throw new Error("Both dates are required");
  const range = options.startDate && options.endDate ? { startDate: options.startDate, endDate: options.endDate } : lastNCompleteDaysInLA(options.days ?? 7);
  enumerateDays(range.startDate, range.endDate);
  const sources = [...new Set(options.sources ?? ["google_ads", "ga4", "stripe"] as Source[])];
  if (sources.some(source => !Object.hasOwn(handlers, source))) throw new Error("Invalid source");
  const results = await Promise.all(sources.map(async source => {
    const run = await prisma.marketingSyncRun.create({ data: { source, status: "running", windowStart: range.startDate, windowEnd: range.endDate } });
    try {
      let result: { rowCount: number; coveredDates: string[]; warnings?: string[] } | undefined;
      for (let attempt = 0; attempt < 2; attempt++) {
        try { result = await handlers[source](range); break; } catch { if (attempt === 1) throw new Error("Source sync failed"); }
      }
      if (!result) throw new Error("Source sync failed");
      const errorSummary = result.warnings?.length ? result.warnings.join("; ").slice(0, 500) : null;
      await prisma.marketingSyncRun.update({ where: { id: run.id }, data: { status: "success", rowCount: result.rowCount, coveredDates: result.coveredDates, errorSummary, finishedAt: new Date() } });
      return { source, status: "success" as const, ...result };
    } catch {
      await prisma.marketingSyncRun.update({ where: { id: run.id }, data: { status: "failed", errorSummary: "Source sync failed", finishedAt: new Date() } });
      return { source, status: "failed" as const, errorSummary: "Source sync failed" };
    }
  }));
  return results;
}
