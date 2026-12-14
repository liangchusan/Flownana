export function displayNumber(value: number | null | undefined) { return value == null ? "暂无数据" : new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 }).format(value); }
export function displayDelta(value: number | null, previous: number | null) {
  if (value == null || previous == null || previous === 0) return "环比暂无数据";
  const delta = (value - previous) / previous * 100;
  return `环比 ${delta > 0 ? "+" : ""}${delta.toFixed(1)}%`;
}
export function displayMoney(rows: { currency: string; amountMinor: string }[] | null) {
  if (rows === null) return "暂无数据";
  if (!rows.length) return "无记录";
  return rows.map(row => `${row.currency.toUpperCase()} ${row.amountMinor} 最小货币单位`).join("、");
}
