# 注册来源对账

Google Ads 的五条已核实系列列在 `lib/signup-campaign.ts`。直达页面可以使用 Google 自动附加的 `gad_campaignid`；设置最终网址后缀时可使用 `utm_source=google&utm_medium=cpc&utm_campaign={campaignid}`。新增系列先核对 Ads 中的正式编号，再更新映射。仅有点击 ID 或参数冲突会留下来源缺口。

独立测试属性使用两个系列，分别在美、台默认允许和日、韩手动允许的浏览器完成注册、提交和出片。核对业务库首次系列、GA4 会话系列与真实发生时间；随后测试同账号换浏览器、拒绝和撤回。付款先在隔离环境核对发票，再以实际客户订单验收 Ads 导入。内部收入分组采用注册来源，Google 报表采用自身归因窗口和模型。

以下模板用于有权限的内部只读连接。五个参数依次为新注册用户的起始时间、注册截止时间、行为观察截止时间（均使用 UTC，左闭右开）、需排除的内部或自付账号 ID 数组，以及环境名。结果中的未知包括无来源、未获准、已撤回和功能启用前的账号。

```sql
PREPARE signup_campaign_funnel(timestamp, timestamp, timestamp, text[], text) AS
WITH cohort AS (
  SELECT u.id, COALESCE(c."campaignId", 'unknown') AS campaign
  FROM "User" u
  LEFT JOIN "SignupCampaign" c ON c."userId" = u.id AND c.environment = $5
  WHERE u."createdAt" >= $1 AND u."createdAt" < $2 AND u.id <> ALL($4)
), attempts AS (
  SELECT DISTINCT g."userId" FROM "Generation" g JOIN cohort u ON u.id = g."userId"
  WHERE g."createdAt" >= $1 AND g."createdAt" < $3
), facts AS (
  SELECT r."userId", bool_or(r.name = 'generation_completed') AS produced,
    count(*) FILTER (WHERE r.name = 'purchase' AND r.params->>'currency' = 'USD') AS invoices,
    sum((r.params->>'value')::numeric) FILTER (WHERE r.name = 'purchase' AND r.params->>'currency' = 'USD') AS revenue
  FROM "AnalyticsReport" r JOIN cohort u ON u.id = r."userId"
  WHERE r.environment = $5 AND r.name IN ('generation_completed','purchase')
    AND r."occurredAt" >= $1 AND r."occurredAt" < $3 GROUP BY r."userId"
)
SELECT u.campaign, count(*) AS signups, count(a."userId") AS submitted_users,
  count(*) FILTER (WHERE f.produced) AS successful_users,
  count(*) FILTER (WHERE f.invoices > 0) AS paying_users,
  coalesce(sum(f.invoices), 0) AS invoices, coalesce(sum(f.revenue), 0) AS purchase_value_usd
FROM cohort u LEFT JOIN attempts a ON a."userId" = u.id LEFT JOIN facts f ON f."userId" = u.id
GROUP BY u.campaign ORDER BY signups DESC;
```

生成完成及购买取服务端业务事实，包含因缺少统计上下文而未发送的记录。购买价值为已核验发票的商品金额，含后续续费时按所选观察期计算；退款及含税实收另与 Stripe 对账。核实 GA4 与 Ads 时，选同一时区、日期和系列编号，用发票号与 GA4 的 transaction_id 对账，等待 Ads 导入完成后再对比该系列转化价值和费用。内部按注册系列汇总的收入与 Google 按转化归因模型分配的收入分别报告。
