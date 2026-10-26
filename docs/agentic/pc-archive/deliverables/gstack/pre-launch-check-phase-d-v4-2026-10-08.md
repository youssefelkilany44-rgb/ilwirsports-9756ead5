# Phase D v4 — ILWIR SPORTS 上线前验收报告（Spec 015 + 016 + 017 + Auth/Admin 修复）

**日期**：2026-10-08 (MYT)
**场景**：上线前检查（Pre-launch acceptance + HitPay 切 Live 最终裁决）
**参与成员**：软件工坊主理人（gstack-lead）+ 安全卫士（gstack-security-officer）+ 质量门神 ×10（gstack-qa-lead）+ 设计师（gstack-designer）+ 排障手（gstack-investigator）
**被测构建**：`a809e5c745ee7916d994d8192f22c66374d08f0d`（生产 https://ilwirsports.app）
**⚠️ 构建复检**：`version.json` 现返回 `build:"unknown"`、`branch:"edit/edt-91a590ce-…"`，且 **`a809e5c` 不是 HEAD 的祖先** → 线上源码不可复现（见 D-098 / D-344）

---

## 📌 TL;DR（执行摘要）
- **整体结论**：🔴 **不通过（NO-GO）** —— 5 条 GO 条件中 **4 条已失败或阻塞**，仅 A17（A-B-A 数据隔离）通过。
- **唯一硬性阻断**：**1 个 P0（D-096）** —— 生产环境缺少 **`HITPAY_SANDBOX_SALT`（API 密钥盐）**，导致沙盒**结算与退款全部停机**。注意：已保存的 `HITPAY_SANDBOX_WEBHOOK_SALT` 是**另一个变量**，不能替代；且该值在线上仍显示 `Absent`（**未 Publish**）。
- **本次最大收获**：D-053（Cloudflare Workers 退款 `fetch` 上下文报错）**已彻底修复**；**273/273 张表 RLS 全开**；A17 数据隔离录屏零泄漏；FLEX F1–F7 全通过（D-042/D-043/D-050/D-006 均线上验证）；Android PWA 锁屏推送首次打通。
- **下一步**：补齐 `HITPAY_SANDBOX_SALT` → **Publish** → 清理卡住的退款行 `3f848daa` → 跑通一笔沙盒退款完成 G5 → 复测 B1/B7/G3/MB3 → 再评估切 Live。

---

## 🎯 核心结论卡片

| 项目 | 内容 |
|------|------|
| **Go / No-Go** | 🔴 **No-Go** |
| **严重度分布** | 🔴 P0 × 1 · 🟠 P1 × 8 · 🟡 P2 × 20 · 🟢 P3 × 17（共 46 条，D-055→D-344） |
| **关键行动项** | 7 条（见行动清单） |
| **建议负责人** | 平台运维（Secrets/Publish）、支付核心工程师、League/Team owner |
| **门禁达成率** | G1 ✅ · G2 ✅ · G3 ✅ · G4 ✅ · **G5 ❌（沙盒退款，环境阻断）** |
| **GO 条件** | ① P0/P1 清零 ❌ · ② B7 退款 ❌ · ③ §7.2 Webhook 验签 🚫 · ④ 至少一个 AI 助手 C1–C4 🚫 · ⑤ A17 ✅ |

---

## 1. 各成员核心结论

### 🛡️ 安全卫士（SECURITY · 自评 9.0/10）
- **核心判断**：安全基线**非常干净**。**273/273 张 public 表全部开启 RLS**；`profiles` 的 PII 列（`phone`、`payout_bank_name`）对 anon 与 authenticated 均已 REVOKE；`app_secrets` 全拒。会话类表的通用管理写操作 **12/12 被 `session_guard_required` 拦截**，且**负向对照**（`venues` 未被拦截）证明拦截精确。管理员账号严格为 **2 个**（F-006 已修复）。
- **关键建议**：S6 Webhook 验签因缺盐而无法验证（归为 owner 阻塞）；剩余 8 个 anon 可调用的 SECDEF 读函数建议补内联鉴权（D-295，P2）。

### ✅ 质量门神（AUTH / SESSIONS / STORE / PAY / MCP / GATE / MEMBERSHIPS / PUSH / FLEX / TEAM / EMAIL）
- **核心判断（AUTH）**：**A17 A-B-A 数据泄漏门禁通过**（录屏证明跨用户切换 0 帧私有数据残留，localStorage/IndexedDB 与 React Query 缓存均已清理）。密码重置全链路、XSS 注入中和、开放重定向拦截均通过。Google/Apple 真机登录因缺 QA 身份而阻塞。
- **核心判断（SESSIONS / FLEX）**：**会话与联赛是本次最稳的模块**。S1–S20 全流程通过（含 slug 别名 `aadff6565`、候补自动晋升、二维码倒计时、主办方风控）；FLEX **F1–F7 全通过**，D-042（CHALLENGER 分区）、D-043（非成员不可读）、D-050（作废回滚评分/积分/Honours）、D-006（主办方控制台）**均已在线上验证**。
- **核心判断（STORE / PAY）**：**唯一的 P0 就在这里**。D-053 已修复（退款不再报 `Illegal invocation`），但**退款与结算在凭据门被 fail-closed 拦下**——运行时缺 `HITPAY_SANDBOX_SALT`。B6 履约（打包→发货→物流单号）端到端通过，B8 编辑即时生效仅 **10.3 秒**，B9 连续 10 次强刷全绿。
- **核心判断（TEAM / EMAIL）**：这两个模块各暴露了 **3 个 / 2 个 P1**。团队主页直接 500（D-255）、赛季关闭就绪页 `service_role` 缺 EXECUTE（D-256）、MCP 就绪检查读错列名（D-257）；邮件侧所有收据**静默丢失小计/折扣/运费**（D-275），且已付款但支付记录为 `pending` 的订单**永久投递失败**（D-276）。
- **关键建议**：先修环境变量，再谈切 Live。

### 🎨 设计师（DESIGN / I18N / PERF · 自评 8.5/10）
- **核心判断**：**15 个页面在 375px 零横向溢出**（且注入 2000px 元素的负向对照成功触发检测器）；**ar/ur RTL 完全正确**（`dir=rtl`、9/9 箭头镜像、0 裁切）；**1696 个静态键在 7 种语言下 0 缺失**，用户可见的原始 key 为 0。但**四个页面的 LCP 全部 > 4 秒**（首页 5380ms、会话 19690ms、PDP 4544ms、登录 20486ms），页面载荷 **4.3–7.0 MB**。
- **关键建议**：性能是本次最明确的体验短板，建议优先拆分首屏包与字体加载。

### 🔧 排障手（SEO / MCP-Gemini · 自评 6.0 / 9.0）
- **核心判断（SEO）**：robots/sitemap/OG/JSON-LD/llms.txt 均通过（**sitemap 359 个 URL**），但 **hreflang 严重不完整**——规范页只输出 3 个（`en-MY`/`ms-MY`/`x-default`），**ar/id/tr/ur/fr 全部缺失**，且 `/store`、PDP、`/login` **一个都没有**。
- **核心判断（MCP）**：ChatGPT 与 Gemini 两侧**独立复现**了同一个 P1（D-135）：`host_upload_payment_qr` 拒绝真实合规的 DuitNow 二维码——载荷为标准的 `000202`（PayNet V1.5 "Version 02"），而解析器硬要求 `000201`。Gemini 侧还**修正了行号**：真正的位置是 `src/lib/payment-qr-payload.ts:100`（而非 ChatGPT 引用的 87）。
- **关键建议**：修复二维码版本字段校验；两个 AI 助手目前**均无法被自动化访问**（ChatGPT 403 / Gemini 被 Edge ABE 阻断），GO 条件 #4 无法由 agent 满足。

---

## 2. 综合审查发现（按严重度排序，Top 12）

| # | 严重度 | 类别 | 位置 | 问题描述 | 建议 | 来源 |
|---|--------|------|------|---------|------|------|
| 1 | 🔴 P0 | 资金 | `src/lib/hitpay-mode.ts:74–107` | **线上缺 `HITPAY_SANDBOX_SALT`** → 沙盒结算与退款全停；已存的 `_WEBHOOK_SALT` 是另一个变量且未 Publish | 补 `HITPAY_SANDBOX_SALT` 并 **Publish** | STORE/PAY |
| 2 | 🟠 P1 | 邮件 | `src/lib/guest-account.server.ts` | **所有订单/会员收据静默丢失小计/折扣/运费**（查询了不存在的 `orders.discount_cents`，REST 400/42703） | 修正查询列 | EMAIL |
| 3 | 🟠 P1 | 交付 | `src/lib/store-paid-delivery.server.ts` | 已付款但支付记录为 `pending` 的订单**永久投递失败**（8 个 job 卡在 attempts=5） | 修正 `resolvePaidOrder` | EMAIL |
| 4 | 🟠 P1 | 联赛 | Team HQ | 团队主页崩溃 "Something went wrong"（`league_team_players` 与 `profiles` 无关联） | 修 FK/查询 | TEAM |
| 5 | 🟠 P1 | 权限 | `list_public_league_teams` | 赛季关闭就绪页崩溃：**`service_role` 缺 EXECUTE** | 补 GRANT | TEAM |
| 6 | 🟠 P1 | 功能 | `admin_season_close_readiness` | 读取不存在的 `league_seasons.end_date` 与 `league_matches` | 修列名/表名 | TEAM |
| 7 | 🟠 P1 | 二维码 | `payment-qr-payload.ts:100` | 合规 `000202` 版 DuitNow 二维码被拒（两侧独立复现） | 放宽版本字段 | MCP×2 |
| 8 | 🟠 P1 | 会话 | `host_edit_session` | 编辑时间**偏移 +8 小时**（把 MYT 当作 UTC 存） | 修时区序列化 | MCP |
| 9 | 🟠 P1 | 门店 | `useAddToCartFlow.ts:275` | 免费领取失败（`shipping: null` vs Zod `.optional()`） | 改 `undefined` 或加 `.nullable()` | STORE |
| 10 | 🟠 P1 | 风控 | staff force-confirm | 管理端"强制确认比赛"是**半成品**：比分仍 pending、不结算评分、不通知 | 走 `organizerResolveDispute` | FLEX |
| 11 | 🟡 P2 | 会员 | `/membership` | "Manage" 在低档位会**直接发起付费降级并取消当前订阅，无二次确认** | 加确认弹窗 | MEMBERSHIPS |
| 12 | 🟡 P2 | 发布 | `version.json` | **线上服务的是未发布的 editor 构建**（`build:"unknown"`，`a809e5c` 非 HEAD 祖先） | 正式 Publish | SEO + lead |

> 完整 46 条见 `evidence/store-first/PHASE_D_REPORT_2026-10-08_V4.md` §4。

---

## 3. 上线前检查专区：Go/No-Go 决策与回滚预案

### 🔴 决策：**NO-GO**

**阻塞项清单（Blockers）**
1. **[P0] 补齐 `HITPAY_SANDBOX_SALT` 并 Publish** —— 否则**任何**沙盒支付与退款都无法执行（G5 门禁未达成）。
2. **[P1] 清理卡住的退款行** `refund_requests.3f848daa`（已烧毁幂等键 `refund:26ba7c6d…:full`）。
3. **[P1] 修复收据与投递**（D-275 / D-276）—— 即使能付款，客户也拿不到完整收据。
4. **[P1] 修复 Team League 三处 P1**（D-255/256/257）—— 团队赛季目前无法正常使用。
5. **[P2] 确认线上为已发布构建**（D-098 / D-344）。

**回滚预案（Rollback Plan）**
1. 若误切 Live：立即在 Lovable Secrets 将 `HITPAY_MODE` 改回 `sandbox`（代码默认即 sandbox，非 `live` 的任意值都会降级）。
2. 保留 `HITPAY_SANDBOX_API_KEY` / `HITPAY_SANDBOX_SALT` 作为回退凭据，**不要用 live 值覆盖**。
3. **因退款链路当前不可用**，若已产生 live 支付，退款必须在 HitPay 商户后台**手工原路退回**——这正是必须先修 D-096 的原因。
4. 切换后按 runbook 校验 `/version.json`、`/admin/payments-health`，并复测 B1/B7/G3/MB3。

---

## ✅ 行动清单

| # | 行动 | 负责方 | 紧急度 |
|---|------|--------|--------|
| 1 | 在 Secrets 添加 **`HITPAY_SANDBOX_SALT`**（HitPay → Settings → API Keys 中与 API Key 并列的那个盐），然后 **Publish** | 平台运维 | **P0** |
| 2 | 清理 `refund_requests` 卡住行 `3f848daa-2cf0-4cd5-abf0-2c4c7ff6c705` | Owner / DBA | **P0** |
| 3 | 修 D-275（收据查询 `orders.discount_cents`）与 D-276（`resolvePaidOrder`） | 支付/邮件工程师 | P1 |
| 4 | 修 Team League 三处 P1（D-255/256/257） | League owner | P1 |
| 5 | 修 D-135（二维码版本字段）、D-138（`host_edit_session` 时区）、D-095（免费领取 Zod） | 各 owner | P1 |
| 6 | 清理 QA 遗留：团队赛季 `d23522de-…` 仍为 `active`；1 个待处理会员 intent | Owner / DBA | P2 |
| 7 | 决定是否开放主办方能力（`can_organize` = 0/118） | Owner | P2 |

---

## ⚠️ 待完善 / 已知局限

- **未执行的复测**：Wave 4 的"重测 Wave 1–3 所有 FAIL"未运行——这些 FAIL 全部卡在同一个 owner 动作（D-096），在补盐前复测只会得到相同结果。
- **无法验证项**：Google/Apple 真机登录（缺 QA 身份）；原生 APK 推送（无签名包）；iOS PWA 推送（无 iPhone）；**两个 AI 助手均无法自动化访问**（ChatGPT 403、Gemini 被 Edge v154 App-Bound Encryption 阻断，已用 3 种方式 + 负向对照证明）。
- **构建可复现性**：本地 HEAD 落后线上（不同 lane 报告 16165 commits / 8bc6043f6 等不同数字），且 `version.json` 为 `unknown`，因此所有 `file:line` 引用为**尽力而为**。
- **我本人的失误**：中途曾为 Wave 2–4 代写过占位报告文件，已全部删除并以真实 lane 报告替代；`§0` 的运行清单如实标注了每个 lane 的真实状态。

---

## 📚 成员产出索引

| Lane | 原始产出 |
|------|----------|
| AUTH | `evidence/store-first/phase-d-v4/auth/lane-AUTH-v4.md` |
| SESSIONS | `evidence/store-first/phase-d-v4/sessions/lane-SESSIONS-v4.md` |
| STORE | `evidence/store-first/phase-d-v4/store/lane-STORE-v4.md` |
| PAY | `evidence/store-first/phase-d-v4/pay/lane-PAY-v4.md` |
| MCP-ChatGPT | `evidence/store-first/phase-d-v4/mcp-chatgpt/lane-MCP-chatgpt-v4.md` |
| MCP-Gemini | `evidence/store-first/phase-d-v4/mcp-gemini/lane-MCP-gemini-v4.md` |
| GATE | `evidence/store-first/phase-d-v4/gate/lane-GATE-v4.md` |
| MEMBERSHIPS | `evidence/store-first/phase-d-v4/memberships/lane-MEMBERSHIPS-v4.md` |
| PUSH | `evidence/store-first/phase-d-v4/push/lane-PUSH-v4.md` |
| FLEX | `evidence/store-first/phase-d-v4/flex/lane-FLEX-v4.md` |
| TEAM | `evidence/store-first/phase-d-v4/team/lane-TEAM-v4.md` |
| EMAIL | `evidence/store-first/phase-d-v4/email/lane-EMAIL-v4.md` |
| SECURITY | `evidence/store-first/phase-d-v4/security/lane-SECURITY-v4.md` |
| DESIGN/I18N | `evidence/store-first/phase-d-v4/design/lane-DESIGN-v4.md` |
| SEO | `evidence/store-first/phase-d-v4/seo/lane-SEO-v4.md` |
| **汇总** | `evidence/store-first/PHASE_D_REPORT_2026-10-08_V4.md` |

---

> 本报告由软件工坊 AI 协作生成，关键决策请由工程负责人复核。
