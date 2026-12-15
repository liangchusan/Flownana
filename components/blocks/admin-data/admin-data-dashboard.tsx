"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Activity, ChevronDown, Menu, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ADMIN_NAV_ITEMS, AdminSidebar } from "./admin-sidebar";
import { AlertBanner } from "./overview/alert-banner";
import { KpiStrip } from "./overview/kpi-strip";
import { FunnelStepper } from "./overview/funnel-stepper";
import { DailyTrendChart } from "./overview/daily-trend-chart";
import { CampaignMatrix } from "./ads/campaign-matrix";
import { SearchTermTable } from "./ads/search-term-table";
import { LandingPageTable } from "./ads/landing-page-table";
import { DeviceGeoPanel } from "./ads/device-geo-panel";
import { CohortCreditPanel } from "./product/cohort-credit-panel";
import { ModelErrorPanel } from "./product/model-error-panel";
import { RetentionPanel } from "./product/retention-panel";
import { UserJourneyPanel } from "./product/user-journey-panel";
import { RevenueKpis } from "./revenue/revenue-kpis";
import { PlanMixPanel } from "./revenue/plan-mix-panel";
import { CheckoutDiagnostics } from "./revenue/checkout-diagnostics";
import { TransactionsTable } from "./revenue/transactions-table";
import { SyncStatusDrawer } from "./sync-status-drawer";
import type {
  AdminDataTab,
  AdsData,
  DashboardPayload,
  OverviewData,
  ProductData,
  RevenueData,
} from "./types";
import type { DashboardOptions } from "@/lib/admin-data/query";

const cache = new Map<string, unknown>();

type SyncStatusMap = Record<
  string,
  {
    status?: string;
    lastSuccessAt?: string | null;
    lastRunAt?: string | null;
    coveredDates?: string[];
    errorSummary?: string | null;
    warningSummary?: string | null;
    currentRangeCovered?: boolean;
  }
>;

function getStatus(data: DashboardPayload): SyncStatusMap {
  return data.syncStatus as unknown as SyncStatusMap;
}

function campaignOptions(data: DashboardPayload) {
  return data.filters.campaigns ?? [];
}

function diffDaysInclusive(startDate: string, endDate: string): number | null {
  const startMs = Date.parse(`${startDate}T00:00:00Z`);
  const endMs = Date.parse(`${endDate}T00:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
    return null;
  }
  return Math.round((endMs - startMs) / 86_400_000) + 1;
}

export function AdminDataDashboard({
  initialTab,
  initialOptions,
  initialData,
}: {
  initialTab: AdminDataTab;
  initialOptions: DashboardOptions;
  initialData: DashboardPayload;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<AdminDataTab>(initialTab);
  const [payload, setPayload] = useState<DashboardPayload>(initialData);
  const [start, setStart] = useState(initialOptions.startDate);
  const [end, setEnd] = useState(initialOptions.endDate);
  const [market, setMarket] = useState(initialOptions.market ?? "");
  const [campaign, setCampaign] = useState(initialOptions.campaignId ?? "");
  const [exclude, setExclude] = useState(initialOptions.excludeTestAccounts);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [drawer, setDrawer] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const options = useMemo(
    () => ({
      startDate: start,
      endDate: end,
      market: market || undefined,
      campaignId: campaign || undefined,
      excludeTestAccounts: exclude,
    }),
    [start, end, market, campaign, exclude],
  );

  const urlFor = useCallback(
    (nextTab: AdminDataTab, opts = options) => {
      const p = new URLSearchParams({
        tab: nextTab,
        startDate: opts.startDate,
        endDate: opts.endDate,
        excludeTest: String(opts.excludeTestAccounts),
      });
      if (opts.market) p.set("market", opts.market);
      if (opts.campaignId) p.set("campaignId", opts.campaignId);
      return p;
    },
    [options],
  );

  const keyFor = useCallback(
    (nextTab: AdminDataTab, opts = options) =>
      [
        nextTab,
        opts.startDate,
        opts.endDate,
        opts.market ?? "",
        opts.campaignId ?? "",
        opts.excludeTestAccounts,
      ].join("|"),
    [options],
  );

  const load = useCallback(
    async (nextTab: AdminDataTab, opts = options, replace = true) => {
      const p = urlFor(nextTab, opts);
      const key = keyFor(nextTab, opts);
      if (replace) {
        router.replace(`/admin/data?${p.toString()}`, { scroll: false });
      }
      setTab(nextTab);
      setBusy(true);
      setError("");
      if (cache.has(key)) {
        setPayload(cache.get(key) as DashboardPayload);
        setBusy(false);
        return;
      }
      try {
        const response = await fetch(`/api/admin/data?${p.toString()}`, {
          cache: "no-store",
        });
        if (!response.ok) throw new Error();
        const result = (await response.json()) as DashboardPayload;
        cache.set(key, result);
        setPayload(result);
      } catch {
        setError("数据加载失败，请检查日期范围或登录状态后重试。");
      } finally {
        setBusy(false);
      }
    },
    [keyFor, options, router, urlFor],
  );

  const applyOptions = (patch: Partial<typeof options>) => {
    const next = { ...options, ...patch };
    setStart(next.startDate);
    setEnd(next.endDate);
    setMarket(next.market ?? "");
    setCampaign(next.campaignId ?? "");
    setExclude(next.excludeTestAccounts);
    void load(tab, next);
  };

  const applyPreset = async (days: number) => {
    setBusy(true);
    setError("");
    try {
      const params = new URLSearchParams({
        preset: String(days),
        tab,
        excludeTest: String(exclude),
      });
      if (market) params.set("market", market);
      if (campaign) params.set("campaignId", campaign);

      const response = await fetch(`/api/admin/data?${params.toString()}`, {
        cache: "no-store",
      });
      if (!response.ok) throw new Error();
      const result = (await response.json()) as DashboardPayload;
      const nextRange = result.range;
      const nextOpts = {
        ...options,
        startDate: nextRange.startDate,
        endDate: nextRange.endDate,
      };
      cache.set(keyFor(tab, nextOpts), result);
      setPayload(result);
      setStart(nextRange.startDate);
      setEnd(nextRange.endDate);
      router.replace(`/admin/data?${urlFor(tab, nextOpts).toString()}`, {
        scroll: false,
      });
    } catch {
      setError("数据加载失败，请重试。");
    } finally {
      setBusy(false);
    }
  };

  const onDrillDown = (
    targetTab: AdminDataTab,
    patch?: { campaignId?: string; market?: string; segment?: string },
  ) => {
    const next = {
      ...options,
      market: patch?.market ?? options.market,
      campaignId: patch?.campaignId ?? options.campaignId,
    };
    setMarket(next.market ?? "");
    setCampaign(next.campaignId ?? "");
    void load(targetTab, next);
  };

  const sync = async (days?: number) => {
    setBusy(true);
    setError("");
    try {
      const body = days ? { days } : { startDate: start, endDate: end };
      const response = await fetch("/api/admin/data/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error();
      cache.clear();
      await load(tab, options, false);
    } catch {
      setError("同步失败，请查看数据源状态后重试。");
      setBusy(false);
    }
  };

  const statuses = getStatus(payload);
  const statusItems = Object.values(statuses).filter(
    (x) => x && typeof x === "object",
  );
  const healthy =
    statusItems.length >= 3 && statusItems.every((x) => x.status === "success");
  const campaigns = campaignOptions(payload);
  const activeNav = ADMIN_NAV_ITEMS.find((item) => item.id === tab);
  const activePreset = diffDaysInclusive(start, end);

  return (
    <div className="min-h-screen w-full bg-background lg:flex">
      <AdminSidebar
        activeTab={tab}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        healthy={healthy}
        onSelectTab={(nextTab) => void load(nextTab)}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onOpenSyncDrawer={() => setDrawer(true)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur">
          <div className="mx-auto w-full max-w-screen-2xl space-y-3 px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="打开导航菜单"
                  onClick={() => setMobileMenuOpen(true)}
                  className="shrink-0 lg:hidden"
                >
                  <Menu className="h-5 w-5" />
                </Button>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                    <h1 className="truncate text-lg font-semibold tracking-tight text-foreground sm:text-xl">
                      {activeNav?.label ?? "Flownana 内部决策后台"}
                    </h1>
                    <span className="text-xs text-muted-foreground">
                      洛杉矶时区 · {start} 至 {end} · 对比前一等长周期
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setDrawer(true)}
                  className="h-9 gap-2"
                >
                  <Activity
                    className={`h-4 w-4 ${
                      healthy ? "text-success" : "text-warning"
                    }`}
                  />
                  <span className="hidden sm:inline">
                    ● {healthy ? "四源正常" : "同步异常"}
                  </span>
                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={busy}
                  aria-label="刷新数据"
                  onClick={() => {
                    cache.delete(keyFor(tab));
                    void load(tab, options, false);
                  }}
                  className="h-9 w-9"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${busy ? "animate-spin" : ""}`}
                  />
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="快捷时间范围"
                className="inline-flex items-center rounded-ui border border-border bg-surface-soft p-0.5"
              >
                {(
                  [
                    [7, "近 7 天"],
                    [14, "近 14 天"],
                    [30, "近 30 天"],
                  ] as const
                ).map(([days, label]) => {
                  const selected = activePreset === days;
                  return (
                    <button
                      key={days}
                      type="button"
                      disabled={busy}
                      onClick={() => void applyPreset(days)}
                      className={`h-8 rounded-ui px-2.5 text-xs font-medium transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${
                        selected
                          ? "bg-background text-foreground shadow-soft"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="date"
                  aria-label="开始日期"
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                  className="h-9 rounded-ui border border-input bg-background px-2.5 text-xs text-foreground transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <span className="text-xs text-muted-foreground">至</span>
                <input
                  type="date"
                  aria-label="结束日期"
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                  className="h-9 rounded-ui border border-input bg-background px-2.5 text-xs text-foreground transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => applyOptions({})}
                  disabled={busy}
                  className="h-9 px-3 text-xs"
                >
                  应用
                </Button>
              </div>

              <select
                aria-label="筛选市场"
                value={market}
                onChange={(e) =>
                  applyOptions({ market: e.target.value || undefined })
                }
                className="h-9 rounded-ui border border-input bg-background px-2.5 text-xs text-foreground transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">全部市场</option>
                {(["TW", "JP", "US", "KR", "other"] as const).map((x) => (
                  <option key={x} value={x}>
                    {x === "other" ? "其他市场" : x}
                  </option>
                ))}
              </select>

              <select
                aria-label="筛选广告系列"
                value={campaign}
                onChange={(e) =>
                  applyOptions({ campaignId: e.target.value || undefined })
                }
                className="h-9 max-w-48 rounded-ui border border-input bg-background px-2.5 text-xs text-foreground transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">全部系列</option>
                {campaigns.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name || x.id}
                  </option>
                ))}
              </select>

              <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-ui border border-border bg-surface-soft px-3 text-xs text-text-secondary transition-all duration-300 hover:bg-surface-strong/60 hover:text-foreground">
                <input
                  type="checkbox"
                  checked={exclude}
                  onChange={(e) =>
                    applyOptions({ excludeTestAccounts: e.target.checked })
                  }
                  className="h-3.5 w-3.5 rounded border-input"
                />
                <span>排除测试账号</span>
              </label>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-screen-2xl flex-1 space-y-5 px-4 py-5 sm:px-6 lg:px-8">
          {error && (
            <div
              role="alert"
              className="rounded-ui border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
            >
              {error}
            </div>
          )}

          {busy && (
            <p className="text-xs text-muted-foreground">正在加载数据…</p>
          )}

          {tab === "overview" && payload.tab === "overview" && (
            <div className="space-y-4">
              <AlertBanner
                alerts={payload.alerts}
                onDrillDown={onDrillDown}
              />
              <KpiStrip data={payload as OverviewData} />
              <FunnelStepper data={payload} />
              <DailyTrendChart data={payload} />
            </div>
          )}

          {tab === "ads" && payload.tab === "ads" && (
            <div className="space-y-4">
              <CampaignMatrix
                data={payload as AdsData}
                onDrillDown={onDrillDown}
              />
              <div className="grid min-w-0 gap-4 xl:grid-cols-2">
                <SearchTermTable data={payload} />
                <LandingPageTable data={payload} />
              </div>
              <DeviceGeoPanel data={payload} />
            </div>
          )}

          {tab === "product" && payload.tab === "product" && (
            <div className="space-y-4">
              <CohortCreditPanel data={payload as ProductData} />
              <div className="grid min-w-0 gap-4 xl:grid-cols-2">
                <ModelErrorPanel data={payload} />
                <RetentionPanel data={payload} />
              </div>
              <UserJourneyPanel options={urlFor(tab)} />
            </div>
          )}

          {tab === "revenue" && payload.tab === "revenue" && (
            <div className="space-y-4">
              <RevenueKpis data={payload as RevenueData} />
              <div className="grid min-w-0 gap-4 xl:grid-cols-2">
                <PlanMixPanel data={payload} />
                <CheckoutDiagnostics data={payload} />
              </div>
              <TransactionsTable data={payload} />
            </div>
          )}
        </main>
      </div>

      <SyncStatusDrawer
        open={drawer}
        status={statuses}
        busy={busy}
        onClose={() => setDrawer(false)}
        onSync={sync}
      />
    </div>
  );
}
