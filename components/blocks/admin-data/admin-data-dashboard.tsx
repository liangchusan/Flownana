"use client";
import { useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FunnelOverview } from "./funnel-overview";
import { DailyTrendChart } from "./daily-trend-chart";
import { CampaignTable } from "./campaign-table";
import type { DashboardData } from "./types";

const sourceLabels: Record<string, string> = {
  google_ads: "Google Ads",
  ga4: "GA4",
  stripe: "Stripe",
};
export function AdminDataDashboard({
  initialData,
}: {
  initialData: DashboardData;
}) {
  const [data, setData] = useState(initialData);
  const [start, setStart] = useState(initialData.range.startDate),
    [end, setEnd] = useState(initialData.range.endDate);
  const [campaign, setCampaign] = useState(""),
    [exclude, setExclude] = useState(initialData.excludeTestAccounts);
  const [options, setOptions] = useState(initialData.campaigns);
  const [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  const requestId = useRef(0);
  async function load(params: URLSearchParams) {
    const id = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/data?${params}`, {
        cache: "no-store",
      });
      if (!response.ok) throw new Error();
      const result: DashboardData = await response.json();
      if (id !== requestId.current) return;
      setData(result);
      setStart(result.range.startDate);
      setEnd(result.range.endDate);
      if (!result.campaignId) setOptions(result.campaigns);
    } catch {
      if (id === requestId.current)
        setError("数据加载失败，请检查日期范围或登录状态后重试。");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }
  function params(nextCampaign = campaign, nextExclude = exclude) {
    const p = new URLSearchParams({
      startDate: start,
      endDate: end,
      excludeTest: String(nextExclude),
    });
    if (nextCampaign) p.set("campaignId", nextCampaign);
    return p;
  }
  function preset(days: string) {
    const p = new URLSearchParams({
      preset: days,
      excludeTest: String(exclude),
    });
    if (campaign) p.set("campaignId", campaign);
    void load(p);
  }
  async function sync() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/data/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days: 7 }),
      });
      if (!response.ok) {
        await load(params());
        setError("部分或全部数据源同步失败，请查看来源状态。");
        return;
      }
      await load(params());
    } catch {
      setError("同步请求失败，请重试。");
      setLoading(false);
    }
  }
  return (
    <main className="mx-auto w-full max-w-screen-2xl space-y-6 px-4 py-6 sm:px-6">
      <header className="space-y-2">
        <p className="text-sm font-medium text-muted-foreground">
          FL / 内部数据
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">
          获客与付费看板
        </h1>
        <p className="text-sm text-muted-foreground">
          洛杉矶时间 · 完整日 · 对比前一等长周期
        </p>
      </header>
      <Card className="space-y-5 p-4 sm:p-5">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={loading}
              onClick={() => preset("7")}
            >
              7天
            </Button>
            <Button
              variant="outline"
              disabled={loading}
              onClick={() => preset("30")}
            >
              30天
            </Button>
          </div>
          <label className="min-w-0 flex-1 text-xs font-medium sm:flex-none">
            开始日期
            <Input
              type="date"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label className="min-w-0 flex-1 text-xs font-medium sm:flex-none">
            结束日期
            <Input
              type="date"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
          <Button
            variant="outline"
            disabled={loading}
            onClick={() => void load(params())}
          >
            应用日期
          </Button>
          <label className="w-full text-xs font-medium sm:w-auto">
            广告系列
            <select
              value={campaign}
              onChange={(e) => {
                setCampaign(e.target.value);
                void load(params(e.target.value));
              }}
              disabled={loading}
              className="mt-1 block h-10 w-full max-w-full rounded-ui border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">全部系列</option>
              {options.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.id === "__unattributed__"
                    ? "未归因"
                    : row.id === "__missing_campaign_id__"
                      ? "缺少系列 ID"
                      : row.name || row.id}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-h-10 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={exclude}
              disabled={loading}
              onChange={(e) => {
                setExclude(e.target.checked);
                void load(params(campaign, e.target.checked));
              }}
            />
            排除测试账号
          </label>
          <Button disabled={loading} onClick={() => void sync()}>
            <RefreshCw className="mr-2 h-4 w-4" />
            同步近 7 天
          </Button>
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          {Object.entries(data.sources).map(([key, source]) => {
            const run = source.latestRun;
            const success = run?.status === "success";
            return (
              <div
                key={key}
                className="rounded-ui border border-border bg-surface-soft p-3 text-xs"
              >
                <p className="font-semibold">
                  {sourceLabels[key]} ·{" "}
                  {run ? (success ? "正常" : "异常 / 降级") : "尚未同步"}
                </p>
                <p className="mt-1">
                  最近成功：
                  {source.lastSuccessAt
                    ? new Date(source.lastSuccessAt).toLocaleString("zh-CN", {
                        timeZone: "America/Los_Angeles",
                      })
                    : "暂无"}
                </p>
                <p>
                  最近一次{run?.status === "failed" ? "失败" : "运行"}：
                  {run
                    ? `${run.finishedAt ? new Date(run.finishedAt).toLocaleString("zh-CN", { timeZone: "America/Los_Angeles" }) : "进行中"} · ${run.status}${run.errorSummary ? ` · ${run.errorSummary}` : ""}`
                    : "暂无"}
                </p>
                <p>
                  最近运行覆盖日期：
                  {run?.coveredDates?.length
                    ? [...run.coveredDates].sort().join("、")
                    : "暂无数据"}
                </p>
                <p>
                  当前区间：
                  {source.coverage.current ? "已覆盖" : "覆盖不完整 / 降级"}
                </p>
              </div>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          GA4
          注册使用会话归因，业务数据库注册使用首次注册系列归因，两者口径不同。GA4
          和 Google Ads 无法排除测试账号。
        </p>
      </Card>
      {loading && <p role="status">正在加载数据…</p>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <FunnelOverview data={data} />
      <DailyTrendChart data={data} />
      <CampaignTable data={data} />
    </main>
  );
}
