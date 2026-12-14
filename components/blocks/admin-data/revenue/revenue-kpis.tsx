import type { RevenueData } from "../types";
import { Metric } from "../shared";
import { formatNumber, formatUsd } from "../format";
export function RevenueKpis({data}:{data:RevenueData}) { const k=data.kpis; return <div className="grid grid-cols-2 gap-3 xl:grid-cols-6"><Metric label="总实收" value={formatUsd(k.grossRevenueUsd)}/><Metric label="退款" value={formatUsd(k.refundAmountUsd)} note={`${(k.refundRate==null?0:k.refundRate*100).toFixed(1)}%`} /><Metric label="净实收" value={formatUsd(k.netRevenueUsd)}/><Metric label="活跃订阅 & 估算 MRR" value={formatNumber(k.activeSubscriptions)} note={formatUsd(k.estimatedMrrUsd)}/><Metric label="待到期取消" value={formatNumber(k.cancelAtPeriodEndCount)}/><Metric label="ARPPU" value={formatUsd(k.arppuUsd)}/></div>; }
