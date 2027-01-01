# CLAUDE.md — BuildTrace / 汇办 · 项目总索引

> 这是给 **AI 编码/分析 agent（Claude Code、Cursor 等）自动读取的入口文件**。
> 读完本文件即可掌握项目全貌；需要细节时，按文末「阅读顺序」进入对应文件。

---

## 1. 一句话定位

**汇办（BuildTrace）**：把散在**邮件**和 **Excel** 里的杂事，自动收进一个团队共享的任务看板 —— 多任务追踪 + 多人协同更新。
英文品牌 **BuildTrace**，中文品牌 **汇办**，中英双语。

## 2. 核心机制（护城河，先读懂这个）

一切围绕「**模板**」展开。一个模板 = 5 样东西：

| 组成 | 说明 |
|---|---|
| 状态流水线 `statuses` | 任务按顺序流转的列（如：发现问题 → 出报价 → 等承办商报价 → 开工 → 完工） |
| 类型 `categories` | 任务分类（如：报价 / 施工 / 变更） |
| 处理者矩阵 `handlerMatrix` | `类型 × 状态 → 处理者`，状态流转时处理者自动切换 |
| 接受关键词 | 新邮件命中 → 生成**待确认草稿**（`inbox_item kind=create`），确认后入板 |
| 回复关键词 | 本方已发送的明确进度可自动移卡，外部回复在收件箱确认 |

关键规则：

- **状态流转的单一事实来源是 `applyStatusTransition`**（`lib/supabase.ts`），所有改状态的入口必须走它。
- 状态流转时，处理者 = `handlerMatrix[类型][新状态]`；矩阵未指派 → 回退给发布者。
- 外部承办商存 `ext:姓名` 字符串，不是 user_id（对方可能不是系统用户）。
- **回复关键词 → 目标状态** 优先手动配置，其次唯一同名列，明确工程短语也支持预设列。未映射时要求用户选列，不再默认加一。单个回复词可用 reviewOnly 开启「始终确认」。
- **接受关键词 → 起始列**：新邮件也可配置「起始状态」，默认第一列。
- 回复只查本次新增正文。可靠的唯一会话、已发送标记、明确的单一进度、允许自动处理的规则、目标向前且有单封邮件 ID 才能自动移卡。无关键词的中间回复可保留关联。草稿待确认期间的进度先暂存，入板后人工复核。
- 预设模板 5 套：通用待办 / 工程交付 / 销售跟进（中文）+ General Workflow / Construction Delivery（英文）。

## 3. 技术栈（精确版本）

| 层 | 选型 | 版本 |
|---|---|---|
| 框架 | Next.js（App Router） | 14.2.15 |
| UI | React / React DOM | 18.3.1 |
| 语言 | TypeScript | 5.9.3 |
| 后端 | Supabase（Postgres + Auth + Realtime + RLS） | @supabase/supabase-js 2.114.0 |
| 邮件接入 | **Aurinko** 统一邮箱 API（仅 Office365 / Outlook，OAuth；直接 fetch 调用，无 SDK 依赖）**主** + **Resend inbound**（转发兜底） | — |
| 支付 | **Stripe**（Hosted Checkout + webhook） | ^16.0.0 |
| Excel 导入 | SheetJS（`xlsx`） | 0.18.5 |
| 部署 | Vercel（前端）+ Supabase（后端） | — |

注意：**Gmail 已移除**，只接 Outlook（`lib/aurinko.ts` 里 `serviceType` 写死 `"Office365"`）。

## 4. 数据模型（8 张业务表 + 3 张辅助）

业务表（全部在 `db/schema.sql`，含 RLS + 索引 + 触发器）：

- `profiles` — 用户资料
- `workspaces` — 工作区
- `memberships` — 成员关系，角色 owner / admin / member / viewer
- `templates` — 模板（`workspace_id` 可空，null = 系统预设）
- `tasks` — 任务（含 `thread_id` 做邮件线程归属、`source` email/excel）
- `task_events` — 协同记录（谁、从什么状态→什么状态、时间；驱动「最后由谁更新」+ 详情时间线）
- `inbox_items` — 收件箱草稿（`kind` = create / reply）
- `email_accounts` — 收件邮箱（provider = outlook / forward）

辅助表：

- `webhook_log` — 调试：记录处理结果与回调，排查摄取链路的首选
- `subscriptions` — 订阅（`plan` free/personal/team、`stripe_subscription_id`、`stripe_customer_id`、`renews_at`、`status`）
- `paddle_events` — **遗留**（Paddle 已搁置，表未删）

## 5. 代码结构地图

```
app/
  layout.tsx         根布局（favicon / 语言）
  login/ onboarding/ 登录注册 + 建工作区
  board/             看板/表格双视图（最大最核心的页面）
  pricing/           定价页（Stripe 订阅）
  account/           账户页（套餐 + 剩余天数 + 续期）
  api/               全部后端路由（见下）
components/
  TemplateEditor.tsx 模板编辑器（流水线/矩阵/关键词）
  InboxDrawer.tsx    收件箱抽屉（连接邮箱 + 草稿确认）
  MembersModal.tsx   成员管理（座位限制）
  ExcelImportModal.tsx Excel 导入
lib/
  supabase.ts        admin/browser client、applyStatusTransition、handlerFor、seatLimit、createWorkspace
  email-ingest.ts    邮件摄取核心（供应商无关）
  mail-rules.ts      模板、收件箱预演与服务端共用的匹配规则
  aurinko.ts         Aurinko 客户端（authorizeUrl/exchangeCode/subscribeWebhook/fetch/normalize/verify）
  stripe.ts          Stripe 客户端
  api-auth.ts        authorize()：Bearer token + memberships 授权
  i18n.ts            中英双语词典
db/
  schema.sql         完整 SQL（可重复执行）
  cleanup-workspaces.sql
docs/ 01~06          PRD / 数据模型 / 摄取 / 后端 / 路线图 / 本地运行
public/
  landing-page.html  落地页（静态、双语、含产品截图轮播）
  privacy-policy / terms-of-service / refund-policy.html
  favicon.png + screenshot-1/2/3.png
task-tracker.html    1894 行高保真可点原型 = UX 规格参考
```

API 路由（16 个 `route.ts`）：
`billing` · `email/aurinko` · `email/aurinko/callback` · `email/inbound` · `import/excel` · `inbox` · `paddle/webhook`(遗留) · `stripe/checkout` · `stripe/webhook` · `tasks` · `tasks/[id]` · `tasks/[id]/status` · `templates/[id]` · `workspaces/[id]/members` · `workspaces/[id]/email` · `workspaces/[id]/email/connect`

## 6. 当前实现状态（截至 2026-12）

**已实现（全部）**

- 登录/注册（邮箱+密码，含「一人一工作区」幂等）
- 建工作区 + 预设模板克隆（`create_workspace` RPC）
- 看板/表格双视图 + 筛选/搜索/排序 + Realtime 实时刷新
- 状态流转 + 处理者矩阵自动切换（单一事实来源）
- 邮件摄取（Aurinko Office365 主 + Resend 兜底），仅 Outlook
- Excel 导入（列别名映射 / 去重 / 预览）
- 收件箱（确认 / 忽略 / 应用回复）
- 模板编辑器（流水线 / 矩阵 / 关键词，含「回复关键词→目标状态」「接受关键词→起始列」）
- 成员管理 + RLS + **座位限制**（free 0 / personal 2 / team 6 协作者，不含主号）
- 多人协作：工作台切换下拉（带角色标注）、在线头像圈（Supabase Realtime Presence，绿点=在线）、任务卡片「最后由谁更新」+ 详情活动时间线
- Stripe 订阅（Hosted Checkout + webhook，状态 active/canceled，含 plan + renews_at）
- 账户页 `/account`（邮箱 + 套餐 + 剩余天数 + 续期日期）
- 中英切换（落地页/登录/建工作区/定价跟随全局开关；看板跟随模板语言）
- favicon + 品牌 logo

**遗留 / 待办**

- **Paddle 已搁置未删**：`app/api/paddle/webhook/route.ts` + `paddle_events` 表仍在，不运行、不影响
- 邮件自动更新和人工复核都经过 `applyStatusTransition`。任务、事件和收件箱的更新仍分多步写入。
- 订阅「功能门禁」目前只做了**座位限制**，其余功能未按套餐限额
- WhatsApp / 照片追踪：第二增长曲线，暂缓

## 7. 关键架构决策与坑（复盘/经验价值）

1. **两对凭据别混**：`.env.local` 填的是 **Aurinko App 自己的** Client ID/Secret；Azure 应用的 Client ID/Secret 填进 **Aurinko 后台 → 该 App → Settings → OFFICE 365 页**。填反/填错 App 会报 `OAuthClientReg.notFound`。
2. **Aurinko 授权端点**：当前代码走 `POST /v1/auth/authorize`；官方较新文档提到 `authorizeUser`，若授权异常需核对。参数名是 `serviceType`（值 `Office365`），不是 `service`。
3. **邮件不会直接变任务**：接受关键词命中 → 进「收件箱」变**待确认草稿** → 用户点「确认入板」→ 才变成任务。测试时别只盯着看板。
4. **Stripe webhook 事件顺序坑（已修）**：`customer.subscription.created` 会带 `incomplete`，会覆盖掉 `checkout.session.completed` 写好的 `active`。修法：补处理 `invoice.paid`（= `invoice.payment_succeeded`）写 active，`updated` 时跳过 incomplete。
5. **Realtime 要手动开**：Supabase 后台 → Database → Replication，`tasks` 和 `task_events` 两表需开 Realtime，否则实时刷新和「最后由谁更新」不生效。
6. **迁移只做加法**：所有 SQL 迁移都是 `add column` / `alter column drop not null`，从不删数据。
7. **`auth.users` 只读**：代码从不写/删用户账号，账号由 Supabase Auth 托管；`user_id` 是 uuid，不是邮箱前缀/数字。
8. **座位规则**：座位数 = 协作者数（不含主号）。`SEAT_LIMITS` 在 `lib/supabase.ts`（personal=2 / team=6 / free=0）。
9. **favicon 来源**：根目录 `buildtrace图标.png` → 复制为 `public/favicon.png`（用英文名避免 URL 问题）。
10. **轮播图用英文文件名**：`public/screenshot-1.png / screenshot-2.png / screenshot-3.png`（避免中文 URL 编码问题）。

## 8. 环境变量清单

```
SUPABASE_URL
SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
AURINKO_CLIENT_ID          # Aurinko App 自己的 Client ID（不是 Azure 的）
AURINKO_CLIENT_SECRET
AURINKO_WEBHOOK_SECRET     # Aurinko Signing Secret，处理邮件事件必填
STRIPE_SECRET_KEY          # sk_live_ / sk_test_（标准 Secret key，非 rk_ 受限密钥）
STRIPE_WEBHOOK_SECRET      # whsec_（须与 STRIPE_SECRET_KEY 同环境：live 配 live）
RESEND_API_KEY             # 兜底方案，可选
```

- 生产环境在 **Vercel → Settings → Environment Variables**，改完需 Redeploy。
- 本地在 `.env.local`（git 忽略）。

## 9. 如何跑起来

见 `docs/06-run-locally.md`。核心三步：装依赖 → 填 `.env.local` → `npm run dev`。
数据库先跑 `db/schema.sql`（可重复执行）。上线 = `git push origin main`（Vercel 自动部署）。

## 10. 给新 AI agent 的阅读顺序

1. **本文件**（CLAUDE.md）—— 全貌
2. `docs/01-prd.md` —— 对齐「做什么」
3. `docs/02-data-model.md` + `db/schema.sql` —— 数据长什么样（schema.sql 是地面真相）
4. `docs/03-ingestion.md` + `lib/email-ingest.ts` —— 护城河（邮件摄取）
5. `docs/04-backend.md` —— API + 鉴权
6. `lib/supabase.ts` —— 核心逻辑（状态流转 / 座位 / 工作区）
7. `app/board/page.tsx` —— 最核心的页面
8. `task-tracker.html` —— UX 规格（视觉/交互参照）
9. `docs/05-roadmap.md` + `docs/06-run-locally.md`

> ⚠️ 文档（docs/）可能滞后于代码几处：Paddle→Stripe 切换、座位限制、账户页、回复/接受关键词目标状态等最近功能，**以代码为准**，本文档第 6、7 节为最新状态。
