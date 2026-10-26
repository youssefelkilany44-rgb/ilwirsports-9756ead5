# Phase D v2 — ILWIR SPORTS 上线前验收报告（Spec 015 + 016）

**日期**：2026-10-06
**场景**：上线前检查（Pre-launch acceptance + HitPay 上线 GO/NO-GO）
**参与成员**：安全卫士（gstack-security-officer）+ 质量门神 ×4（gstack-qa-lead）+ 产品官 ×2（gstack-product-reviewer）+ 排障手 ×2（gstack-investigator）+ 设计师（gstack-designer）
**主理人**：gstack-lead（沽思航）
**被测构建**：`57b536b9c3f717966dc7ad432025f5560cff9c18`（生产 https://ilwirsports.app，== `origin/main -1`）

---

## 📌 TL;DR（执行摘要）

- **整体结论**：🔴 **不通过（NO-GO）** —— HitPay 切换 live 前存在 **3 个 P0 + 16 个 P1** 未解决。
- **阻塞项数量**：3 个 P0（退款链路断裂、F-006 测试账号仍持管理员权限、Flex 双打赛季不可报名）；关键 P1 含媒体/资产发布管线断裂、HitPay webhook 全部 401。
- **已完成**：10/10 泳道全部交付证据；沙盒模式三重确认；B3 实物订单已付款（`9383d36c`）；M1 三档会员全部激活并有 DB 证据；M2 双击去重（F-008）通过；编辑即时生效 15.7s。
- **下一步**：修 D-030（退款枚举）→ 清 F-006 管理员 → 修 D-037（媒体管线）→ 配 webhook salt，然后重跑 L1–L4。

---

## 🎯 核心结论卡片

| 项目 | 内容 |
|------|------|
| Go / No-Go | 🔴 **No-Go**（HitPay live 切换） |
| 严重度分布 | 🔴 P0 × 3 · 🟠 P1 × 16 · 🟡 P2 × 23 · ⚪ INFO × 5 |
| 关键行动项 | 6 条（见行动清单） |
| 建议负责人 | 平台/支付 owner（D-030、F-006、D-037）；前端（L9 项）；League owner（D-042、D-043） |
| 泳道完成度 | 10/10 泳道已交付；自评均值 ≈ 7.3/10 |

---

## 1. 各成员核心结论

### 🛡️ 安全卫士（L1 · Security & RLS）— 自评 7.5/10
- 核心判断：**F-010 的 P0 核心已修复**（`get_cron_secret` 等已关闭），但 **F-006 未修复** —— `qa-admin@` 与 `e2e-accept-20260923-user2@` 仍持 `admin`，且 QA admin 在探测前数分钟（今日 10:22 UTC）刚登录过。
- 关键建议：立即移除测试账号的管理员角色（runbook G4）；HitPay header webhook 全部 401（salt 未配置，3 天 221 次 invalid signature）必须在上线前配好。

### ✅ 质量门神（L2 门店 / L3 后台 / L4 会员 / L8 推送）— 自评 8/10 · 7.5/10 · 7/10 · 7/10
- 核心判断（L2）：**B3 实物购买真实走通**（订单 `9383d36c` `paid`/`sandbox`/MYR71.10）；门店购物路径无 P0/P1；**outbox 并非失效**（此前 P1 误判已更正为 P2）。
- 核心判断（L3）：**编辑即时生效 15.7s**（SC-4 ≤60s 通过）；但 **媒体/资产发布管线在生产环境断裂**，导致任何带图/带数字资产的产品都无法上架。
- 核心判断（L4）：**沙盒三重确认**、M1 三档全部激活、M2 去重通过；**M3 退款 P0 失败** → runbook G5 未达成，**这是本次上线最硬的阻断**。
- 关键建议：先修退款，再谈切换。

### 🔍 产品官（L5 Flex / L6 Team）— 自评 8/10 · 7.5/10
- 核心判断（L5）：**单打全链路走通**（报名→约战→二维码签到→比分确认→评分变化 + `flex_honours` XP）；但 **双打赛季因枚举拒绝 `CHALLENGER` 完全无法报名（P0）**，且**任意登录用户可凭 URL 读取任意比赛（含已确认比分）**。
- 核心判断（L6）：Team League **全量 BLOCKED（owner）** —— `organizer_applications` 为空，无任何赛事主办方。
- 关键建议：修 division 枚举 + 收紧比赛读取权限；Team League 需先批一个主办方。

### 🎨 设计师（L9 · 设计/i18n/无障碍/性能）
- 核心判断：响应式**零横向溢出**（56 次运行），Lighthouse SEO 四个 hub 全部 **100**；但 **`/profile` axe 严重级 87 个节点**、**买路径在阿语/乌尔都语下仍为英文**、**LCP 11.8–16.5s**（远差于目标 2.5s）。
- 关键建议：优先修 `/profile` 无障碍、补齐 `membership.*` 等 72 条阿/乌翻译、拆分 1019KB 主包。

### 🔧 排障手（L7 Sessions / L10 SEO）
- 核心判断（L7）：**"主办方不能单独核销出勤"不变量成立**；花名册**无 PII 泄漏**；OG 卡片编辑后约 1s 更新；但 **MCP 身份是持管理员权限的真实用户**，导致所有 `host_*` 工具可跨组织操作。
- 核心判断（L10）：robots/llms.txt/sitemap 齐全且允许 AI 爬虫；但 **hub 是内链死胡同**（SSR 无任何指向 `/session/`、`/club/` 的链接），三个 tab 缺 hreflang。
- 关键建议：修 MCP 身份越权；补 SSR 内链与 hreflang。

---

## 2. 综合审查发现（去重后按严重度排序，Top 10）

| # | 严重度 | 类别 | 位置 | 问题描述 | 建议 | 来源 |
|---|--------|------|------|---------|------|------|
| 1 | 🔴 P0 | 资金/退款 | 退款适配器 + `payment_status` | Admin→Orders→Refund 报 `ORDER_PAYMENT_NOT_FOUND`；根因经主理人独立验证：过滤条件用了 `payment_status` 中**不存在的** `"paid"`/`"partially_refunded"` 标签 → 查询报错。`refund_requests=0`，**runbook G5 未达成** | 修正枚举过滤；跑通一笔沙盒退款 | L4 / lead |
| 2 | 🔴 P0 | 安全/F-006 | `user_roles` | 3 个 admin 仍在，含 "QA Admin" 与 "E2E Accept Peer User" 测试账号 | 移除测试账号管理员角色（G4） | L1 |
| 3 | 🔴 P0 | Flex/枚举 | division enum | `division_code` 拒绝 `CHALLENGER` → 双打赛季不可报名；**两条路径（显式选择 + smart_placement）本轮 4 个账号全部 abandoned，0 条 `flex_players` 记录 → 无可用绕行方案**（注：smart_placement 在 2026-10-04 曾被 4 个历史账号成功使用，故并非全坏） | 修枚举/迁移；勿假设 smart_placement 可兜底 | L5 |
| 4 | 🟠 P1 | 门店/媒体 | 媒体管线 | 图片持久化抛 `Invalid URL: /assets/photon_rs_bg-…wasm`（相对 URL）+ 服务端无 DNS 出网 → **任何带图/资产产品无法上架**（9 条路径全部被拒） | 修 Photon 绝对 URL + 服务端出网 | L3 |
| 5 | 🟠 P1 | 资金/webhook | `api.public.webhooks.hitpay` | header 投递全部 401 / `signature_valid=false`，salt 未配置 | 配置 `HITPAY_*_WEBHOOK_SALT` | L1 |
| 6 | 🟠 P1 | 权限/Flex | 比赛读取策略 | 任意登录非参与者可读任意 flex 比赛（含已确认比分） | 收紧读取策略 | L5 |
| 7 | 🟠 P1 | 权限/MCP | `host_*` 工具 | MCP 身份为持管理员权限的真实用户 → 工具跨组织可操作 | 按 host 收敛 / 用非人类管理员主体 | L7 |
| 8 | 🟠 P1 | 无障碍 | `/profile` | axe 严重级 87 节点（84 个 `aria-prohibited-attr` + 3 个无名按钮） | 修热力图容器 aria | L9 |
| 9 | 🟠 P1 | 性能 | 主包/字体 | LCP 11.8–16.5s（目标 <2.5s）；1019KB 主包 + 阻塞字体 + GTM | 拆分主包、异步字体 | L9 |
| 10 | 🟠 P1 | 后台 | `/admin/store*` | 冷启动硬刷新卡在 "Loading admin"（AuthBootGate）；一键导入因 SSRF 误判全死 | 修 AuthBootGate + SSRF 白名单 | L3 |
| 11 | 🟠 P1 | Flex/作废 | `voidFlexMatch` | 作废比赛时调用**不存在的** `recompute_flex_standings` RPC，且传 `flex_matches` 上**不存在的** `league_id` 列 → 重算静默失败（`try/catch` 吞异常）；评分也无反向路径 → **作废后排行榜仍被污染** | 改调 `recompute_league_standings({_season_id})` + 反向 Glicko + 不再吞异常 | L3 / lead |

> 完整 47 条发现见 `evidence/store-first/PHASE_D_REPORT_2026-10-06_TEAM.md` §3。

---

## ✅ 行动清单（上线前必做）

| # | 行动 | 负责方 | 紧急度 |
|---|------|--------|--------|
| 1 | 修复退款枚举过滤（`payment_status` 不存在 `paid`/`partially_refunded`），跑通 1 笔沙盒退款以满足 G5 | 支付 owner | **P0** |
| 2 | 移除 "QA Admin" / "E2E Accept Peer User" 的管理员角色（runbook G4） | 平台 owner | **P0** |
| 3 | 修复 `division_code` 枚举（`CHALLENGER`）以恢复双打报名（当前**无可用绕行方案**，勿依赖 smart_placement） | League owner | **P0** |
| 4 | 修媒体/资产发布管线（Photon 绝对 URL + 服务端出网），恢复产品上架与数字库 | 门店/平台 owner | P1 |
| 5 | 在沙盒配置 `HITPAY_SANDBOX_WEBHOOK_SALT` 并验证 header 投递 200 | 支付 owner | P1 |
| 6 | 收紧 flex 比赛读取权限；收敛 MCP `host_*` 越权；修 `/profile` 无障碍与 LCP | 各自 owner | P1 |
| 7 | 修 `voidFlexMatch` 重算（D-050），并重算/回滚 QA Flex 排行榜污染 | League owner | P1 |

### 回滚预案（若已误切 live）
1. Lovable Secrets：`HITPAY_MODE` 改回 `sandbox`（代码默认即 sandbox，未设或非法值一律 sandbox）。
2. 保留 `HITPAY_SANDBOX_API_KEY` / `HITPAY_SANDBOX_SALT` 作为回退；live 密钥保留不删（便于再切）。
3. 由于**退款链路当前不可用**，若已产生 live 支付，退款需人工在 HitPay 后台完成 —— 这也是必须先修 D-030 的原因。

---

## ⚠️ 待完善 / 已知局限

- **无法验证项**：iOS/Android 真机推送（P2/P3/P4 无设备）；邮件收件箱（无邮箱权限，magic link/reset 投递未验）；AI 引用基线（O6 无 ChatGPT/Perplexity/Gemini 访问）；D6 像素级视觉评分（模型无法读图，仅 DOM/文案代理 3.8/5）。
- **技能缺失**：`ilwir-product-media-standard`、`ilwir-session-broadcaster` 未安装 —— 泳道已如实标记 BLOCKED-skill，未伪造。
- **环境注意**：本地 worktree（`8bc6043f`）落后于生产（`57b536b9c`），代码级结论均取自 `git show 57b536b9c:<path>`。
- **并发教训**：10 泳道同时派发触发账号每分钟 429 限额，L6 曾终止并重派。
- **数据卫生（收尾完成）**：5 个 QA 产品已归档；三档沙盒会员自动续订已**全部关闭**（provider 验证，无一将续订）；2 场 QA Flex 比赛已通过 staff chip 作废（`flex_matches.status='void'`，`flex_rating_history` 已清空）。**但 `flex_standings` 与 `flex_players.rating` 未回滚（D-050）—— 公开排行榜仍显示 QA 账号**，需 owner 用 `recompute_league_standings({_season_id})` 重算并反向 4 条评分，再 staff 移除 4 条 `flex_players` + 4 条 `xp_events`。另有 1 个孤立存储对象（无删除工具）待人工清理。

---

## 📚 成员产出索引

| 泳道 | 成员 | 原始产出 |
|------|------|----------|
| L1 | gstack-security-officer | `evidence/store-first/lane-L1-security.md` |
| L2 | gstack-qa-lead | `evidence/store-first/lane-L2-store.md`（含 Shopify 16 行评分卡） |
| L3 | gstack-qa-lead | `evidence/store-first/lane-L3-admin.md`（含 ADDENDUM） |
| L4 | gstack-qa-lead | `evidence/store-first/lane-L4-memberships.md` |
| L5 | gstack-product-reviewer | `evidence/store-first/lane-L5-flex.md` |
| L6 | gstack-product-reviewer | `evidence/store-first/lane-L6-team.md` |
| L7 | gstack-investigator | `evidence/store-first/lane-L7-sessions.md` |
| L8 | gstack-qa-lead | `evidence/store-first/lane-L8-push-email.md` |
| L9 | gstack-designer | `evidence/store-first/lane-L9-design.md` |
| L10 | gstack-investigator | `evidence/store-first/lane-L10-seo.md` |
| 汇总 | gstack-lead | `evidence/store-first/PHASE_D_REPORT_2026-10-06_TEAM.md` |

---

> 本报告由软件工坊 AI 协作生成，关键决策请由工程负责人复核。
