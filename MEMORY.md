# Flownana 工程记忆

更新：2026-12-14。本文只维护当前实现、部署、未发布工作和风险。
产品及验收以 [PRODUCT](./docs/PRODUCT.md) 为准，UI 以 [DESIGN](./docs/DESIGN.md) 为准；
目录地图见 [README](./README.md)，历史查阅见 [文档导航](./docs/README.md#历史资料)。

## 域名迁移（2026-12-13）

- flownana.com 权威 DNS 已切换至 bella.ns.cloudflare.com、guss.ns.cloudflare.com，注册局与 Google 公共 DNS 已确认。13 条业务记录均仅 DNS，TTL 自动。保留 Vercel 直连、阿里邮箱及 Google 验证。原阿里云解析未删除（dns23.hichina.com、dns24.hichina.com）。
- 切换后生产冒烟 28 项通过，未实测邮件收发、真实登录和交易。Cloudflare 域名已激活。12 月 13 日已提交 Cloudflare Registrar 转入（结账显示 USD 11.17，保留默认自动续费），阿里云已收到请求，Verisign RDAP 显示 pending transfer，NS 不变。普通转移处理中，勿重复提交。完成后核实注册商、自动续费、账单及到期日是否由 2027-12-30 延至 2028-12-30。

## 内部获客看板本地实现与四源联调（2026-12-14，未部署生产）

- 本地已实现 5 张聚合表、`lib/admin-data/` 同步与查询模块、`GET /api/admin/data`、`POST /api/admin/data/sync`、`/admin/data` 页面及 `.github/workflows/marketing-sync.yml`；经用户授权已在正式库（`kbpmirqktzxlpkfeuhtn`）应用 `20261212133000_marketing_analytics_dashboard` 迁移并核对 5 张表 RLS 与 `flownana_app` 权限（通过 Supabase MCP 执行，`_prisma_migrations` 无该条记录）。
- 本地 `.env.local` 已配置真实凭证并完成近 7 个完整日（LA `2026-12-07`–`2026-12-13`）全量同步与修复：1）`google-auth.ts` 优先使用 `GA4_CLIENT_ID` / `GOOGLE_ADS_CLIENT_ID` 避免误用 NextAuth 客户端；2）`ga4.ts` 写入前按维度合并同日同渠道同 `campaignKey` 的多行名称；3）`stripe.ts` 改用 `autoPagingEach` 并兼容受限密钥无 `Account:Read` 权限回退；4）`query.ts` 将泛型 `sum` 改为函数声明以兼容 JSX 测试加载器。实测三源全部 `success`（Ads 20 行 / 1,954 展示 / 212 点击 / US\$186.70；GA4 85 行 / 249 会话；Stripe 1 行 US\$16.00 并正确标记 `excludedAccount=true`）。
- 本地验证：`npx tsc --noEmit`、`npm run test`（566 项：549 通过 / 17 跳过 / 0 失败）、`npm run lint`（0 错误 / 12 既有警告）、`npm run design:check`、`npm run build` 均已通过；内置浏览器于 `1440px` 与 `390px` 验收 `/admin/data` 未登录引导页无横向溢出与控制台报错。
- 剩余待办与风险：1）尚未部署生产，且登录后的 `/admin/data` 管理员与 403 非管理员界面需在部署或本地 OAuth 回调可用后实测；2）GA4 和 Google Ads 汇总数据无法排除测试账号（仅业务库与 Stripe 支持排除）；3）正式上线前需在 Vercel Production 同步配置 `ADMIN_ANALYTICS_EMAILS`、`ANALYTICS_EXCLUDED_EMAILS`、Google Ads/GA4 凭证，并在 GitHub Secrets 配置 `CRON_SECRET`。

## Google Search Console 域名验证（2026-12-12）

- `flownana.com` 域名资源已通过阿里云 DNS TXT 验证；保留该记录以维持验证状态，未改动原有解析记录。
- Search Console 网址检查显示 `https://www.flownana.com/` 已被 Google 收录；新资源的效果与索引汇总仍在处理。
- 线上 `/sitemap.xml` 和 `/robots.txt` 均返回 404；域名资源尚未提交站点地图，需后续评估并实现站点地图后再提交。验证与提交均不保证收录或排名。

## 静态资源压缩、强缓存、历史流懒加载与词典按需加载（2026-12-10，已上线）

- **静态资源压缩与强缓存**：
  - `public/templates/covers/` 16 张封面由 34.62 MB PNG 离线压为 640px WebP（`*-v2.webp`，共 1.05 MB），同步更新 [template-gallery.tsx](./components/blocks/home/template-gallery.tsx)（前 4 张 `priority`、其余懒加载、`unoptimized`）与 [catalog.json](./lib/image-templates/catalog.json)。
  - `public/brand/` 新增 900px `login-creative-showcase.webp`（138 KB，替代 2.16 MB PNG 用于 [login-dialog.tsx](./components/auth/login-dialog.tsx)），并原地压缩 `login-creative-showcase.png`（439 KB）、`flownana-logo.png`（29 KB）、`flownana-mark.png`（33 KB）、`flownana-wordmark.png`（9.2 KB）、`google-g.png`（3.0 KB），保留透明通道与原文件名以兼容冒烟检查。
  - [next.config.js](./next.config.js) 新增 `headers()`：`/fonts/*` 与 `/templates/covers/*` 配置 `public, max-age=31536000, immutable`，`/brand/*` 配置 `public, max-age=86400, stale-while-revalidate=604800`。
- **历史流懒加载与 Home 免查库**：
  - [creation-stream.tsx](./components/blocks/creation-stream.tsx) 与 [input-media.tsx](./components/creation/input-media.tsx) 仅对最新 3 组记录启用图片 `eager` / `fetchPriority="high"` 与视频 `preload="metadata"`，其余历史图片设为 `loading="lazy"`、历史视频结合 `IntersectionObserver`（`rootMargin: 240px`）进入近视口再预加载元数据。
  - [app/page.tsx](./app/page.tsx)、[media-workspace-page.tsx](./app/_components/media-workspace-page.tsx) 与 [media-creation-workspace.tsx](./components/blocks/media-creation-workspace.tsx) 支持 `skipInitialHistory`：Home（`/`）跳过 SSR `getCreationHistory()` 与后台轮询，切至 `/image`、`/video`、`/assets` 后立即拉取。
- **多语言词典按需拆分**：
  - 将无 JSON 依赖的 `createTranslator` 与 `translateGenerationMessage` 移入 [lib/locale-format.ts](./lib/locale-format.ts)，新增客户端动态加载器 [lib/locale-messages-client.ts](./lib/locale-messages-client.ts)；[app/layout.tsx](./app/layout.tsx) 仅向 [locale-provider.tsx](./components/layout/locale-provider.tsx) 传入当前语言词典，英文页 0 KB 词典开销，客户端切语言时动态按需加载对应 JSON。
- **本地验证**：`npx tsc --noEmit`（0 错误）、`npm run test`（554 项：535 通过 / 19 跳过 / 0 失败，含 [tests/localization.test.ts](./tests/localization.test.ts) 新增词典与缓存头单测）、`npm run lint`（0 错误 / 12 既有警告）、`npm run design:check`、`npm run build` 均已通过；代码已推送至 GitHub `main`，触发 Vercel Production 自动部署。

## 台湾与日本每日预算新搜索系列配置（2026-12-10，已启用投放，日预算合计 US\$40/天）

- **共享否定词、转化目标与增强型转化核验**：
  - 在 Google Ads（`ocid=8524389270`）创建全局共享否定词表 `FN_Global_Negatives_Core`（`sharedSetId=12385749704`，40 个中/英/日/韩否定词），并挂载至全部 4 条新系列。
  - **GA4 与 Google Ads 增强型转化全开**：GA4（`a146543098p208428049`）已开启「Google 信号数据收集」（307/307 区域）与「收集用户提供的数据」；Google Ads 已接受「客户数据条款」并开启「增强型转化（Google 代码）」。
  - **原生 Google Ads 网站注册转化（满足 US\$300 赠金条款且不污染付费出价）**：Google Ads 移除报错的旧 `订阅`（`7753479250`），新建原生网站转化 **`Flownana Sign Up (Ads Tag)`**（ID `7938384600`，`次要操作`，`send_to: AW-18437688352/be99CNjFqMkdEKCY49dE`），仅保留 `Flownana (web) purchase`（`7826863367`，GA4 `purchase`）为唯一 **主要转化操作**；前端 [analytics-policy.ts](./lib/analytics-policy.ts) / [analytics.ts](./lib/analytics.ts) / [analytics-events.tsx](./components/analytics/analytics-events.tsx) 已接入 `trackAdsSignUp`，对 5 分钟内新注册账号按 `accountScope` 内存 + `localStorage` 去重触发一次 `gtag('event', 'conversion', { send_to, transaction_id })`。
- **URL 模型预选支持**：`resolveInitialModelParameters`（[lib/generation-pricing.ts](./lib/generation-pricing.ts) / [media-workspace-page.tsx](./app/_components/media-workspace-page.tsx) / [media-creation-workspace.tsx](./components/blocks/media-creation-workspace.tsx)）支持 `?model=happywan` 等白名单参数，在保留全部归因参数与 `sessionStorage` 草稿恢复的前提下让广告直达预选模型。
- **四条本地化、每日预算、仅桌面端搜索系列（均显示「符合条件」，账号有效日预算合计 US\$40.00/天）**：
  - **`FN_TW_Search_ImageToVideo_02`**（ID `24616214861`）：台湾所在地、仅 Google 搜索、每日预算 US\$10/天、Manual CPC（ECPC 关）默认出价 US\$0.90、手机 `-100%` / 平板 `-100%`、AI Max 与自动素材全关、最终网址后缀 `utm_source=google&utm_medium=cpc&utm_campaign={campaignid}`、落地页 `/zh-TW/video`、9 个已验证关键词、12 标题 + 4 描述 RSA、3 条符合条件宣传信息（已移除 1 条被误判的 `免下載線上製作`）；另含独立广告组 **`TW_HappyWan_45s`**（ID `203360617632`，Max CPC US\$0.85，落地页 `/zh-TW/video?model=happywan`，6 个 `happywan` 词组/完全匹配词、10 标题 + 4 描述专属 45 秒/原生音轨 RSA、11 个组级开源/API 否定词）。
  - **`FN_JP_Search_ImageToVideo_02`**（ID `24616246481`）：日本所在地、仅 Google 搜索、每日预算 US\$10/天、Manual CPC（ECPC 关）默认出价 US\$1.10、手机 `-100%` / 平板 `-100%`、AI Max 与自动素材全关、最终网址后缀 `utm_source=google&utm_medium=cpc&utm_campaign={campaignid}`、落地页 `/ja/video`、7 个已验证关键词、12 标题 + 4 描述 RSA、4 条符合条件宣传信息；另含独立广告组 **`JP_HappyWan_45s`**（ID `203056768055`，Max CPC US\$1.00，落地页 `/ja/video?model=happywan`，6 个 `happywan` 词组/完全匹配词、10 标题 + 4 描述专属 45 秒/原生音轨 RSA、11 个组级开源/API 否定词）。
  - **`FN_TW_Search_NanoBanana3_01`**（ID `24611596788`，原 `FN_TWJP_Search_NanoBanana3_01` 拆分改名）：仅台湾所在地、仅 Google 搜索、每日预算 US\$10/天、Manual CPC（ECPC 关）默认出价 US\$0.80、手机 `-100%` / 平板 `-100%`、AI Max 与自动素材全关、最终网址后缀 `utm_source=google&utm_medium=cpc&utm_campaign={campaignid}`、落地页 `/zh-TW/image`、13 个关键词（含 `banana3` 词）、10 标题 + 4 描述繁体中文 RSA、4 条繁体中文宣传信息，挂载 `FN_Global_Negatives_Core`（40 词）及 21 个系列级否定词（含防水果/非 AI 词）。
  - **`FN_JP_Search_NanoBanana3_01`**（ID `24623550898`）：仅日本所在地、仅 Google 搜索、每日预算 US\$10/天、Manual CPC（ECPC 关）默认出价 US\$0.90、手机 `-100%` / 平板 `-100%`、AI Max 与自动素材全关、最终网址后缀 `utm_source=google&utm_medium=cpc&utm_campaign={campaignid}`、落地页 `/ja/image`、12 个关键词（含 `banana3` 与 `ナノバナナ 3`）、10 标题 + 4 描述日文 RSA、4 条日文宣传信息，挂载 `FN_Global_Negatives_Core`（40 词）及 20 个系列级否定词。
- **服务端归因白名单同步**：`lib/signup-campaign.ts` 的 `SEARCH_CAMPAIGNS` 已同步 `24616214861`、`24616246481`、`24611596788` 与 `24623550898`，保障四条新系列点击注册后正常写入 `SignupCampaign`。

## 模型升级：Nano Banana 3、Kling Image 4.0、HappyWan、Seedance 2.5 Flash、Gemini Omni 1.2 Flash、Kling 4.0 Flash（2026-12-10，已上线）

- **产品文档与合同**：已按用户确认更新 [PRODUCT](./docs/PRODUCT.md) §6 / §6.5 / §6.6 / §7 / §7.4 / §7.5 / §21.3.1 / §22.5 与 [KIE 合同快照](./docs/KIE-MODEL-CONTRACTS.json)（新增 `nano-banana-3`、`kling-4-0/image`、`happywan/video`、`bytedance/seedance-2-5-flash`、`google/gemini-omni-flash-1-2`、`kling-4.0/flash-reference-to-video` OpenAPI 合同与价格记录，保留已退役模型历史条目）。当前本地在售为 **5 图片 / 7 视频**：
  - **图片（5 项）**：`Nano Banana 3`（默认）、`Grok Imagine Image 2.0`、`GPT Image 2.6 Flare`（Agent 默认）、`GPT Image 2.6 Sunburst`（模板默认）、`Kling Image 4.0`。
  - **视频（7 项）**：`Seedance 2.5 Flash`（直接与 Agent 默认）、`Gemini Omni 1.2 Flash`、`HappyWan`、`MiniMax H3 (Hailuo-03)`、`Grok Imagine Video 1.5`、`Kling 4.0`、`Kling 4.0 Flash`。
- **Nano Banana 3 替换 2.1**：
  - [lib/generation-pricing.ts](./lib/generation-pricing.ts)：新增 `nano-banana-3`（`Nano Banana 3`，`1K/2K/4K` 对应 `1/2/3` 积分），替代首位并将 `DEFAULT_IMAGE_MODEL_ID` 切至 `nano-banana-3`；将 `nano-banana-2-1` 移入 `ALL_IMAGE_MODEL_OPTIONS` 保留历史元数据，从 `IMAGE_MODEL_OPTIONS` / `AVAILABLE_IMAGE_MODEL_IDS` 移除。
  - [lib/generation-input-capabilities.ts](./lib/generation-input-capabilities.ts) / [lib/image-model-capabilities.ts](./lib/image-model-capabilities.ts) / [lib/kie-image-request.ts](./lib/kie-image-request.ts)：`nano-banana-3` 参考图上限 `14` 张（20 MB、JPEG/PNG/WebP）、开放全部 7 项白名单比例，仅发送 `prompt`、`aspect_ratio`、`resolution` 及图生图有序 `image_input`（不发 `output_format` / `background`，按实际响应 `Content-Type` 落盘）；保留 `nano-banana-2-1` 历史兼容分支。
- **Kling Image 4.0 接入**：
  - [lib/generation-pricing.ts](./lib/generation-pricing.ts)：新增 `kling-image-4-0`（`Kling Image 4.0`，Provider ID `kling-4-0/image`，排在图片列表第 5 位），仅开放 `2K / 4K`；按 KIE 截图（`2K`: 11.3、`4K`: 17、每张参考图 `+0.5`）以 `Math.round((基础 + 0.5 × 参考图数) × 0.3)` 换算（`2K`: 3/4/5；`4K`: 5/6/7）。首版不接入 `8K`、`series`、`elements` 与 `kling-4-0/long-image`。
  - [lib/generation-input-capabilities.ts](./lib/generation-input-capabilities.ts) / [lib/image-model-capabilities.ts](./lib/image-model-capabilities.ts) / [lib/kie-image-request.ts](./lib/kie-image-request.ts) / [app/api/generate/route.ts](./app/api/generate/route.ts)：最多 `10` 张参考图（**仅 JPEG/PNG**，20 MB）、`@image_1` 编号徽章与 `imageReferencePromptIssue` 校验；请求发送 `mode: "default"`、小写 `resolution`（`2k`/`4k`）、`aspect_ratio`、`count: 1` 与可选 `image_urls`；缺省分辨率回退 `modelOption.resolutions?.[0]`。
- **HappyWan 替换 Wan 3.0 Video**：
  - [lib/generation-pricing.ts](./lib/generation-pricing.ts) / [lib/generation-input-capabilities.ts](./lib/generation-input-capabilities.ts) / [lib/kie-video-request.ts](./lib/kie-video-request.ts) / [lib/video-generation-service.ts](./lib/video-generation-service.ts) / [lib/agent/contract.ts](./lib/agent/contract.ts)：新增 `happywan`（`HappyWan`，`happywan/video`，`480P/720P/1080P`、`2–45` 秒、7 项比例、默认有声可静音、`nsfw_checker: true`、10 图/1 视频/1 音频），按截图 `10/20/40` KIE 积分/秒折算为 `2/4/8` 平台积分/计费秒（输出 + 输入视频 ≤ 90 秒）；`Wan 3.0 Video`（`wan30_*`）移入 `LEGACY_VIDEO_MODEL_OPTIONS`；Agent 时长上限放宽至 45 秒。
- **Seedance 2.5 Flash、Gemini Omni 1.2 Flash 替换与 Kling 4.0 Flash 接入**：
  - [lib/generation-pricing.ts](./lib/generation-pricing.ts)：新增 `Seedance 2.5 Flash`（`bytedance/seedance-2-5-flash`，`480P/720P`、`4–30` 秒，无视频 `18.5/41`、有视频 `11.5/25.5` KIE 积分/秒）、`Gemini Omni 1.2 Flash`（`google/gemini-omni-flash-1-2`，`720P/1080P/4K`、`3–15` 秒、`Auto/16:9/9:16`，`9/10/22` KIE 积分/秒）与 `Kling 4.0 Flash`（`kling-4.0/flash-reference-to-video`，`720P`、`3–20` 秒、7 项比例，无视频 `17`、有视频 `11.3` × `D + max(V, D)`）；将 `Seedance 2.0 Mini`（`seedance2mini_*`）与 `Gemini Omni 1.1 Flash`（`geminiomni11_*`）移入 `LEGACY_VIDEO_MODEL_OPTIONS`。
  - [lib/video-polling-target.ts](./lib/video-polling-target.ts)：修正 `seedance` 家族历史 Volcengine 回退仅限 `bytedance/seedance-2-mini`，确保 `seedance25flash_*` 始终走 KIE 轮询。
  - [lib/kie-video-request.ts](./lib/kie-video-request.ts) / [lib/generation-input-capabilities.ts](./lib/generation-input-capabilities.ts) / [lib/video-model-capabilities.ts](./lib/video-model-capabilities.ts)：`Seedance 2.5 Flash` 首尾帧固定 `aspect_ratio: "adaptive"`、多模态参考固定 `omni_reference_task_type: "reference"`、10 图；`Gemini Omni 1.2 Flash` 发送整数 `duration`、`Auto → auto`、6 图 20 MB；`Kling 4.0 Flash` 复用 `@image_1`/`@video_1` 编号与参考视频 2–20 秒限制。
  - [lib/agent/contract.ts](./lib/agent/contract.ts) / [lib/agent/understand.ts](./lib/agent/understand.ts) / [components/blocks/media-creation-workspace.tsx](./components/blocks/media-creation-workspace.tsx) / [components/creation/video-creation-form.tsx](./components/creation/video-creation-form.tsx) / [components/blocks/agent/agent-workspace.tsx](./components/blocks/agent/agent-workspace.tsx)：默认视频模型切至 `Seedance 2.5 Flash`，补齐 `Kling 4.0 Flash` 交互与三语词条。
- **本地验证**：
  - `npx tsc --noEmit`（0 错误）、`npm run test`（552 项：533 通过 / 19 环境依赖跳过 / 0 失败，含新增 [tests/nano-banana-3.test.ts](./tests/nano-banana-3.test.ts)、[tests/kling-image-4-0.test.ts](./tests/kling-image-4-0.test.ts)、[tests/happywan.test.ts](./tests/happywan.test.ts)、[tests/video-upgrade-20261209.test.ts](./tests/video-upgrade-20261209.test.ts) 及更新的定价/路由/请求/轮询/权限/合同审计测试）、`npm run lint`（0 错误 / 11 既有警告）、`npm run design:check`、`npm run build` 均已通过。
  - 隔离本地生产构建（`127.0.0.1:3109`，清空 `KIE_API_KEY` / `OPENROUTER_API_KEY` / `NEXT_PUBLIC_GA_MEASUREMENT_ID` 并指向不可达本地 DB）在内置浏览器完成 1440px / 768px / 390px 验收（覆盖 `/`、`/image`、`/zh-TW/image`、`/video`、`/zh-TW/video`）：图片 5 项顺序与 `Kling Image 4.0` 校验、视频 7 项顺序（`Seedance 2.5 Flash` 默认、`Gemini Omni 1.2 Flash` 3–15s/27 credits、`HappyWan` 2–45s/180 credits、`Kling 4.0 Flash` 720P 3–20s/17 credits）、匿名 720P 权益上限、繁中译文、`Esc` 关闭重开及无横向溢出/控制台报错均通过（未登录状态下视频表单保留点击弹登录按钮，校验警告在面板内提示且登录后禁用提交）。
- **剩余待办与风险**：未提交/未推送/未部署生产；独立定价页 `https://kie.ai/pricing` 因区域限制（`kie.ai/block`）未能交叉核对，仍需真实 KIE API 调用分别验证所有新增/替换模型的真实出图/出片、参考输入、实际账单及失败退款。

## 图片展示轻量化、加载占位与重试修复（2026-12-09，已上线）

- **问题根因**：生成图片在 Vercel Blob 保存为 1.5–2.5 MB+ 无损 PNG；前端直接以原生 `<img>` 请求原图且 `CreationStream` / `AgentResultCard` 使用 `w-fit` 容器且无加载中占位，在弱网下会长时间空白并触发下载断流，`Reconnecting…` 浮层也会塌陷。
- **实现改动**：
  - [lib/media-retry.ts](./lib/media-retry.ts) 新增 `getOptimizedImageUrl` 与 `resolveInitialMediaSource`，对 `*.public.blob.vercel-storage.com` 图片按场景（缩略图 `w=384`、结果卡 `w=1080`、预览弹窗 `w=1920`，`q=75`）自动走 `/_next/image` WebP 压缩展示；下载、Reference (`@`) 与删除仍保留原始 PNG URL。
  - [next.config.js](./next.config.js) 为 `images` 配置 `minimumCacheTTL: 2678400`（31 天）与 `qualities: [75]`。
  - [components/ui/resilient-media.tsx](./components/ui/resilient-media.tsx) 升级 `ResilientMedia`（`/_next/image` 失败时先静默回退原始 Blob URL，再按原逻辑重试最多 3 次；支持 `loading` 骨架态、缓存图片 `complete` 竞态处理与多语言文案）并导出 `OptimizedThumbImg`。
  - 统一更新 [creation-stream.tsx](./components/blocks/creation-stream.tsx)、[agent-workspace.tsx](./components/blocks/agent/agent-workspace.tsx)、[assets-library.tsx](./components/blocks/assets-library.tsx)、[input-media.tsx](./components/creation/input-media.tsx)、[media-preview-modal.tsx](./components/ui/media-preview-modal.tsx)、[reference-picker.tsx](./components/blocks/reference-picker.tsx)、[composer-input-controls.tsx](./components/blocks/composer-input-controls.tsx) 及三语词条与单元测试 [tests/media-retry.test.ts](./tests/media-retry.test.ts)。
- **本地验证**：`npx tsc --noEmit`（0 错误）、`npm run test`（538 项：519 通过 / 19 跳过 / 0 失败）、`npm run lint`（0 错误 / 11 警告）、`npm run design:check`、`npm run build` 均已通过；代码已推送至 GitHub `main`，触发 Vercel Production 自动部署。

## 广告复盘、默认统计、KIE 告警、全量诊断与余额弹窗（2026-12-09，已上线）

- **生产发布与迁移**：
  - 正式库已通过 owner 连接执行增量迁移 `20261209090000_generation_failure_diagnostics`（SHA-256 `d0d9ce625438995ae7933aeb8c5c9e7b332a8250aab9392b459fab7457db4779`）并登记至 `_prisma_migrations`；核对 `Generation` 新增 4 个可空列、`flownana_app` 保持 CRUD 权限且 `anon`/`authenticated`/`service_role` 无表权限，`npm run ops:generations -- --env=.env.production --limit=3` 正常读取。
  - 代码已快进推送至 GitHub `main`（提交 `5801a444c56fbe9b73b5d7a5bbcf38ae684a05ba`，同时合并发布了 2026-11-06 已授权的安全扫描修复），Vercel Production 自动部署上线。
  - 生产验证：`npm run smoke:prod` 27 项全部通过（含 `/privacy-policy` 200 与 `/api/cron/generations` 401）；桌面端（1440px）与移动端（390px）实测 `https://www.flownana.com/video?gad_campaignid=24534842366` 及 `/ja/video` 均无隐私弹窗/入口，无需点击即可立即加载 `gtag/js?id=G-2PTWF8DJE2`、上报 `stats.g.doubleclick.net/g/collect?...&gcs=G111`（204）、`ccm/collect?...&tid=AW-18437688352`（200）及 `POST /api/analytics/context`（200 `{"ok":true}`）。
- **GA4 / GTM 管理后台配置**：
  - 在 Google Tag Manager 容器 `265899549`（关联 `G-2PTWF8DJE2` 与 `AW-18437688352`）中于「列出多余的引荐流量」新增 `引荐域名包含: accounts.google.com`，并正式发布 **Version 3**（`Exclude accounts.google.com referral`，2026-12-09 18:28 发布，工作区更改归 0）。
  - 核对 GA4（`a146543098p208428049`）关键事件仅 `purchase` 已标星；Google Ads 关联 `Flownana (628-636-3892)` 状态「已完成」、个性化广告已启用。本轮未修改任何 Google Ads 广告系列、出价或关键词。
- **隐私同意模块移除与全地区默认统计**：移除 `AnalyticsPreferences`、`PrivacySettingsTrigger` 及所有页面/菜单/页脚入口，更新 `/privacy-policy` 正文（`December 9, 2026`）。`analyticsCollectionPolicy`、`lib/analytics.ts` 与 `AnalyticsEvents` 全地区默认开启、不再等待 `/api/analytics/policy` 延迟或写入 `ANALYTICS_BLOCK_COOKIE`（客户端与 Google 登录均主动清除旧阻断 Cookie）。
- **GA4 与全系列归因修复**：Measurement Protocol 投递改为 `ad_user_data: "GRANTED"`、`ad_personalization: "GRANTED"`、`session_id` 字符串格式及 `engagement_time_msec: 100`；`actionContextFromRequest` 与 `saveActionContext` 允许在 1 秒请求头超时时回退有效签名 Cookie；`completeGeneration` 在缺少 `generation:<id>` 上下文时回退账号级 `account` 上下文；`SignupCampaign` 与 `readCampaignTouch` 对所有国家/地区生效。
- **KIE 余额告警与每日早间巡检**：后端新增 `lib/kie-alerts.ts`（`GET https://api.kie.ai/api/v1/chat/credit`、默认阈值 `KIE_LOW_BALANCE_THRESHOLD=1000`、实时 402 拦截及通用 Webhook 支持）。另新增本地只读巡检脚本 `scripts/daily-ops-check.mjs`（`npm run ops:daily-check`）与 Antigravity 定时自动化 `daily-kie-ops-check`（`Flownana 每日早间巡检`，`CRON_TZ=Asia/Shanghai 0 8 * * *`，需用户在 Automations Dashboard 手动启用并在 `.env.local` 配置 `KIE_API_KEY` 以启用本地余额查询）。
- **全量任务诊断与本地只读导出**：`Generation` 新增 `errorCode`、`providerErrorCode`、`providerHttpStatus`、`rawError`（截断 2000 字符并脱敏 Bearer/API Key）；终端用户 API 不返回原始诊断字段。新增 `scripts/export-generations.mjs`（`npm run ops:generations`）。
- **积分不足自动弹出 Pricing 与后台超时回收**：直接图片、直接视频及 Agent 确认报价（`/api/agent` 余额不足改为 HTTP 402）遇到 402 / `insufficient_credits` 时自动调用 `openPricing()`；新增 `lib/generation-recovery.ts` 与 `/api/cron/generations`（并集成到 `/api/cron/analytics`，保持 `vercel.json` 为 Vercel Hobby 2 条 Cron 上限），全局巡检并结算/超时退款卡死任务。
- **本地验证**：`npx prisma generate`、`npx tsc --noEmit`（0 错误）、`npm run test`（535 项：516 通过 / 19 环境依赖跳过 / 0 失败）、`npm run lint`（0 错误 / 13 既有警告）、`npm run design:check`、`npm run build` 均已通过。
- **剩余待办与风险**：1）历史 7 条 `seedance2mini_480_4` 卡死任务已于 2026-12-09 全部按 `timeout` 结案为 `failed` 并原路退还对应积分（全库 `generating = 0`）；2）需在本地 `.env.local` 补齐 `KIE_API_KEY` 并在 Automations Dashboard 开启「Flownana 每日早间巡检」；3）需实测一次真实 Google OAuth 登录 + 生成 + 积分不足弹窗 + Stripe 真实购买，核对 GA4 实时归因（非 `(not set)` 且无 `accounts.google.com` 割裂）；4）下一步待用户确认后进入 Google Ads 广告系列调整。

## 注册来源与转化对账（2026-12-01，已上线）

- 五条搜索系列的正式编号已从 Ads 核实。公开落地页支持 `gad_campaignid` 与经校验的 Google CPC 手动标记。歧义、仅点击编号、未获许可或历史未知账号均保留未知。仅在新账号创建事务中绑定首次合格来源，匿名暂存最多 72 小时，支持撤回与删号。正式库已执行 `20261201095000_signup_campaign` 并核对登记校验值；RLS 已启用，业务表仅供服务器应用角色访问。
- 生成和初次结账使用提交浏览器的当次 GA 会话。服务端复查签名、同意和账号版本，在接受任务或首次创建结账预约时保存，覆盖直接图片／视频、Agent、模板、购买与升级。撤回后迟到的动作不能重建已删除的绑定。服务端签发时间消除了客户端时钟稍快导致的拒收。GA4 六个业务事件及 Stripe 发票去重口径沿用原规则。
- [注册来源对账说明](./docs/operations/SIGNUP-CAMPAIGN.md)含可直接执行的只读查询，用于分系列核对新增、提交、成功、付费人数和美元收入。获客来源来自可识别的网址标签；回读 GA4 会话系列、Ads 导入购买和 Stripe 真实订单是独立的验收步骤。
- 在独立 PostgreSQL 库回放全部 19 个迁移，测试覆盖五系列、两个来源分别注册、同浏览器换号、会话串用、撤回、删号、已核实发票去重及对账查询。桌面浏览器核对日语落地页、安全跳转和隐私选择，390px 视口核对隐私条款与撤回入口。历史 37 次已发送的完成事件为什么在 Google 端全部显示 `(not set)` 仍待真实会话复验。
- 发布从原线上 `7f5114c` 提取归因改动。源码 `2603a15` 已推送 GitHub `main`，自动部署 `dpl_EqG8rwCe9hzokSgyno9SrZnJpzBa` READY，根域与 www 均指向该部署。相同源码的首个生产部署为 `dpl_5SZBSh8ysfGBMpmSLYid2pAQCpqP`，变更前的回退版本为 `dpl_ByKGfVxpUMKpAJbEHKja2F3hzA2e`。隔离包 517 项通过、18 项环境依赖跳过。生产 Google 登录入口成功签发系列撤回凭证，随后用该凭证撤回测试请求，未创建账号。
- 最终构建在两种本机访问地址均实际返回 Google OAuth 授权地址和有效状态，数据库各留下独立匿名待绑定记录。跨站来源继续拒绝。四个市场的落地页均返回 200。完整测试 648 项通过、0 失败，两项外部 Stripe 沙盒测试跳过；类型检查、构建及设计检查通过。真实 Google 账号完成回调、GA4 报表与 Ads 客户购买收录待验。
- GitHub 自动部署切换后，正式站 26 项冒烟检查全数通过。再次通过正式 Google 登录入口核对授权状态及系列凭证，并确认匿名撤回返回 200、凭证失效。

## 四市场 Google 搜索广告（2026-11-23 复核）

- 2026-12-01 全期复盘：五条已结束，共 4,050 展示、471 点击、US$491.95、0 购买。GA4 五系列 212 位到站、53 位注册、1 位查看定价；全站 GA4 已收到的 37 次生成完成在会话来源／媒介全部为 `(not set)`。正式库 144 个同期新账号，112 人提交、51 人成功；Stripe 正式账户 0 个结账会话、0 笔收款。11/28 充值后同期新用户成功生成 48 个视频，11/30 晚起又有 39 个视频无上游编号且已退款。12/1 21:01 再次充值后尚待新任务验证。详见[完整漏斗和系列明细](./docs/SEARCH-TEST-FUNNEL-2026-12-01.md)。

- 2026-11-28 视频失败排查。北京时间 09:06、09:07 两次生产请求在 KIE 创建任务时返回业务码 402，原因是上游账户余额不足。按上一条对账的同一批全站新账号，截至北京时间 09:30，73 次失败视频中有 68 次未保存上游任务 ID，自 11/26 19:49 起涉及 34 人、15 个模型配置，68 次均已在正式库标记退回积分。其余 5 次已有任务 ID。历史原始日志超过保留期，仅上述最近两次已核实 402。恢复验证需核对生产所用 KIE 账户余额，并用图生视频走通上游建单和成片播放。

- 2026-11-28 复核。Google Ads 截至账号太平洋时间 11/27 的五条测试系列逐行合计 2,024 展示、244 点击、US$250.95、0 次转化，五条均显示有效（正在学习）。GA4 11/21–11/27 按会话广告系列精确筛选，103 位到站用户、112 次会话开始、26 位注册（台湾 18、美国通用 5、美国分镜 2、韩国 1、日本 0），无生成完成、定价页、开始结账或购买事件。同期全站 GA4 有 9 人生成完成、2 人查看定价。正式业务库按太平洋时间 11/21 00:00 至 11/27 17:30 查到全站新账号 78 人，61 人提交生成、23 人成功；同期全站结账及已验证购买均为零。新账号有 73 条失败视频任务，其中 43 条来自 Seedance 2.0 Mini 480p/4 秒配置。全站 33 条生成完成上报记录中，14 条已发送、19 条缺少获同意的采集上下文。后续验收需复测该生成配置，再核对真实广告订单从付款到 Ads 的归因；本次只读检查。

- 2026-11-25 漏斗对账。正式业务库按太平洋时间 11/21 00:00 至 11/25 02:57（北京时间 18:57）固定截止，21 个同期新账号中，15 人提交生成，11 人成功，包括视频 11 人／16 个完成任务、图片 1 人／1 个完成任务，图片用户与视频用户重合。核对生成完成记录，计入后来删除的成片。同期全站创建结账、已验证购买、新增订阅和已处理付款类回调均为 0。6 个未提交者中 4 人领取了注册积分，2 人因地区未获赠；4 人提交过但尚无成功记录。GA4 事件报告 11/21–11/25 按五个系列名过滤（会话和首次获客口径分别查询），34 位可识别到站用户、35 次会话开始、6 位注册、0 位可归因的成功生成、定价页访问、开始结账或购买；所有来源定价页 2 人，成功生成 5 人。正式服务端 21 次注册中 7 次已发送、14 次缺采集上下文；17 次生成完成中 8 次已发送、9 次缺上下文。全站与广告两组不拼接。Ads 本次读取 552 展示、80 点击、US$84.96、0 购买，最新统计较上一快照有回调。本轮为只读对账，未另行核对 Stripe 控制台流水。

- 2026-11-25 实时回读（Ads 太平洋时间，含当日未结束数据）。本轮五条累计 547 展示、81 点击、US$85.81、0 广告购买。美国通用 115／18／22.82，美国插画 102／10／15.32，日本 106／18／17.52，韩国 68／14／14.49，台湾 156／21／15.66。GA4 11/1–11/25 按会话系列查看，台湾 12 会话／3 次注册事件，美国通用 12／2，美国插画 9／0，韩国 2／1；日本未出现具名行，另有 9 个付费搜索会话未分配系列。可见付费搜索行的成功生成、开始结账及收入均为零。购买归因报告仍只有 Referral 自付 US$16。本次仅复核。

- 2026-11-24 按执行方案再次检查正式 Ads 和 GA4（Ads 太平洋时间，截至当日，排除旧图片系列）。美国通用 29 展示／5 点击／US$10.51，美国插画 7／1／1.53，日本 30／6／7.62，韩国 23／5／6.11，台湾 51／5／6.55，共 140 展示、22 点击、US$32.32、0 购买。较上次增加 112 展示、18 点击、US$22.61。五条均有效（正在学习），五则广告符合条件、效力平均，台湾系列已无覆盖限制提示；各 US$100 全期、仅 Google 搜索、购买主要目标、点击上限美国 US$2.50 和亚洲 US$1.75 已回读。Ads 着陆页报告显示四种语言视频页均收到点击。正式站四种语言的上传入口与登录弹窗可打开。GA4 11/1–11/24 购买归因仍只有 Referral 自付 US$16；会话报表中，美国通用 4 个会话、2 次注册事件、0 次成功生成、0 次开始结账，另有 9 个付费搜索会话系列未标明。其他四条的 GA4 系列级漏斗及真实订单对账仍待数据。此次仅检查，未调整投放或站点。

- 2026-11-24 后续复核四条零展示系列：美国插画、日本、韩国、台湾均改为「尽可能争取更多点击次数」。刷新后逐条核实上限，美国插画 US$2.50，日、韩、台 US$1.75，各 US$100 全期，11 月 30 日结束。主要购买动作保留用于测量。前次新增 14 个词组均符合条件；美插画和台湾各再添加 2 个相关词组，已回读待审核，其中 `animate concept art` 同时提示低搜索量。美插画、日、韩各补 3 个标题并从正式素材页回读。日本代表查询首次诊断显示广告评级较低；后续预览结果和关键词表的匹配状态并不一致。
- 最后一轮回读：美国通用、美插画、日本、韩国均「有效（正在学习）」，台湾仍「有效（受限）／缺少足够的相关关键字」；四条均无转化跟踪限制提示，但报表仍为零展示。美国通用累计 28 展示、4 点击、US$9.71。实际投放以各系列首个真实展示验收，购买归因以首笔真实广告订单验收。
- 2026-11-24 账户累计回读：美国通用 28 展示、4 点击、US$9.71、0 购买，其余四条 0 展示。美国通用切到「尽可能争取更多点击次数」，最高点击出价 US$2.50，刷新后已回读。五条各 US$100 全期、11 月 30 日结束，另外四条仍按购买出价。五条新增 14 个本地相关词组，已保存待审核。美国通用按搜索字词报告添加系列级否定词组 `uncensored`、`unrestricted`。其中一个错配查询曾花 US$1.35。
- 2026-11-24 核实 Ads 自动标记开启、Flownana 生产 GA4 已关联正确账号且 `purchase` 为关键事件。四个正式视频落地页带测试 `gclid` 均 HTTP 200 且保留参数。GA4 转化报告截至 11 月 23 日只有一笔 Referral US$16，对应业主已说明的自付记录。Ads 主要购买仍等待记录，真实广告购买端到端归因待验收。美国通用换出价后只剩关键词覆盖警告，其余四条仍显示两项警告。
- 正式系列表已确认美国通用、美国插画／分镜（24541091479）、日本（24534838985）、韩国（24541079704）、台湾（24534842366）均已发布并启用。每条全期 US$100，共 US$500，均只投 Google 搜索，太平洋时间 11 月 30 日结束。旧图片系列已暂停，历史花费 US$15.13 单列。
- 五条正式广告分别指向英文、英文、日文、韩文、繁中视频工作台。美国通用 5 个完全匹配和 1 个词组匹配，美国插画 5 个完全匹配，日、韩、台各 4 个完全匹配。台湾广告审核中，其中 [插畫轉動畫 AI] 因搜索量较低显示无效，其余四条系列的广告符合条件。
- 五条正式系列的 AI Max 总开关均关闭。部分创建摘要曾显示网址扩展启用，首批点击需复核实际着陆页。购买主要操作为 GA4 Flownana (web) purchase，每次计数，采用事件金额和币种，缺值回落 US$0，状态等待转化记录。次要订阅操作未计入账户目标。首次真实订单仍需对账。详见[测试方案和执行记录](./docs/SEARCH-TEST-US-JP-KR-TW-2026-11-22.md)。

## 美国图生视频搜索广告（2026-11-22）

- Google Ads 已发布并启用 `FN_US_Search_ImageToVideo_01`，账户采用太平洋时间，结束日为 11 月 30 日。测试期总预算 US$100，购买为转化目标。发布回执显示出价策略学习中、展示 0 次。
- 仅投 Google 搜索，限定美国所在地或经常所在地。五个完全匹配词围绕 image to video 和 animate a photo，广告最终网址为 `https://www.flownana.com/video`。发布摘要显示网址扩展启用，首批访问需核对实际着陆页。
- 本轮 ROAS 按可归因的真实客户收入除以系列实际广告费计算，长期目标 1。用户确认旧报表中的 US$16 来自本人支付，复盘剔除该笔。新客户首购、升级与续费分列，按交易核对 Stripe 收款与 GA4 purchase 金额、币种和来源，再对照 Ads 购买价值。
- 首次投放复核时，账户当日（太平洋时间 11 月 21 日）为零展示、零点击、零花费。诊断随后提示相关关键词不足，在原五个完全匹配词之外补入词组匹配 `"image to video ai"`。关键词表已核实该词审核中，同名完全匹配词符合条件。测试期预算仍为 US$100。

## 四市场多语言（2026-11-22，已上线）

- 用户明确授权生产发布。仅从正式分支 `26b4d6a` 提取多语言改动并快进推送到 GitHub
  `main`，发布源码 `7f5114c36d03016354906937662e547bb4ff28b4`。Vercel Production
  `dpl_ByKGfVxpUMKpAJbEHKja2F3hzA2e` 于 16:46（北京时间）READY，根域及 www
  已回读。回滚基线为发布前 `dpl_hQig3DkApQNSKENHomgG3zokKbL5`。

- 用户确认 PRODUCT §4.2。美国广告继续用 `/video`；日、韩、台分别用
  `/ja/video`、`/ko/video`、`/zh-TW/video`。四个广告入口的语言由网址决定。
  通用首页从站外进入时先读取手动选择，再按 Vercel 地区选择语言，未知回退英文。
  手动偏好是浏览器 Cookie；自动选语言不保存原始 IP，也不参与隐私同意和赠送资格。
- 首版本地化 Home、Image/Video 的导航与创作流程、参考素材、生成状态及常见错误，
  并覆盖站内登录、隐私、Pricing、升级确认和 Billing。Agent 专属界面、独立 Assets、
  个人资料和法律正文属于下一阶段。四语公共页面提供 `lang`、canonical 和 `hreflang`。
- 同页切换通过浏览器历史 API 保留工作台实例与草稿。保留 OAuth 发起页面和 Pricing 锚点。
  之后新建的 Checkout 和账单管理会话按发起页语言返回。历史会话继续使用其原返回地址。
- 本地化路径接入现有 GA4 安全路径与广告参数白名单。六事件语义、隐私选择及去重逻辑、
  套餐金额和币种、积分和数据库结构沿用现有规则。美国广告沿用现有 `/video`。
- 实际验收：自动化 532 项，514 通过、18 环境依赖跳过、0 失败。TypeScript、
  design:check、默认 Turbopack 生产构建通过，lint 0 错误 / 13 警告。
  隔离生产构建通过 17 个 HTTP 检查，覆盖地区、语言偏好、跨地区广告地址、归因参数、
  canonical/hreflang、Billing 和 API 路由。1440px 浏览器确认草稿、语言及广告参数
  随切换、前进/后退和刷新恢复，韩文登录和隐私面板关闭后可重开。390px 验证台湾
  繁中 Pricing 取消返回场景及移动菜单切回英文，768px 验证日语模型面板关闭重开。
  韩语 Billing 匿名登录提示正常。生产构建的四语言 × 三视口共 12 组视频页及套餐
  布局均通过检查，无水平溢出或浏览器页面异常。
- 发布验收发现数字 IP 下跨主机重写丢失语言。现由 Next.js `beforeFiles` 站内重写语言
  路由，Proxy 提供首页地区选择及渲染语言。最终发布包 530 项测试，513 通过、17 跳过、
  0 失败，lint 0 错误 / 13 警告，design:check 和 Turbopack 构建通过。两种本地主机地址
  共 26 项路由和偏好检查通过。
- 生产构建验证 Stripe 商户及六个 Live Price。生产冒烟通过，四语视频页、非英文账务页、
  canonical/hreflang、手动偏好与广告参数回读通过。生产探测出口识别为 US 并显示英文，
  新部署最近 10 分钟的错误和致命日志聚合无记录，仅代表该短窗口。
- 上线后待日、韩、台真实网络及真机验收，以及 Google OAuth、上传生成、真实 Stripe
  付款／取消、GA4/Ads 收件和购买去重对账。此次验收使用匿名 HTTP 及本地隔离浏览器。

## 安全扫描修复（2026-11-06，已随 2026-12-09 `5801a44` 发布）

- 扫描 `28693d6b-1a11-48ee-8fbf-e8675df13949` 针对源码 `26b4d6a` 完成，
  发现视频套餐分辨率授权遗漏（中）及统计撤回/发送竞态（低）。用户已授权全部修复；
  本节是本地修复状态，不代表生产已修复，也不改写已封存的原扫描。
- `video-entitlements` 统一普通创作与 Agent 的权益判定；新视频预约在 User 锁内
  从真实模型规格核对有效订阅，Starter/无有效订阅最高720P、Pro/Max最高1080P。
  非法/退役模型和越权规格在扣费及 Provider 调用前拒绝；越权明确403。
  不改积分单价、模型目录或历史任务；已受理任务继续按保存的规格查询、结算及退款。
- 普通视频菜单按当前账号权益过滤；读取失败不冒充免费套餐、不改写付费草稿，
  保持未确认状态并在重新聚焦/联网后重试。账号版本隔离及原有附件/草稿规则保留。
- 所有后台统计发送分支在持有 AnalyticsReport 行锁期间重新读取状态、租约及上下文，
  与撤回 UPDATE 串行；广告授权锁先于事件锁，发送期间不锁计费 User 行。
  撤回先完成即不再发送；已开始的有界发送完成后再确认撤回。保留8秒发送超时、
  重试/不确定收件隔离、浏览器随机撤回凭证及六个核心 GA4 事件含义。
  基础/广告撤回事务预算20秒、客户端等待30秒，覆盖正常慢发送；失败仍保留待撤回重试。
- 新增真实隔离 PostgreSQL 的扣费前拒绝、三类事件/登录与退出撤回、广告增强分支、
  陈旧租约、已开始发送及6.1秒慢发送回归；新增权益非法值/过期状态及前端读取失败
  保留1080P草稿、成功重试的回归。原问题及复查发现的两个兼容问题均先复现再修复。
- 实际验证：全量638项，636通过/2项真实Stripe环境跳过/0失败；新专项8项通过。
  TypeScript、design:check通过，lint 0错误/15既有警告；隔离源码快照生产构建通过。
  快照使用外部 node_modules 符号链接，Turbopack 因链接越过临时根目录拒绝构建，
  采用同版本 Next.js 的 `npm run build -- --webpack` 完成构建，无源码配置绕过。
- 内置浏览器已核对1440/390px匿名Home/Video入口、模型切换、菜单首次/关闭重开，
  Gemini/Kling的720P上限和图片4K保留。测试站清空Provider/Stripe/Blob密钥及GA开关，
  仅连接临时本地库；没有真实生成或收费。用户明确批准本地test-login后补完登录验收：
  Starter的Gemini/Kling最高720P；Pro可选1080P、关闭重开保留、切换模型不出现2K/4K；
  390px移动端及Home/Video入口一致。临时库最终Generation/CheckoutReservation/
  AnalyticsReport均0条；已退出测试账号并关闭临时站点及数据库。业务代码未额外改动。
- PRODUCT 已澄清模型能力与账号权益、扣费前授权及撤回串行验收，不新增迁移或事件。
  MP4 movie/track 时长不一致仍是待证实线索：未改解析规则，不能宣称上游少扣费或
  计费风险已修复；有效编辑列表、音轨尾部和时基兼容须在独立实证后处理。
  本轮未提交、推送或部署生产；真实Provider、GA收件、OAuth及生产运行仍未复验。

## 模型升级（2026-11-06，已发布）

- 用户批准开发 GPT Image 2.6 替换 2.5 及 Kling 4.0 首版，并明确要求 2.6 沿用
  2.5 每张 1K/2K/4K：2/3/5 积分。PRODUCT 6.4/7.3、结构化合同及
  [本轮验收记录](./docs/KIE-MODEL-UPGRADE-2026-11-06.md)已同步。
- 当前生产在售为 4 图片/6 视频：两版 2.6 取代 2.5，Kling 4.0 在视频列表末尾。
  直接图片默认 Nano Banana 2.1 保持，Agent 默认 2.6 Flare；套餐、数据库及 GA4 不变。
  2.6 使用含斜线的四个独立 Provider ID、最多16参考图、PNG；2.5 禁止新生成/报价，
  历史元数据与已受理任务保留，旧草稿/Reprompt/报价必须重选并重新确认。
- 2.6 四模式已通过模型页内嵌 API Reference 补齐合同证据；三个直接 docs/.md
  曾404。实时模型页与 Pricing 均为 Token 计费，搜索旧固定价格不能当作当前成本。
  用户固定价格不事后追扣，实际 Token 成本与毛利仍需真实账单核对。
- Kling 接入 reference-to-video：文字、普通图片/视频参考、720P/1080P、3–30秒。
  10图/5视频、10MB/文件、MP4、视频每段2–30秒且合计≤30秒；关键帧、主体、声音克隆
  未接入。有视频时成本按 D+max(V,D)，重新读取真实时长后比价，非法引用/过期报价
  扣费前拒绝。普通 Composer 与 Agent 报价显示素材编号，不把普通图暗中当首尾帧。
- Agent/内部模板默认改为新模型，已停用模板 HTTP 接口保持停用；Worker 优先解析
  已保存的模型，保证旧2.5接受过的输出不因默认值改变而换到2.6。
  长模型菜单重开时只滚动列表以显示选中模型，保留页面、参数与附件状态。
- 实际验证：全量524项，507通过/17环境依赖跳过/0失败；最终相关14项回归通过。
  tsc、生产build、design:check通过；lint 0错误/15既有警告。
  本地实际视频目录返回六模型和56个Kling规格；图片/视频匿名POST均401。
- 内置浏览器检查390/768/1440px的普通创作与Agent相关入口、菜单重开/刷新、
  2.6报价、Kling参数及编号。Agent使用只读本地模拟账号/会话，调用实际buildQuote，
  验证旧2.5按钮禁用、改选2.6后重报价；不是生产账号/真实Provider验收。
  本地服务器显式隔离业务库并清空Provider Key，未写真实账号数据、生成或收费。
- 用户已明确授权本轮提交、推送及生产部署。发布前源码与已验证快照一致；
  已通过现有 Flownana 项目的 main 自动 Production 发布，无数据库迁移。
  本轮源码文档、截图、日志与模拟代理位于忽略目录 `output/model-integration-20261106/`，
  不随Git克隆恢复；最终提交、部署与冒烟证据记录在 `output/releases/model-upgrade-20261106/manifest.json`。
- 业务源码 `abcdef9c632ea952a073fc279202b6b7788666f6` 已提交并推送；首个生产构建
  `dpl_DEqre2YhsuNrshKCBKVfpp4fzs9C` READY、构建约42秒，根域/www生产别名已切换。
  后续发布记录提交会再次自动构建，最终部署以 manifest 为准，业务代码一致。
- 生产 smoke:prod 全部通过；根域/www 视频目录均返回6模型、56个Kling规格、720P/5秒29积分。
  内置浏览器正式菜单、2.6四张4K=20、Kling默认720P/5秒=29核对通过。
  本次部署最近10分钟 error/fatal 聚合未返回记录，仅代表该短窗口；Drains接口仍404，配置未核实。
  生产回滚候选为发布前 `dpl_CuvpfPUa2B8ACHf5mNatuYkhXAWN`（源码5757a4e），未执行回退。
  尚需真实生成、账单/Token/毛利、输出尺寸/时长/音轨、失败退款、旧任务、真实上传/Assets
  和真机验收；真实付费测试预算仍需另行授权；生产发布已获授权。

## 当前生产与源码

- 用户已明确批准全部本地改动发布，包含目录整理、邮箱连接器删除、安全整改、
  Agent 限额及支付历史迁移；2026-11-04 已完成上线，随后又明确批准精简后的版本发布。
- 正式站 https://www.flownana.com 使用 GitHub main 自动构建发布，目标 Production / Next.js。
  源码与发布记录推送都会触发新构建；最终部署 ID、commit、构建及根域/www 回读结果
  统一保存到 `output/releases/cleanup-release-20261104/manifest.json`，不将旧暂存 ID 当作实时状态。
- 本次清理源码提交 `1b87309`；人工暂存验收产物 `dpl_E5FHif12TtzMykcSAU31sZCxYEVy`
  的 387 项上传源文件与独立快照逐项 SHA1 一致，构建约 28 秒；编译、TypeScript、
  正式 Stripe 商户和六个 Live Price 校验通过。后续发布记录提交只更新本文。
  与上一正式部署 BF3 的业务代码完全一致，差异仅文档与清理记录，无新数据库操作。
  之前全量业务发布源码为 `db5affe`，记录为 `cf38722`；本地仅 main。
- GitHub 此前 push 500 / 对象 API 502 故障已恢复；本轮普通快进推送成功，
  已将 cbad973 之后积压的提交及本次清理提交 1b87309 同步至远端 main，未强推。
- 本次先暂存 Production 构建，核对源文件及首页 200、账单接口应用层 401 后提升。
  暂存版本上线 smoke:prod 全部通过、短窗口 error/fatal 聚合无记录。GitHub 恢复同步后
  自动发布清理提交及后续记录；保留最新 main 自动构建，并在记录同步后核验该最终版本。
  自动审批拒绝回切旧暂存版本，未执行回退。最终冒烟与日志结果见上述 manifest。
  日志外送接口仍 404，配置未核实；未重跑浏览器或真实收费链路，临时源码目录已清理。
- 上一全量发布的 `output/releases/full-local-release-20261104/` 保留校验清单、
  迁移/测试/构建记录及经验证的增量 Git bundle（从 cbad973 至本次发布记录提交）。
  注册赠送、注册归因和登录弹窗三个旧发布目录中的补丁仍保留，用于重建回滚版本。
  这些目录被 Git/部署忽略，不随克隆恢复，也不等于远端备份。
- 2026-11-04 发布时的回滚基线为上一全量正式部署 `dpl_BF3hnpsF5r7jnJSUuzYcsKPR9c9e`。
  更早的隔离登录版本为 `dpl_DQtqt3re751bXRuF5hY2PnbX21aD`；不要回滚到临时维护部署
  `dpl_CcWdZqeVBEDkymiVxFp9XPzNHbAo`。新增表兼容旧代码，不通过删表回滚。

## 当前实现与边界

- Next.js 16 App Router、React 19、TypeScript、Tailwind、NextAuth v4、Prisma 5、
  Supabase、Stripe、Vercel Blob；版本以 package.json / 锁文件为准。
- `/` 为 Home，`/image`、`/video`、`/assets` 共用工作台；`/generate` 恢复模式；
  `/pricing` 跳转首页弹窗。旧 `/home`、`/ai-*` 为 404。音乐仅保留历史音频管理。
- 根 SessionProvider 唯一。公共登录入口先开站内品牌弹窗，Google 按钮才有界准备
  统计上下文并同页 OAuth；手机不挂载装饰图。取消保留草稿，登录成功不自动生成/付款。
  独立 Google popup 已撤回。登录入口验收见 [登录 QA](./docs/design/login-dialog-qa-20261102.md)。
- 注册赠送仅符合七地区及可信 IP 等资格的新账号：10 积分、同 IP 72 小时防重、
  30 天到期；不补发历史账号。2026-10-27 已上线，资格以 PRODUCT/服务端实现为准。
- 归因遵守 Reject/GPC/撤回/地区核验，六个核心 GA4 事件含义保留；失败继续登录，
  不补造历史来源。匿名撤回使用随机服务端浏览器凭证，不以 GA client ID 授权删除。
- 创作、付款、上传、私有草稿与缓存按账号 id + 注册时间隔离，操作携带预期账号。
  登录恢复/Allow 均校验账号版本。不确定请求不直接判失败，不自动重建上游任务。
- 当前已发布 4 个图片、6 个视频模型（见本轮升级）。
  退役模型保留历史兼容。共享模块定义能力与计价，
  [KIE 合同快照](./docs/KIE-MODEL-CONTRACTS.json)也是测试输入。
- 安全整改已发布：媒体解码/MP4/WAV 工作预算、共享检查租约、头像/上传预约及清理、
  许可/草稿账号绑定。原安全扫描为 failed/partial，不能宣称完整扫描通过。
- Agent 每日尝试上限免费 30 / 付费 300，完整回复仍 10/100，每分钟 6 次。
  成功/失败/停止均计尝试，幂等重放不重复计；UTC 跨日重置，删除会话不返还尝试。
- 私有邮箱连接器已按用户要求完全删除，不恢复或继续连接；网站 support 邮箱、DNS
  与 Contact 链接不受影响。

## 数据库与支付切换（2026-11-04 完成）

- 正式库 Supabase `kbpmirqktzxlpkfeuhtn`：当时 ACTIVE_HEALTHY / PostgreSQL 17.6。
  应用使用最小权限 flownana_app，Data API 关闭；重新启用前复核 RLS、权限及默认 ACL。
- 17:36（北京时间）确认暂停旧 Checkout/升级新建及月积分调度，等待超过 300 秒旧函数
  上限并核对无切换前应用事务；Webhook 处理与重试保留。
- 新建 CheckoutHistoryMigration / LegacyCheckout，启用 RLS，仅 flownana_app 有 DML
  及 Policy；anon/authenticated/service_role 无表权限。登记 20261024090000 迁移，
  核对既有 Live Price 约束并补齐 20261002231000 台账；未改价格、订阅或积分记录。
- 冻结边界 `2026-11-04T09:41:44.711Z`，完成 `09:42:45.565Z`；只读扫描 Live Stripe，
  在事务/游标锁中导入 3 条旧 Checkout，3 条账号版本匹配，唯一已付款项已有积分凭证。
  未发起付款、补发积分或补造归因。完整应用在导入完成后提升，购买/升级已恢复。
- 操作与验收见 [切换手册](./docs/operations/CHECKOUT-HISTORY-CUTOVER.md)。
  全部 18 个 Prisma 迁移必须保留，旧迁移仍是重建数据库的依据。

## 已完成验证

- 发布前隔离 PostgreSQL 17.11 完整重放 18 个迁移；623 项测试：621 通过、
  2 项真实 Stripe 环境跳过、0 失败。四份旧夹具按当前模型、价格和撤回凭证修正，
  不降低生产约束。外部收费调用均使用替身；临时 PostgreSQL 已停止并清理。
- 类型、build、design:check 通过；lint 0 错误 / 15 既有警告。上线 smoke:prod 通过。
- 正式浏览器 1440px 首页/登录、390px 登录/Pricing 正常，关闭重开通过，无横向溢出，
  桌面插画已加载、手机装饰图 DOM 为 0。未完成真实 OAuth、生成或支付。
- 发布时最近 10 分钟 error/fatal 聚合无记录，仅代表该短窗口；日志外送接口 404，
  未核实配置。安全 advisor 仅原 _prisma_migrations 无 Policy 的信息项。

## 本地精简（2026-11-04，整理后的源码已发布）

- 再次检查全部受版本管理文件、源码 import/动态引用、依赖、资源、文档及忽略目录；
  没有发现新的独立无引用源码模块，public 无完全重复文件。
- 删除 .next、TypeScript 增量文件、依赖缓存及已从锁文件移除的 framer-motion / motion-dom /
  motion-utils 安装残留；当前必需依赖保留，锁文件与业务代码未改。
- 删除 13 份旧文档/预览/流水账副本，历史保留于 Git 提交 35087da。
  archive 仅留 PRODUCT / DESIGN 仍引用的六份授权、合同与设计依据。
- 删除旧诊断脚本、重复及过期截图、未选设计稿、被完整发布替代的整理发布目录、
  已被 bundle 覆盖的重复 workspace.patch、Finder 杂项。
  保留选定登录参考稿、必要 QA 截图及发布恢复材料，同步导航、QA 引用与本文。
- 清理本轮已停止的临时测试库、二进制、包缓存、隔离发布/维护/重建目录和重复日志。
  项目内删除约 663 MiB，任务临时目录删除约 1.30 GiB，共约 1.94 GiB（按文件字节累计）。
- .env*、.vercel、数据库迁移、真实运行资源及历史兼容保留；不改产品、UI、埋点或平台配置。
  清缓存后 npm run dev 会重建；npm run start 前须先 npm run build。
- 本轮实际验证：517 项测试，500 通过 / 17 环境依赖跳过 / 0 失败；lint 0 错误 /
  15 既有警告，design:check、文档链接和 diff 检查通过。373 个业务、配置、测试与资源
  文件逐字节未变，Git bundle 验证通过。整理阶段未重建本地 build 或重跑浏览器；
  后续正式云端构建和发布验证见首节，本机 .next 未重新生成。

## 剩余风险与手动验收

- 完整 Google 回调、Pricing 套餐恢复、换号隔离、真实新注册赠送、GA4/Ads 收件与真机
  仍需人工验收；历史浏览器替身/视口检查不替代真实链路。
- 真实 Stripe/Webhook/年度 Cron、Blob 故障并发、Provider 输出/扣费/失败退款及历史任务
  生产结算尚有外部验收缺口；MP4 时长与实际计费差异待真实证据。
- 支付、Blob、数据库不构成单一事务；旧孤儿 Blob、丢失的扣费快照与历史来源不能自动重建。
  上游已受理但响应丢失时仍可能产生成本。
- 2026-11-29 用户删除旧固定测试站的 Supabase 项目。
  已回查组织项目列表，仅剩健康的正式库 `kbpmirqktzxlpkfeuhtn`，只读连接检查通过。
  同日按用户授权移除旧 Vercel 别名、对应 Preview 部署及 11 项旧站 Preview 专用变量，
  回读确认其余环境变量条目和正式域名的部署映射一致，旧域名返回 404，正式站匿名冒烟通过。
  旧 Stripe Sandbox webhook 已停用并回读。共享 Google OAuth 客户端的旧测试回调已移除，
  重新打开客户端已核实保存结果。Google 授权端点持续接受两个正式域名和 localhost 的回调，
  旧地址在保存后的短时复测中出现接受与拒绝两种结果，待全球传播收敛。
  本地测试使用隔离临时库，缺少 `FLOWNANA_TEST_DATABASE_URL` 时专项跳过，不用正式库替代。
- 2026-12-06 用户将独立 GA4 测试媒体资源移入回收站，
  截图显示该条目已划除。Vercel Production 回读确认 GA4 已启用，仍使用正式媒体资源
  `Flownana`（`208428049`）的网站衡量 ID `G-2PTWF8DJE2`。本次未验收真实事件收件。
- 2026-12-10 移除旧测试站的 GA 衡量 ID、测试 GA 调试分支、Preview 测试支付入口、
  对应变量模板和测试站手册。GA4 仅在正式环境使用正式衡量 ID，浏览器校验两个正式域名；
  Stripe 账单仅走正式环境的 Live 路径。现有正式事件、结账开关和历史账单约束保持一致。
  自动化测试使用本地隔离数据库和模拟传输验证正式规则。
  常规测试 533 通过、19 跳过、0 失败；在 UTC 的临时 PostgreSQL 重放 20 个迁移，
  受影响的数据库测试 47 项全部通过。类型检查、lint（12 条既有警告）、设计检查和本地构建通过。
- 2026-12-12 完成测试站专用源码清理。移除测试登录、测试账号自动建档与测试积分，所有环境使用 Google OAuth。
  删除三个专用测试文件，保留通用回归测试及本机历史补丁。旧 Stripe Sandbox webhook 删除后回读返回 404，
  两份本机环境文件已清理旧沙盒凭据和 Price 配置。旧 Google OAuth 回调复测已被拒绝。
  正式站仍指向 `dpl_FcckDY7ztJMFL3HGMi3Jp3XW5bgD` / `df529a4`，其中 GA4 已使用正式环境限制；
  本轮登录与 Stripe 源码清理仍在本地。按用户决定暂时保留 Vercel Preview/Development 的 12 条旧测试变量，回查确认全数在列。
  本轮常规测试 532 通过、17 环境依赖跳过、0 失败；类型、lint（12 条既有警告）、设计检查和构建通过。
  在 UTC 的临时 PostgreSQL 重放 20 个迁移并通过 47 项回归，归因对账查询的测试依赖数据库时区为 UTC。
  本地桌面与手机视口验证了视频页登录弹窗，登录提供方接口仅返回 Google，且本地授权请求保留定价返回地址。
  当前正式版 27 项匿名冒烟通过。真实 Google 登录、正式结账及 GA4 收件待手动验收。
- 真实凭据只存获批准的 .env* / 平台变量，不写入代码或文档；早期 Git 旧凭据已轮换/撤销。
  GitHub 同步已恢复；临时日志和本机忽略目录不能作为远端备份。
