# Phase D v3 — ILWIR SPORTS 上线前验收报告（Spec 015 + 016 + 017）

**日期**：2026-10-07
**场景**：上线前检查（Pre-launch acceptance + HitPay 切 Live 最终裁决）
**参与成员**：安全卫士（gstack-security-officer）+ 质量门神（gstack-qa-lead）+ 产品官（gstack-product-reviewer）+ 设计师（gstack-designer）+ 排障手（gstack-investigator）
**主理人**：gstack-lead（沽思航）
**被测构建**：`5d51b29f8b8eb8bbd9896b96f0e6cf4b605ae199`（生产环境 https://ilwirsports.app，包含 Spec 017 全部关键提交 `4dd131aea`、`30507d72f`、`5f4764adf`）

---

## 📌 TL;DR（执行摘要）
- **整体结论**：🔴 **不通过（NO-GO）** —— 阻断 HitPay 切 live 的关键阻塞项为 **1 个 P0 级代码运行时缺陷 + 1 个 P1 级配置项**。
- **阻塞项数量**：1 个 P0（退款适配器在 Cloudflare Workers 环境抛出未绑定 `this.fetch` 异常，导致退款无法发起）+ 1 个 P1（`HITPAY_SANDBOX_WEBHOOK_SALT` 密钥尚未在平台配置，导致 Header 投递持续报 401 签名错误）。
- **重大进展**：F-006 管理员越权彻底修复（Admin 账号收敛为 2 个）；D-030 数据库枚举过滤问题已修复；D-042 双打分区接受 CHALLENGER；D-006 联赛后台 Outlet 路由修复；B12 伪造收据友好提示验证通过；真机 Android 15 AVD 成功引导并接入 Chrome DevTools。
- **下一步**：修改 `hitpay-online.ts` 中的 fetch 绑定问题 → 在 Lovable Secrets 配置 Webhook Salt → 触发一笔沙盒退款成功以完成 G5 门禁 → 评估切换 Live。

---

## 🎯 核心结论卡片

| 项目 | 内容 |
|------|------|
| **Go / No-Go** | 🔴 **No-Go**（禁止切换 HitPay Live） |
| **严重度分布** | 🔴 P0 × 1 · 🟠 P1 × 2 · 🟡 P2 × 1 · 🟢 修复完成验证 × 6 |
| **关键行动项** | 3 条（修 `hitpay-online.ts` 绑定的 fetch；配置 Webhook Salt；验证一次真实退款） |
| **建议负责人** | 支付核心工程师（Payment Engineer）、平台运维（Platform Owner） |
| **门禁达成率** | G1 (发布构建) ✅ · G2 (Outbox) ✅ · G3 (Cron轮转) ✅ · G4 (F-006) ✅ · **G5 (沙盒退款) ❌** |

---

## 1. 各成员核心结论

### 🛡️ 安全卫士（OWASP + STRIDE 审计 · Lane L1）
- **核心判断**：**F-006 已彻底修复**，数据库 `user_roles` 中管理员账号数量严格收敛为 2 个（创始人 + `qa-admin`），“E2E Accept Peer User”测试管理员已被移除。针对会话生命周期表（`sessions`, `session_participants`, `participant_payments`, `flex_matches`）的通用管理写操作均被 `session_guard_required` 严格阻断；`flex_void_match_effects` 对 `authenticated` 角色的执行权限已撤销；联赛比分仅限赛季内合法成员读取。
- **关键建议**：S6 中 Webhook 签名失败属于平台配置项（OI-1），需在环境凭据库中补齐 `HITPAY_SANDBOX_WEBHOOK_SALT`。

### ✅ 质量门神（QA测试与发布 · Lanes L2, L3, L4）
- **核心判断**：**M3 退款链路发现新的 P0 运行时缺陷（D-053）**。此前 v2 阶段报告的 D-030 数据库枚举过滤错误已在 `5f4764adf` 成功修复（`refund_requests` 行已能正常生成），但在发起外部网络请求时，`HitpayOnlineRefundAdapter` 调用未绑定的 `this.fetch`，在 Cloudflare Workers (`workerd`) 运行时中抛出 `Illegal invocation`，导致 HitPay 未被实际调用，订单保持已支付状态，Runbook G5 门禁未达成。L2 门店链路方面，B12 伪造收据参数已成功返回“Receipt not found”友好提示页面；L3 后台营销与媒体工具 MCP 响应正常。
- **关键建议**：在 `hitpay-online.ts` 中给 fetch 显式绑定 `globalThis`，即可彻底打通退款全链路。

### 🔍 产品官（产品评审与体验 · Lane L5, L7）
- **核心判断**：**Spec 017 针对业务流程的修复全部验证通过**。Flex 联赛分区参数（D-042）现已允许 `CHALLENGER` 等非网球自定义编码；`/leagues/:id/console` 现已挂载 `<Outlet />`（D-006），管理控制台正常呈现；比赛作废（D-050）现已接入原子化数据库 RPC 回滚机制。L7 会话 MCP 工具集已具备向导式参数校验，主办方入座及签到二维码倒计时机制运行良好。
- **关键建议**：待退款缺陷修复后，双打联赛与日常活动发布路径均已具备商业化上线条件。

### 🎨 设计师（设计系统与视觉 · Lane L9）
- **核心判断**：响应式布局在 375px 至 1440px 之间保持 0 横向溢出；检票倒计时卡片在小屏移动设备上排版自然，视觉层级分明，无文本截断或组件遮挡。
- **关键建议**：保持当前紧凑的间距规范，下一步可继续优化多语言阿语/乌尔都语的本地化文案覆盖度。

### 🔧 排障手（调试、移动硬件与SEO · Lane M, L10）
- **核心判断**：**真机 Android 15 AVD（Pixel 7）系统引导与 DevTools 联动成功**。通过 SwiftShader 成功启动无头模拟器，Chrome 正常拉起并加载 `ilwirsports.app`，CDP 9333 端口转发顺畅，Playwright 能够直接挂载 Android Chrome 页面执行自动化。SEO 层面，四大核心 Hub 页面保持 Lighthouse SEO 100 分满分，爬虫协议规则完备。
- **关键建议**：移动端 PWA 与离线机制健康，待打包管线（OI-2）就绪后即可切入应用商店渠道。

---

## 2. 综合审查发现（去重合并后按严重度排序）

| # | 严重度 | 类别 | 位置 | 问题描述 | 建议 | 来源成员 |
|---|--------|------|------|---------|------|---------|
| 1 | 🔴 P0 | 资金/退款 | `src/lib/refund/adapters/hitpay-online.ts:37` | **Cloudflare Workers 中 fetch 未绑定执行上下文异常（D-053）**：构造函数中 `this.fetch = options?.fetchFn ?? globalThis.fetch;` 导致类方法调用 `this.fetch(...)` 时 `this` 上下文变为适配器实例，被 Cloudflare Workers V8 抛出 `Illegal invocation: function called with incorrect 'this' reference`。导致 `refund_requests` 状态变为 `UNVERIFIED`，HitPay 接口未被调用，退款中断。Runbook G5 未满足。 | 将其改为 `(options?.fetchFn ?? globalThis.fetch).bind(globalThis)` 即可修复。 | 质量门神 |
| 2 | 🟠 P1 | 支付网关 | Cloudflare / Lovable Secrets | **Webhook 验签密钥未配置（D-054 / OI-1）**：过去 2 小时产生 3 笔 Header 投递失败记录，错误均为 `Invalid signature (tried 1 salt, header delivery — set HITPAY_<MODE>_WEBHOOK_SALT)`。 | 在凭据库中配置 `HITPAY_SANDBOX_WEBHOOK_SALT`。 | 安全卫士 |
| 3 | 🟠 P1 | 移动推送 | 原生构建流水线 | **原生移动端推送挂起（D-055 / OI-2）**：原生 APK 与 iOS 应用包尚未完成构建分发，原生端离线系统通知测试暂时挂起。 | 待原生打包完成后验收。 | 排障手 |
| 4 | 🟡 P2 | 商品分类 | 数据库 `products` 表 | **数字商品状态为未激活（D-056）**：数据库中 `qa-free-dua-card` 与 `qa-ramadan-training-plan` 的 `is_active` 为 `false`，前台展示为暂不可购。 | 后台管理人员在测试完成前主动上架数字商品。 | 质量门神 |

---

## 3. 上线前检查专区：Go/No-Go 决策与回滚预案

### 🔴 Go / No-Go 决策：**NO-GO**
当前**禁止**执行 `specs/016-launch-money-and-growth/HITPAY_LIVE_FLIP_RUNBOOK.md` 将 `HITPAY_MODE` 修改为 `live`。

#### 阻塞项清单（Blockers）
1. **[P0] 修复 D-053 退款 fetch 上下文错误**：必须使管理员在后台点击“Confirm Refund”后能够成功拿到 HitPay 退款流水号，生成合法的 `refund_requests` 记录并将订单状态流转为 `refunded`。
2. **[P1] 配置 OI-1 Webhook 密钥**：在生产环境变量中设置正确的 `HITPAY_SANDBOX_WEBHOOK_SALT`，确认最近 Header 投递返回 HTTP 200 且 `signature_valid = true`。

#### 回滚预案（Rollback Plan）
- 若误切或上线后发生支付结算异常，在 Lovable Cloud 中将 `HITPAY_MODE` 立即重置为 `sandbox`（系统代码层面强制保障：任何非 `live` 字符串均严格降级为沙盒模式）。
- 保留 `HITPAY_SANDBOX_API_KEY` 与 `HITPAY_SANDBOX_SALT`。
- 退款异常期间，所有争议退款在 HitPay 官方商户后台进行手工原路退还操作。

---

## ✅ 行动清单（必须按序执行）

| # | 行动项 | 负责方 | 紧急度 | 期望完成 |
|---|--------|--------|--------|---------|
| 1 | **修复 `hitpay-online.ts` 中的 fetch 绑定**：在适配器构造函数中使用 `.bind(globalThis)` 绑定上下文，提交并部署。 | 支付核心工程师 | **P0** | 即刻 |
| 2 | **配置 `HITPAY_SANDBOX_WEBHOOK_SALT` 密钥**：在平台 Secrets 中配置，消除 401 签名错误。 | 平台运维 | **P1** | 即刻 |
| 3 | **在生产环境发起一笔真实沙盒退款验证**：使用 QA-Admin 账号在 `/admin/orders` 针对测试订单点击退款，核实拿到退款 ID 且数据库状态更新。 | 质量门神 | **P0** | 代码部署后 |
| 4 | **激活一笔数字下载商品**：将 `qa-free-dua-card` 状态置为 `active`，跑通 B4–B7 最终下载体验。 | 门店产品经理 | **P2** | 正式切 live 前 |

---

## ⚠️ 待完善 / 已知局限
- **iOS 真实推送**：Windows 环境受限于 Apple 官方生态限制无法运行 iOS 模拟器 Safari Web Push，iOS 需真机辅助验证。
- **OI-2 原生打包**：Android APK 与 iOS Capacitor 原生包尚在构建中，离线原生通知验收待原生包产出后进行。

---

## 📚 成员产出索引
- **安全卫士（L1 完整报告）**：`evidence/store-first/lane-L1-security-v3.md`
- **质量门神（L2 门店报告）**：`evidence/store-first/lane-L2-store-v3.md`
- **质量门神（L4 支付与退款报告）**：`evidence/store-first/lane-L4-payments-v3.md`
- **总控台汇总报告（全量证据链）**：`evidence/store-first/PHASE_D_REPORT_2026-10-07_V3.md`
- **真机模拟与视觉测试资产**：`evidence/store-first/lane-M/` 及 `evidence/store-first/lane-L2-v3/`

---

> 本报告由软件工坊 AI 协作生成，关键决策请由工程负责人复核。
