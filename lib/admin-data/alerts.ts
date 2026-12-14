export type DashboardAlert = { id: string; severity: "critical" | "warning" | "info"; title: string; description: string; metricLabel: string; targetTab: "ads" | "product" | "revenue"; filterPatch?: { campaignId?: string; market?: string; segment?: string } };
export type AlertInput = {
  modelFailureRate?: number; modelSubmissions?: number;
  campaigns?: Array<{ campaignId: string; campaignName?: string; spendUsd: number; signups: number; signupCpa?: number; successCreators: number }>;
  overallMeanCpa?: number; adsConversions?: number; dbSignups?: number;
  clicks?: number; sessions?: number; creditsExhaustedNewUsers?: number; pricingViewRate?: number;
};
export function evaluateDashboardAlerts(input: AlertInput): DashboardAlert[] {
  const alerts: DashboardAlert[] = [];
  if ((input.modelSubmissions ?? 0) >= 5 && (input.modelFailureRate ?? 0) >= 0.15) alerts.push({ id: "model_failure_rate", severity: (input.modelFailureRate ?? 0) >= 0.3 ? "critical" : "warning", title: "模型失败率偏高", description: `失败率 ${(input.modelFailureRate! * 100).toFixed(1)}%`, metricLabel: "Model failure rate", targetTab: "product" });
  for (const campaign of input.campaigns ?? []) {
    if (campaign.spendUsd >= 30 && (campaign.signups === 0 || (campaign.signupCpa !== undefined && campaign.signupCpa > (input.overallMeanCpa ?? Infinity) * 1.8) || (campaign.signups >= 3 && campaign.successCreators === 0))) alerts.push({ id: `campaign_${campaign.campaignId}`, severity: "warning", title: "广告系列花费较高但转化偏弱", description: campaign.campaignName ?? campaign.campaignId, metricLabel: "Campaign spend and signup CPA", targetTab: "ads", filterPatch: { campaignId: campaign.campaignId } });
  }
  const ads = input.adsConversions ?? 0, db = input.dbSignups ?? 0;
  if (Math.max(ads, db) >= 5 && Math.abs(ads - db) / Math.max(ads, db) > 0.25) alerts.push({ id: "conversion_discrepancy", severity: "warning", title: "Ads 与数据库注册数偏差较大", description: `${ads} vs ${db}`, metricLabel: "Ads conversions vs DB signups", targetTab: "ads" });
  if ((input.clicks ?? 0) >= 30 && (input.sessions ?? 0) / (input.clicks ?? 1) < 0.7) alerts.push({ id: "arrival_rate", severity: "warning", title: "点击到 GA4 会话抵达率偏低", description: "低于 70%", metricLabel: "Click to session arrival rate", targetTab: "ads" });
  if ((input.creditsExhaustedNewUsers ?? 0) >= 5 && (input.pricingViewRate ?? 1) < 0.4) alerts.push({ id: "credits_exhausted", severity: "warning", title: "积分耗尽用户较少查看套餐", description: "建议检查免费额度与付费入口", metricLabel: "Credits exhausted pricing view rate", targetTab: "product", filterPatch: { segment: "credits_exhausted" } });
  const rank = { critical: 0, warning: 1, info: 2 };
  return alerts.sort((a, b) => rank[a.severity] - rank[b.severity]).slice(0, 3);
}
