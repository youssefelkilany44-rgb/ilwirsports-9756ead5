# ILWIR SPORTS — Frontend / Experience Red Team Audit

**日期**：2026-09-22
**场景**：QA 测试 + 设计审查 + 性能排障（三线并行红队审计，主理人独立复核）
**参与成员**：质量门神（QA与发布） · 设计师（设计系统与视觉） · 排障手（调试与性能根因）
**主理人**：沽思航（Gu）· 软件工坊 CEO —— 只做编排、独立验证与汇编；专业结论来自成员，冲突以实测裁定
**授权边界**：**只读**。本轮**未提交任何 commit、未推送、未改源码、未触碰支付/RLS/迁移**。

---

## 📌 TL;DR（执行摘要）

- **整体结论：🔴 不通过（No-Go）** —— 候选 `codex/release-accelerator-0922` @ `3beb04faa` 存在 **P0×0 / P1×8 / P2×18 / P3×7（另 1 条 UNVERIFIED）**。其中"PDP 失败处理非确定（静默卡加载 2/5）"、"PDP 视频选择致缩略图栏消失（已实测复现）"、"`/notifications` 崩溃（**生产同样复现**）"是明确可修的功能缺陷；QA 线判定 **DO NOT SHIP**。
- **生产线上真实故障（主理人逐路由实测）**：`/notifications` 对匿名访客在生产站直接抛错误边界（"Something went wrong / We've logged the error…"）；`/clubs`、`/notifications`、`/tournaments` 三条线上路由会在页面上**渲染 PostgREST/RLS 内部错误细节**（`?debug=backend`）。
- **最高价值发现（主理人实测）**：内部后端诊断浮层可被**任意匿名访客在生产站**用 `?debug=backend` 激活，且**实测确认它真的会把内部信息画到页面上**（3 条线上路由 `leakedInternals: true`）。**其中 `_serverFn/eyJ…` 已确认不是 JWT**（无三段点分结构）→ 属内部标识/DB 细节泄露，**不是凭据泄露**；据此从 P2 回调为 **P1**（先前只证"可激活"、未证"真渲染"）。
- **PDP CLS 已排除"错误态假象"**：主理人在**生产健康态**（无 console 错误）实测 **CLS = 0.208**，远超 0.1 → 该缺陷与错误态无关，**真实且可稳定复现**。
- **PDP"非确定性"已被受控实验推翻（本报告最重要的一次自我更正）**：在**可证明存活**的服务器上，候选 PDP **11/11 次都是确定性错误边界**（bodyLen 1068、5 个 console 错误，逐次完全一致）。成员观测到的"成功 / 卡加载"与**开发服务器中途掉线**同步发生（服务器在回合边界被回收，本轮至少掉线两次）。**"双通路竞态"与"静默卡加载"均已撤回**；残留的真实缺陷收窄为**失败不优雅 + 回退目录掩盖失败**（RT-24，P2）（§0.7）。
- **靶标裁定**：候选**不是** `ilwir-final-0915`（0 ahead / 152 behind，已全量并入 main），而是 `release-accelerator-0922`（**ahead=75 / behind=3**）。生产基线 `fe319cb6d` 仅作对照。
- **一处证伪**：生产域**匿名可访问**（`/`、`/store` 均 200 无跳转），"匿名被跳往 auth-bridge"不成立；PREVIEW 域 401 鉴权门，已弃用。
- **一处纠偏（防止误报）**：生产实时通道 `CLOSED` 事件**累计 46,385 次**看似灾难，但**近 24h 仅 7 次** → 该风暴**已基本修复**，残留为低频噪声。累计计数器会骗人，速率才是真相。
- **阻塞项**：本地 PDP 因缺 `SUPABASE_SERVICE_ROLE_KEY` 无法渲染 → PDP 的 A/B/C/D 只能"生产基线行为 + 候选代码确认"双轨取证（详见 §7）。

---

## 🎯 核心结论卡片

| 项目 | 内容 |
|------|------|
| Go / No-Go | 🔴 **No-Go**（发布前必须清掉 8 条 P1） |
| 严重度分布 | 🔴 P0 × 0 / 🟠 P1 × 8 / 🟡 P2 × 18 / 🟢 P3 × 7（+1 UNVERIFIED；另有 1 条环境前提；JWT 升级项已结案=非凭据） |
| 关键行动项 | 5 条（见 §6） |
| 建议负责人 | 前端负责人（PDP/通知/认证态）+ 发布负责人（迁移与安全门）+ owner（生产调试面关闭决策） |
| 候选靶标 | `3beb04faa`（本地 5199，`version.json` 自证） |
| 基线对照 | 生产 `fe319cb6d` |
| 修复提交 | **无（FIX_COMMITS = ∅，本轮只读）** |

---

## 0. 靶标、方法与证据基础（主理人验证）

### 0.1 候选裁定（`git rev-list --left-right --count origin/main...HEAD`）

| Worktree | 分支 | 相对 origin/main | 裁定 |
|---|---|---|---|
| **release-accelerator-0922** | `codex/release-accelerator-0922` | **ahead=75 / behind=3** | ✅ **候选 @ `3beb04faa`** |
| release-final-2026-09-20 | hotfix/membership-ledger… | ahead=4 / behind=13 | 旁线 |
| convergence-0917 | program/membership-issue5… | ahead=1 / behind=32 | 旁线 |
| release-main-merge | `main`（本地） | behind=83 | 陈旧 |
| ilwir-final-0915 | `ilwir-final-0915` | **behind=152** | 已并入 main，**非候选** |
| workspace-move-recovery | integration/root-glm-canonical-0909 | behind=521 | 陈旧（本审计工作区） |

`origin/main` tip = `14cc53caf`；Lovable `latest_commit_sha` = `14cc53caf`（preview 与 main 同步，`is_published: true`）。

### 0.2 靶标与可达性

| 标签 | URL | Build | 实测 |
|---|---|---|---|
| **CANDIDATE** | `http://127.0.0.1:5199` | `3beb04faa` | ✅ 200；主审计对象 |
| **PRODUCTION BASELINE** | `https://ilwirsports.app` | `fe319cb6d` | ✅ 200（`/`、`/store` 均匿名可达、无跳转，七标签齐全） |
| PREVIEW | `id-preview--30f83fcd-…lovable.app` | `14cc53caf` | ❌ **401**（Lovable 鉴权门）→ 弃用 |

**证伪记录**：成员曾报告"生产客户端跳转 `lovable.dev/auth-bridge`"。主理人以无痕上下文实测（`prod-anon-probe.cjs`）证明生产域匿名可访问、无任何跳转，**该条不作为缺陷**。

### 0.3 环境能力核验（实测，非文档声称）

| 能力 | 结果 |
|---|---|
| 技能库 | `~/.claude/skills` = **983** 个；`~/.gemini/config/skills` 镜像；vault 978。附件 `skills-external.zip`（252 MB / 6,649 条目）是同一库快照 → **无需解压** |
| `delegate-setup` | 存在，但仅**编写 lane map**，不派发任务 |
| `agy`（Antigravity） | ✅ 已装且**已认证**；codex/opencode/claude/gemini ✅；**kimi ❌** |
| `browser-use` CLI | v0.1.9 在 PATH；daemon 需首次 `open` 自启 |
| `agent-browser` | ❌ Windows 不受支持（环境钩子）→ 改用候选自带 **Playwright 1.61 + chromium-1243 + @axe-core/playwright** |
| `chrome-devtools` MCP | 已合并写入 `~/.workbuddy-ai/mcp.json`（headless+isolated，托管 npx 全路径）；**需点 Trust 并重启会话**才生效 |

### 0.4 两次运行事故（均为工具/操作事故，**非应用缺陷**）

- **R-1 服务器自杀**：主理人以 `npm run dev … | head -40` 启动 → `head` 退出 → 管道关闭 → Vite 收 SIGPIPE 退出。两名成员因此误判"应用挂了"。修复：日志重定向到文件、不接管道。
- **R-2 Playwright ICU 崩溃**：裸 `chromium.launch()` 解析到 `chromium_headless_shell-1228`，崩于 `Invalid file descriptor to ICU data received`。修复：显式 `executablePath = …/chromium-1243/chrome-win64/chrome.exe`（注意 `chrome-win64`）。两人独立复现，已下发全线。

### 0.5 生产遥测复核（主理人直查生产库，只读 SELECT）

> 方法：`client_errors`（累计分组）+ `client_error_occurrences`（逐次发生）+ `client_error_ingest_drops`（被丢弃的报文）。
> **关键纠偏**：`occurrences` 是**自首见起的累计值**，不等于当前速率。

| 现象 | 累计 | 近 24h | 判定 |
|---|---|---|---|
| `realtimenotifications: Realtime subscription CLOSED` | 46,385（首见 06-11） | **7** | ✅ **风暴已基本修复**，残留低频；HANDOFF 的 hub 修复**生效** |
| `auth-boot: auth boot timed out after 900ms` | 1,175（首见 06-08） | **6** | 🟡 慢性低频；**与"认证态/加载态"缺陷同源**，佐证 QA-004 |
| `home-feed timeout (7s)` | 88（首见 05-20） | **1** | 🟡 与排障手 PERF-03 串行链路同源（用户报的"Feed 太慢"） |
| `Realtime subscription CHANNEL_ERROR`（socket 1006 / JWT 过期 / CF 代理重启） | 241 | 少量 | 🟡 残留噪声（含 `InvalidJWTToken` 过期处理） |
| 被丢弃：`validation_failed`（hydration mismatch 报文过长） | 6 | — | 🟡 **真实错误因超长被丢弃** → 观测性缺陷 |
| 被丢弃：`route:clubs.$clubId → Cannot read properties of undefined (reading 'listing_kind')` | 12（09-01） | 0 | 🟡 曾发生真实崩溃（限流丢弃，未进看板） |
| 被丢弃：`query-cache compete-hub-v2: permission denied for table league_seasons` | 11（09-01） | 0 | 🟡 权限缺失曾致查询失败 |
| `admin-rpc: backfillMissionXp / getUserXpAudit — Staff access required`（`userId=0000…0000`，`dryRun:false`） | 5 + 5（09-21） | 0 | 🟡 **越权尝试被正确拒绝**（least privilege 生效）；调用者未知，建议 owner 复核 |

### 0.6 主理人实时真相核查（生产库只读）

- `store_public_product_variants` 生产**列**：`id, product_id, package_id, sku, size, color, price_cents, stock, sort, gtin, mpn` —— **无 `available`**。
- 基础表 `product_variants` 有 `stock` + `reserved`；公开视图**只暴露 `stock`**。
- ⇒ 迁移 `20260914050000_public_variant_available.sql`（仓库内**已存在**）在生产**未应用**，可用性回退到 `stock`。
- **可达性实测**：45 个变体中 15 个有库存、**0 个被完全预留** ⇒ 该缺陷当前**潜伏未触发**，并发抢购时才会显形（见 LEAD-02）。

### 0.7 PDP 状态为何"看起来非确定"：**与开发服务器存活状态相关，而非代码竞态**（主理人受控实验裁定）

成员先后给出互相矛盾的窗口（W1–W4），并先推断为"密钥被补齐 / 配置抖动"、后推断为"代码竞态"。**两个推断都不成立**——受控实验给出了答案。

**第一步 —— 排除配置/环境漂移（主理人取证）**：

| 证据 | 实测结果 | 含义 |
|---|---|---|
| 候选工作区 `.env` mtime | **Sep 22 06:11**（审计窗口 15:05–16:00 之前 9 小时） | 审计期间**无人编辑 env** |
| `.env` 内容 | 685 B，**不含** `SUPABASE_SERVICE_ROLE_KEY`；主理人独立核验该键出现次数 = **0** | 该工作区从未有过此键 |
| 5199 实例 | PID **15280** 单一连续进程，从未重启；缺键告警 578 → **797** | 共享端点**始终缺键**，从未被"修复" |
| 5100–5400 监听端口 | **仅 5199** | 各成员的采样**都打在同一台服务器**上 |

**第二步 —— 成员四窗口矩阵（观测为真，但机制推断未受控）**：

| 窗口 | 采样数 | 成功 | 错误边界 | 静默卡加载 |
|---|---|---|---|---|
| W1（QA） | 8 | 2 | 4 | 2 |
| W2（QA） | 5 | 3 | 0 | 2 |
| W3（设计师） | 6 | 0 | 6 | 0 |
| W4（QA 复核） | 8 | 2 | 4 | 2 |

> 这些**观测本身是真实的**，但四个窗口**都没有对"采样当时服务器是否存活"做对照**，因此不足以证明"代码竞态"。

**第三步 —— 主理人受控实验（关键证据）**：同一实例连续采样 8 次，并在**每次采样前后各探测一次服务器存活**（`GET /version.json`）：

| run | 观测状态 | 采样前存活 | 采样后存活 | console 错误 | bodyLen |
|---|---|---|---|---|---|
| 1 | NAV_FAILED | ✅ | ✅ | 0 | — |
| 2 | **STUCK_LOADING** | ✅ | **❌ 掉线** | 0 | 267 |
| 3 | ERROR_BOUNDARY | ❌ | ✅ | 5 | 1146 |
| 4–8 | ERROR_BOUNDARY ×5 | ✅ | ✅ | 5 | **1068（五次完全一致）** |

- **服务器前后均存活的采样，结果 100% 是 ERROR_BOUNDARY**（bodyLen 1068、5 个 console 错误，逐次完全相同）；
- 唯一的 STUCK_LOADING **恰好发生在服务器于该次采样中途掉线时**（`up_before: true → up_after: false`）；
- 合并主理人更早一次"服务器存活"采样（6/6 ERROR_BOUNDARY）→ **在可证明存活的服务器上共 11/11 次 ERROR_BOUNDARY，零方差**；
- 实验结论位：`codeRaceSupported = false`。

**结论（第三次修订，最终口径）**：
- 开发服务器**在回合边界会被回收**（本轮至少掉线两次：797 条缺键告警后停止；重启后约 20s 才就绪）。**"静默卡加载"正是服务器中途掉线的典型签名**（无 console 错误、无 pending 请求、永不 resolve）→ **判为审计夹具假象，不是产品缺陷**；
- **在存活服务器上，候选 PDP 是确定性的**：缺 `SUPABASE_SERVICE_ROLE_KEY` → **确定性错误边界（11/11）**。故**"非确定性 / 双通路竞态"的推断一并撤回**；
- 真正站得住的候选侧缺陷收窄为两条（已改写进 RT-24）：**(a) 无优雅降级**——缺少服务端配置时顾客看到通用错误边界，而非"商店暂时不可用"这类可理解状态；**(b) 失败被掩盖**——成功路径依赖**回退目录**渲染，同时仍在打 Supabase 错误日志；
- 据此 RT-24 由 **P1 下调为 P2**，"卡加载 / 非确定性"明确标注为**已撤回的假象**。

**第四次修订说明**：本报告在同一问题上先后给出过三种口径——①"配置抖动"（成员初判）、②"审计夹具实例不一致"（主理人初判）、③"服务端双通路竞态"（成员与主理人共同修正）。**三者均已撤回**，最终以受控实验为准。之所以保留这段修订史，是因为它示范了一条判据：**当"非确定性"与"服务器存活"未被同时记录时，任何关于竞态的结论都是不可靠的。**

**附：端口/实例唯一性已证（QA 自证）** —— 仅用于排除"存在第二个实例"这一可能：

| 证据 | 结果 |
|---|---|
| QA 全部 18 个脚本的候选地址 | 唯一字面量 `http://127.0.0.1:5199`（`lib.cjs:4` 常量；`_portprobe.txt` 显示 `5199` 仅出现在 `lib.cjs`，无任何脚本硬编码其他 host） |
| Vite 进程 | PID **15280**，创建于 2026-09-22 23:14:46，**从未重启** |
| `.env` | mtime **2026-09-22 06:11:05**，`SUPABASE_SERVICE_ROLE_KEY` 出现次数 **0** |
| 主理人独立复采样（375×812，6 次，同一实例同一 env，等待 9s） | **6/6 ERROR_BOUNDARY**，每次 5 个 console 错误 |

**⚠️ 修订史（本报告在同一问题上自我更正过三次，全部以受控实验收口）**：①"配置抖动"（成员初判）②"审计夹具实例不一致"（主理人初判）③"服务端双通路竞态"（成员与主理人共同修正）——**三者均已撤回**。**最终口径**：在可证明存活的服务器上，候选 PDP 是**确定性错误边界（11/11，零方差）**；"成功"与"卡加载"两种观测均与**服务器存活状态**相关，属**开发服务器掉线的假象**。

---

## 1. 技能盘点与"每个任务一个技能"映射（用户要求确认）

| # | 任务 | 选定技能 | 位置 | 为什么是它 |
|---|---|---|---|---|
| T1 | 靶标裁定 / 委派车道发现 | `delegate-setup` | `~/.claude/skills/` | 用户点名"先发现、勿臆造命令"；实测为 lane-map 配置器（未写任何配置） |
| T2 | PDP/Store 浏览器复现 | `webapp-testing` | `~/.claude/skills/` | 原生 Playwright 路线；"服务已运行→侦察后行动"分支命中 |
| T3 | 全站视觉/交互 QA 流程 | `browser-qa` | `~/.claude/skills/` | 三阶段清单 + "只读优先、禁对生产跑变更型旅程"红线 |
| T4 | 可访问性审计 | `testing-accessibility-auditor` | `~/.claude/skills/` | WCAG 2.2 AA / POUR / "自动化仅覆盖 ~30%" 方法论 |
| T5 | 性能与根因定位 | `react-performance` | `~/.claude/skills/` | 8 类优先级规则（waterfall→bundle→client fetch→rerender） |
| T6 | 品牌与视口矩阵 | `ui-ux-pro-max` | 已装插件 | 设计系统/调色/字体视角，守护 obsidian/emerald/gold 契约 |
| T7 | 网络与实时通道直读 | `web-access`（CDP） | `~/.workbuddy-ai/skills/` | 兜底；它驱动用户日常 Chrome，故默认走隔离 Playwright |
| T8 | 委派实现 | `agy-delegate` | `~/.claude/skills/` | `agy` 已认证；本轮只读，**未派发实现** |

**未采用**：`browser-use`（daemon 未起，Playwright 更可控）、`windows-desktop-e2e`（非 Web）、`no-ai-slop`（并入 T6）、`design-html`（不实现设计）、`playwright-recording`（用截图+JSON 取证）。

---

## 2. 各成员核心结论

### ✅ 质量门神（QA / 状态矩阵 / 可访问性）— 16 条，**DO NOT SHIP**（含一次自我修正）

- **核心判断（修正后）**：候选 PDP **不是"坏掉"，而是"非确定"** —— 8 次加载得 2 成功 / 4 错误边界 / 2 **静默卡加载**（0 console 错误、永不 resolve）；成功态也仍在打 Supabase 错误并靠**回退目录**渲染。这比"完全不渲染"更严重也更可用。
- **"环境中途变化"与"代码竞态"两次推断均被受控实验推翻**：QA 先报"密钥被补齐"，随后**自证推翻**（18 个脚本只用 `http://127.0.0.1:5199`、PID 15280 未重启、`.env` mtime 06:11、键出现 0 次）。其四窗口观测（2/4/2、3/0/2、0/6/0、2/4/2）**为真，但未对照服务器存活**；主理人受控实验（每次采样前后探测 `/version.json`）显示 **服务器存活时 11/11 次确定性错误边界**，唯一一次"卡加载"与**服务器中途掉线**同步发生 → **"非确定性/双通路竞态"撤回**，残留缺陷为"无优雅降级"。
- **浮层触发是确定性的、按路由**（修正其早前"间歇"表述）：`/clubs`、`/notifications`、`/tournaments` **5/5** 触发，`/product`、`/store`、`/login` **0/5** —— 与主理人生产逐路由实测规律一致（凡匿名 401 serverFn 调用即触发）。设计师早前 `/login` 单次目击发生在 dev 服务器崩溃窗口内，稳态 0/5。
- **关键建议**：先修 `/notifications` 崩溃与"认证解析中不得伪造身份"；为 PDP 增加**确定性错误态 + 加载超时 + 重试**（禁止静默挂起）；修正 AVIF 的 ORB 拦截（否则 AVIF 优化白付）。
- **用户 9A 已实测复现**：成功态缩略图栏 5 个（`Play product video` + `image 1..4 of 4`）、计数器 `1 / 4`；点视频后 **5→0、galleryPresent true→false、counter →null、heroImgs 9→0**，无缩略图可点回。QA 主动标注一处诚实边界：该次点击后的截图落在错误边界，故"栏被移除"与"间歇性错误"存在混杂，但代码路径（`ProductDetail.tsx:874,934`）独立保证该行为。
- **自我修正（值得记录）**：其先前"PDP 完全不渲染"经主理人复核为**本地缺密钥触发**（生产 PDP 确定性正常），已改判为环境阻塞；其**主动推翻**了自己上一版"`_serverFn/eyJ…` 疑似 JWT"的推测——复核后 0 个三段点分串，**不是凭据泄露**，避免了报告被错误升级为 P0。

### 🎨 设计师（视口矩阵 / 移动交互 / 品牌）— 14 条，41 张证据图（含一次主动更正）

- **核心判断**：**公共页面整体在品牌契约内** —— obsidian/emerald/gold、层级清晰、金色仅作强调、无 cyberpunk/无"AI 模板感"；唯一明显越界色是**红色开发浮层**。缺陷集中在响应式与可达性：320px 横向溢出、主内容被 75px 固定底栏裁切（`main pb=0`）、**PDP/登录页无导航的死胡同**、登录输入框 14px（iOS 聚焦缩放）、焦点环为浏览器默认。
- **正向实测（可直接当验收基线）**：**每个视口/页面横向溢出均为 0**；底栏 h=75px、`padding-bottom: 0`；标签在 320px 下 44×60、390px 下 52×60 → 触控达标；Ask FAB 75×44 且不压底栏；滚动恢复 600→600 正常。
- **关键建议**：修 320px 溢出与底栏留白；为 PDP/登录页补返回/导航出口；开发浮层从生产面移除（与 QA-002 合流）。
- **主动更正（值得记录）**：其 4 张 PDP 截图**全部落在错误边界那一抽**，因此**不能**证明"PDP 必然损坏"——已改为"约 50% 加载落在错误态"；同时**撤回了**自己上一版"`_serverFn/eyJ…` 疑似 token"的措辞，改为**内部标识泄露**。这正是"截图单次采样不等于证据"的教科书案例。**最终裁定（受控实验）**：其 W3 6/6 与 QA 各窗口的差异，源头是**开发服务器在采样期间掉线/重启**，而非代码竞态——在可证明存活的服务器上 **11/11 均为确定性错误边界**（§0.7）。

### 🔧 排障手（性能 / 网络 / 实时通道）— 11 条

- **核心判断**：候选未出现新的性能崩塌，但 **PDP 的 CLS 是真实且严重的**（0.2204 候选 / 0.208 生产，均远超 0.1），且**生产侧已存在**——属长期缺陷而非本次回归；根因定位到**骨架与真实媒体宽高比不一致**（`ProductDetail.tsx:557` `aspect-[4/5]` vs `ProductGallery.tsx:329` `aspect-square`）。
- **关键建议**：统一 PDP 媒体宽高比（最高性价比）；把 LCP 元素从 **429 KB 的 PWA 图标**换掉；拆解首页 Feed 的**三段串行 await**（"Feed 太慢"的真根因），**不要加大超时**。
- **诚实边界**：dev 的 806 模块 / HMR socket / 绝对耗时**不构成生产缺陷**，已单列 DEV-ONLY；INP 仅用 long-task 代理。

### 🧭 主理人（独立复核，非成员产出）

- **核心判断**：三线结论互相印证但存在两处"看似严重实则环境/累计值误导"的陷阱（PDP 不渲染、实时风暴 46k），均已实测纠偏；同时**发现两条成员未覆盖的真问题**——生产可激活的内部诊断浮层、以及生产未应用迁移导致的可用性高报（潜伏）。
- **关键建议**：见 §6 行动清单第 1、4 条。

---

## 3. 综合审查发现（去重合并，按严重度排序）

> 合并规则：同一根因跨成员只保留一条，标注全部来源；靶标 `CAND`=候选、`PROD`=生产基线、`BOTH`=两侧均有（生产侧为既有缺陷）。

> **严重度对账（读成员原始 JSON 前必读）**：各成员在自己的文件里用的是**各自的口径**，与本表**不一一对应**——这是刻意的，不是矛盾。
> - 设计师的 `D1` 在其文件内标记 P0，本表改判为 **ENV-01 环境阻塞**（本地缺密钥；生产 PDP 确定性正常）。
> - 设计师的 `D2` 在其文件内标记 P0，本表改判为 **RT-01 P2**（内部标识泄露，**已确认非 JWT/非凭据**）。
> - 质量门神的 `QA-001` 同为 ENV-01；其 `QA-002` 同为 RT-01；其 `QA-011`（CLS 0.1042）与排障手 `PERF-01`（0.2204）合并为 **RT-05**。
> - 因此"成员各自计数"与"合并后计数"必然不同：设计师 14 条（2×P0/4×P1/8×P2）、质量门神 16 条、排障手 11 条 → **合并去重后 35 条（+1 UNVERIFIED）**。
> - 两名成员均已**主动撤回**上一版"疑似 JWT 泄露"的判断，并已在各自文件中删除 token 相关措辞。

| # | 严重度 | 类别 | 位置 | 问题 | 建议 | 来源 | 靶标 |
|---|--------|------|------|------|------|------|------|
| RT-01 | 🟠 P1 | 生产信息暴露 | `DeferredOperationalDiagnostics.tsx:89`、`operational-diagnostics.ts:30`、`BackendErrorsOverlay.tsx:52-58` | 内部后端诊断浮层**在生产可被匿名访客用 `?debug=backend`（或 localStorage）激活**；且**主理人逐路由实测确认它真的把内部细节渲染到页面上**：`/clubs`（2×401）、`/notifications`（1×401）、`/tournaments`（1×401）三条线上路由 `hasPanel:true` + **`leakedInternals:true`**（PostgREST/RLS/`_serverFn` 错误文本）；`/`、`/store`、`/product/*` 为 0/0 不触发。规律与候选侧一致：**凡发起匿名 401 serverFn 调用的路由即触发** | 生产移除该面或改为**管理员/密钥门控**。**升级触发已结案：`_serverFn/eyJ…` 经 QA 复核不是 JWT（0 个三段点分串）→ 不构成凭据泄露（该升级项已结案）** | QA-002 + 设计师 D2 + 主理人逐路由实测（P2→P1 依据：先前只证可激活，现证真渲染内部信息） | CAND + **PROD（已逐路由实测）** |
| RT-02 | 🟠 P1 | PDP 媒体（用户 9A） | `ProductDetail.tsx:874,934` | **选择视频会把整个画廊/缩略图栏替换掉**，无法切回图片——死胡同。**已实测复现**：成功态缩略图栏 5 个（`Play product video` + `image 1..4 of 4`）、计数器 `1 / 4`；点视频后 **thumb 5→0、galleryPresent true→false、counter →null、heroImgs 9→0，且无可点回图片的缩略图** | 保持缩略图栏常驻，只切换"当前媒体"而非替换组件树 | QA-005（+ 生产基线端态佐证：0 缩略图、仅视频 hero） | CAND（生产同构） |
| RT-03 | 🟠 P1 | 通知页崩溃（**生产已复现**） | `FriendRequestsCard.tsx:70` | `/notifications` 在 401 返回非数组时 `rows.map` 未守卫 → 抛错误边界。**确定性**：候选 **5/5** 次复现；**生产站匿名访问同样渲染 `Something went wrong / We've logged the error…`**（伴 1×401 serverFn） | 加数组守卫 + 错误态（非"空态"） | QA-003（5/5 复现）+ 主理人生产逐路由实测 | **CAND + PROD** |
| RT-04 | 🟠 P1 | 认证态语义 | `/profile` 认证解析路径 | 认证仍在解析时**伪造出身份占位**（@ilwir / ROOKIE / LV·1 / 0XP）约 4s，之后才显示登录墙 → 违反"AUTH_LOADING ≠ anonymous" | 解析中显示**中性骨架**，禁止渲染任何身份值 | QA-004（+ 生产遥测佐证：`auth boot timed out after 900ms` 累计 1,175 / 近 24h 6） | CAND + PROD |
| RT-05 | 🟠 P1 | PDP 布局稳定 | `ProductDetail.tsx:557` / `ProductGallery.tsx:329` | PDP **CLS 0.1042–0.2204**（目标 ≤0.1）：骨架 `aspect-[4/5]` 与渲染 `aspect-square` 不一致 + inset→full-bleed 重排。**主理人在生产健康态（0 console 错误）实测 CLS = 0.208、LCP 4084ms** → 已排除"错误态假象" | 统一媒体宽高比与过渡；**不得以隐藏内容消除位移** | 排障手 PERF-01 + QA-011 + 主理人健康态实测 | BOTH（生产既有，健康态可复现） |
| RT-06 | 🟠 P1 | LCP 资源 | PWA 图标 `icon-512.png` | 首页/商店 **LCP 元素 = 429,753 B 的 PWA 图标 PNG** | 用合适尺寸/格式的 LCP 图；图标不应成为首屏最大内容 | 排障手 PERF-02 | BOTH |
| RT-07 | 🟠 P1 | 首页 Feed 延迟 | `home.functions.ts:101,130,214`；`_tabs.index.tsx:539,552` | "Feed 太慢"根因：`auth.getClaims → allSettled → followups` **三段串行**（1694ms dev / 1286ms prod serverFn）；生产另有 `home-feed timeout (7s)` 累计 88 / 近 24h 1 | 并行化/消除串行与重复鉴权等待；**不要加大超时** | 排障手 PERF-03 + 主理人生产遥测 | CAND + PROD |
| RT-08 | 🟠 P1 | 可访问性（axe critical） | `/deen`、`/profile` | `aria-required-parent` 严重违规（子角色缺少必需父角色） | 修正 ARIA 角色层级或改语义化结构 | QA-006/007 | CAND |
| RT-09 | 🟡 P2 | 移动端可达性 | `/compete`、`/rewards`、`/store` | 触控目标小于建议尺寸（部分 <24px）；`/store` 焦点轮廓被移除（`outline:none`） | 目标 ≥44px；恢复可见焦点环 | QA-008/009 + 设计师 D5 | CAND |
| RT-10 | 🟡 P2 | 320px 响应式 | 多页 | 320px 出现横向溢出；`main` 底部留白 0 → 内容被 75px 底栏裁切 | 补 safe-area/底栏留白；320 为一等目标 | 设计师（320 溢出、D6） | CAND |
| RT-11 | 🟡 P2 | 导航死胡同 | PDP、登录页 | PDP/登录页**无导航**（`hasNav=false`）→ 无返回出口 | 补返回/导航出口（含 Android 返回预期） | 设计师 D3 | CAND |
| RT-12 | 🟡 P2 | 商店重复请求 | `Cart.tsx:267` vs `PromoBanner.tsx:47` | `getStoreOffersPublic` **2–3×**（各约 1.6s，均 200）；query key 分裂致缓存未命中 | 统一 query key / 复用查询 | 排障手 PERF-04 | CAND |
| RT-13 | 🟡 P2 | 错误遥测 | `api.public.log-error.ts:42-64` | 端点对不合规报文回 **400** 并写入 `client_error_ingest_drops`；PDP 实测 4×400 + 3 个错误 toast。**真实错误（如 hydration mismatch）因报文超长被丢弃** → 看板漏计 | 放宽/分段长度上限；对丢弃量做看板；修数据加载失败根因 | 排障手 PERF-05 + 主理人生产库核查 | CAND + PROD |
| RT-14 | 🟡 P2 | 字体阻塞 | `__root.tsx:338` | Google Fonts CSS **阻塞渲染**，未自托管 | 自托管 + `font-display: swap` + 预连接 | 排障手 PERF-06 | BOTH |
| RT-15 | 🟡 P2 | 商店数据真值（潜伏） | 迁移 `20260914050000_public_variant_available.sql` | 生产**未应用**该迁移 → 公开视图无 `available`；可用性阶梯退到 `stock`，**忽略 `reserved` 预留** → 会高报可售。当前 **0/45 变体被完全预留**，故潜伏；并发抢购时显形 | 应用该迁移（**附加式、幂等、可回滚、仓库已就绪**）；属 owner 门控项 | 主理人（生产库实测 + 代码链） | PROD（潜在 CAND 同构） |
| RT-16 | 🟡 P2 | 商店数据卫生 | `/tournaments` 等 | 线上存在**垃圾数据**（如名为 `klklkk` 的赛事）→ 公开面可见 | 清理线上脏数据并加写入校验 | QA-010 | PROD（数据） |
| RT-17 | 🟡 P2 | 错误当空态 | `/clubs` | 401/权限失败被渲染成"空态"，掩盖真实故障 | 区分"空"与"失败"，失败需可重试 | QA-012 | CAND |
| RT-18 | 🟡 P2 | 生产 TTFB | 生产 `/store` | TTFB **2306ms** | 服务端数据获取优化 | 排障手 PERF-08 | PROD |
| RT-19 | 🟢 P3 | 商店布局 | 商店页 | CLS **0.0622**（内容下移约 20px） | 预留占位高度 | 排障手 PERF-09 | BOTH |
| RT-20 | 🟢 P3 | 包体 | 入口 chunk | 首屏 JS **1,041,678 B** | 路由拆分、去首屏非必需依赖 | 排障手 PERF-07 | PROD |
| RT-21 | 🟢 P3 | 埋点 | analytics | 每页 2–4× 重复 beacon | 批量上报 | 排障手 PERF-11 | BOTH |
| RT-22 | 🟢 P3 | 离线/开发面 | 离线页、dev 编译 | 离线页体验与 dev 编译噪声 | 打磨离线态；DEV-ONLY 不计缺陷 | QA-013/014 | CAND |
| RT-23 | 🟢 P3 | 开发态 | 路由树 | 806 dev 模块、`routeTree` 291,829 B | **DEV-ONLY**；仍建议收敛 eager route imports | 排障手 PERF-10 | CAND(dev) |
| RT-24 | 🟡 P2 | PDP 失败处理（无优雅降级） | `src/integrations/supabase/client.server.ts:9-20`（缺键抛错）+ `src/lib/store-public.functions.ts:44-59`（公开目录路径） | **受控实验后收窄**：在可证明存活的服务器上，候选 PDP **确定性**渲染错误边界（**11/11**，两次独立运行 6/6 与 5/5，bodyLen 1068、5 个 console 错误，逐次完全一致）。真正的缺陷是**失败不优雅**：缺少服务端配置时顾客看到通用错误边界，而非"商店暂时不可用"这类可理解状态；且成功路径靠**回退目录**渲染、同时仍在打 Supabase 错误日志（失败被掩盖）。**"静默卡加载 / 非确定性"已撤回**——该观测与开发服务器中途掉线同步发生（§0.7 受控实验） | 给 PDP 一个明确的降级状态（商店不可用 + 重试）；移除回退目录对失败的掩盖；本地/CI 显式校验所需 env | 主理人受控实验（§0.7）+ QA 四窗口矩阵（观测为真）+ 排障手 PERF-05 | CAND |
| RT-25 | 🟡 P2 | 图片资源 | PDP 画廊 `*.avif` | 画廊阶梯中的 **AVIF 全部被 `net::ERR_BLOCKED_BY_ORB` 拦截**（跨源，来自 ilwirsports.app），静默回退 PNG → **AVIF 优化形同虚设**，白付体积且视觉不可见 | 修正 CDN 的 `.avif` `Content-Type`/`Cross-Origin-Resource-Policy`，或移除 AVIF 阶梯 | **三线独立佐证**：QA-015 + 设计师 D14 + 排障手 | CAND |
| RT-26 | 🟡 P2 | 移动端表单 | 登录页输入框 | 输入框字号 **14px** → iOS 聚焦时会自动放大页面（阈值为 16px） | 字号提到 ≥16px，或采用不触发缩放的方案 | 设计师 D5 | CAND |
| RT-27 | 🟡 P2 | 移动端遮挡 | HOME/SESSIONS/CLUBS | **Ask ILWIR FAB 压住文案与统计卡**（75×44，位于 (284,681)） | 调整 FAB 位置/为内容预留避让区 | 设计师 D7 | CAND |
| RT-28 | 🟡 P2 | 文本裁切 | STORE/SESSIONS/COMPETE | **词中截断**（如标题 136/64、`GOLDEN WEEK` 118/107 的容器/字号不匹配） | 容器与字号自适应，禁止词中断行 | 设计师 D8 | CAND |
| RT-29 | 🟡 P2 | 本地化 | 顶栏 locale | 面向马来西亚的应用**默认显示 🇺🇸 US**，且以 emoji 充当图标 | 默认 MY；图标改为正式图形资源 | 设计师 D9 | CAND |
| RT-30 | 🟡 P2 | 桌面导航 | 1366/1920 | 桌面端导航标签**聚在约 430px 中央**，两侧空条 → 未做桌面适配 | 桌面端导航布局/宽度策略 | 设计师 D12 | CAND |
| RT-31 | 🟢 P3 | 品牌漂移观察 | STORE hero | 商店 hero 出现**霓虹绿闪电辉光**，与 obsidian/emerald/gold 契约有偏离风险 | 收敛辉光强度，回归品牌色域 | 设计师 D13 | CAND |
| RT-32 | ⚠️ UNVERIFIED | 强调色一致性 | 分区导航 | 分区激活色疑似不一致（`/clubs` 金 vs 其余 emerald） | 统一强调色 token 后复测 | 设计师 D11（成员自标 UNVERIFIED） | CAND |
| ENV-01 | ℹ️ 环境前提（**非独立缺陷**） | 本地密钥 | 候选工作区 `.env`（685 B，无 `SUPABASE_SERVICE_ROLE_KEY`） | 本地缺该键 → `supabaseAdmin` 抛错 → PDP **确定性**错误边界（**11/11**，§0.7）。这解释了本地的 PDP 现象，**但不是产品缺陷本身**：生产有密钥，PDP 正常（无 console 错误、视频+海报、`Buy now · MYR 79.00` 在列） | **不要把它当缺陷修**；需要的是**优雅降级**（见 RT-24），而不是"补 env 就完事"——补密钥只能让本地复现生产行为 | QA-001/D1 + 主理人受控实验与生产对照 | 本地环境 |

**正向证据（非缺陷）**：候选与生产**每页恰好 1 个 Supabase WebSocket**，8s 内无 close/reconnect → 每用户单通道目标在游客态成立；全站无 `pageerror`；生产实时风暴近 24h 仅 7 次 → **HANDOFF 的 realtime hub 修复经实测确认有效**。

---

## 4. 缺陷台账（按用户要求的表面维度汇总）

```
P0 = 0        P1 = 8        P2 = 18       P3 = 7        UNVERIFIED = 1        环境前提 = 1（非独立缺陷，见 §0.7）
HOME = 1×P1(RT-07) + 1×P3(RT-20)         SESSIONS = 未覆盖(认证面阻塞)
CHATS = 认证墙重定向 /login?redirect=%2Fchats（记录，未判缺陷）
CLUBS = 1×P2(RT-17) + 生产曾现崩溃(限流丢弃, 12次)   DEEN = 1×P1(RT-08)
STORE = 1×P2(RT-12) + 1×P2(RT-18) + 1×P2(RT-15潜伏) + 1×P3(RT-19)
PROFILE = 1×P1(RT-04) + 1×P1(RT-08)      FLEX/TEAM_LEAGUE = 未覆盖(认证面阻塞)
TOURNAMENTS = 1×P2(RT-16 脏数据)         ADMIN = 未覆盖(认证面阻塞)
PDP_MEDIA = 1×P1(RT-02, 已实测复现 5→0 thumbs)   PDP_BOTTOM_LAYOUT = 生产实测完成（见下）
PDP_FAILURE_HANDLING = 1×P2(RT-24；**存活服务器上 11/11 确定性错误边界** → 真实缺陷是"无优雅降级 + 回退目录掩盖失败"；卡加载/非确定性已撤回)  PDP_ASSETS = 1×P2(RT-25, AVIF ORB 拦截)
BACK_NAVIGATION = 1×P2(RT-11)            KEYBOARD = 部分覆盖（焦点可见性 1×P2 RT-09）
SAFE_AREA = 1×P2(RT-10)                  RTL = 未完成（AR/UR 未测，需声明）
ACCESSIBILITY = axe critical ×1(RT-08) + 目标尺寸/焦点 ×1(RT-09)
LCP = 1×P1(RT-06, 429KB 图标) + 生产 PDP LCP 4084ms(DIV)   INP = 仅 long-task 代理（未真实测量）
CLS = 1×P1(RT-05, 生产健康态 0.208 / 候选 0.1042–0.2204)   NETWORK = 1×P2(RT-12)+RT-13+RT-14+RT-25
CONSOLE = 生产 PDP 无错误；候选 PDP 3–5 错误 或 0 错误静默卡加载（RT-24）
FIX_COMMITS = ∅（只读审计，未产生任何提交）
READ_ONLY_FINDINGS = 全部 35 条（+1 UNVERIFIED；含生产库遥测、迁移未应用、生产调试面逐路由可达）

【PDP_BOTTOM_LAYOUT 生产实测（主理人，390×844）】
  sticky 购买条 : y=668 h=160 bottom=828 z=30；文案 "PACKAGE SECURE TRACKABLE … 1 Buy now · MYR 79.00"
  Buy 按钮      : y=771 h=44 bottom=815  → 44px 达标 ✅
  底部导航      : **不存在**（PDP 无 <nav>）→ 与 RT-11 一致，PDP 是导航死胡同
  main padding-bottom : 0px（未为 160px 悬浮条预留空间，末屏内容会被压在其下）
  安全区        : 条底距视口底仅 16px，未使用 env(safe-area-inset-bottom)（iOS 约需 34px）→ RT-10 佐证
  横向溢出      : 0

【生产逐路由实测：诊断浮层 + 匿名 401（主理人，390×844，`?debug=backend`）】
  路由                      401 数   浮层   内部信息泄露   结论
  /                            0       否        否         不触发
  /store                       0       否        否         不触发
  /product/ilwir-obsidian-…    0       否        否         不触发
  /clubs                       2       是      **是**       PostgREST/RLS 细节被画到页面上
  /notifications               1       是      **是**       且**页面抛错误边界**（Something went wrong）→ RT-03 生产复现
  /tournaments                 1       是      **是**       PostgREST/RLS 细节被画到页面上
  ⇒ 触发条件 = 该路由发起匿名 401 serverFn 调用；与候选侧 5/5 规律一致

```

---

## 5. 修复交接块（Handoff，供发布负责人 cherry-pick）

> **注意：本轮为只读审计，下列 FILES 为"需改动位置"，COMMIT_SHA 均为空——尚无任何提交。**

### DEF-01（RT-02）PDP 视频选择致缩略图栏消失
- **DEFECT_ID**：RT-02 / QA-005
- **ROOT_CAUSE**：选择视频时以 `<ProductVideo>` **替换**画廊组件树（`ProductDetail.tsx:874,934`），缩略图栏随之卸载 → 无法切回图片
- **FILES**：`src/components/store/ProductDetail.tsx`（874、934 附近）
- **COMMIT_SHA**：（空，未提交）
- **SCREENSHOTS**：`deliverables/redteam-evidence/qa-lead/`（候选不可渲染，故附生产基线 PDP 截图）
- **BEFORE**：点视频 → 缩略图栏消失、无返回图片入口
- **AFTER**（期望）：点视频仅切换当前媒体；缩略图栏常驻且可切回
- **TESTS**：PDP 交互测试：选视频后断言缩略图按钮数量 > 0 且可点击回到图片
- **RISK**：低（局部组件条件渲染）；需回归 variant 媒体切换与全屏查看器
- **CHERRY_PICK_RECOMMENDATION**：✅ 建议优先修复并 cherry-pick

### DEF-02（RT-01）生产可激活的内部诊断浮层
- **ROOT_CAUSE**：门控为 `isDev || localStorage['ilwir.debug.backend']==='1' || ?debug=backend`（`operational-diagnostics.ts:30`、`BackendErrorsOverlay.tsx:52-58`），**明确设计为"任意环境可开"**
- **FILES**：`src/lib/operational-diagnostics.ts`、`src/components/BackendErrorsOverlay.tsx`、`src/components/root/DeferredOperationalDiagnostics.tsx:89`
- **SCREENSHOTS / EVIDENCE**：`deliverables/redteam-evidence/lead/debug-overlay-probe.cjs` 输出（PROD `fetchWrapped:true`）
- **BEFORE**：匿名访客 `?debug=backend` 即可看到内部 `_serverFn` 地址、环境变量名、RLS/401 细节
- **AFTER**（期望）：生产不可匿名开启（改为管理员会话或服务端密钥），或仅 dev 构建
- **TESTS**：生产构建下 `?debug=backend` 断言 `fetch.__ilwirWrapped !== true`
- **RISK**：中（会影响运维排障习惯，需与 owner 确认替代通道）
- **CHERRY_PICK_RECOMMENDATION**：⚠️ 需 owner 决策（可能是有意设计）；若确认打印 JWT 则升 P0

### DEF-03（RT-03）通知页崩溃
- **ROOT_CAUSE**：`FriendRequestsCard.tsx:70` 对 401 返回体直接 `rows.map`，非数组即抛错
- **FILES**：`src/components/.../FriendRequestsCard.tsx:70`
- **BEFORE**：匿名/过期会话访问 `/notifications` → 页面崩溃
- **AFTER**：数组守卫 + 明确错误态（可重试），与"空态"区分
- **TESTS**：mock 401 非数组响应，断言渲染错误态而非抛错
- **RISK**：低 · **CHERRY_PICK_RECOMMENDATION**：✅ 建议优先修复

### DEF-04（RT-05）PDP CLS
- **ROOT_CAUSE**：骨架 `aspect-[4/5]`（`ProductDetail.tsx:557`）与渲染 `aspect-square`（`ProductGallery.tsx:329`）不一致 + inset→full-bleed 重排
- **BEFORE**：CLS 0.1042–0.2204（生产 0.208 同构）· **AFTER**：目标 ≤0.1，且**不得靠隐藏内容达成**
- **TESTS**：PDP 加载全程 PerformanceObserver 采集 layout-shift，断言 ≤0.1
- **RISK**：中（触及主视觉尺寸）；需视觉回归 · **CHERRY_PICK_RECOMMENDATION**：✅ 建议修复（高收益）

### DEF-05（RT-15）生产未应用可用性迁移（owner 门控）
- **ROOT_CAUSE**：迁移 `20260914050000_public_variant_available.sql` 已就绪但**生产未应用**（实测视图无 `available`）→ 可用性退化为 `stock`，忽略 `reserved`
- **BEFORE**：可售数高报（当前潜伏：0/45 完全预留）· **AFTER**：视图输出 `greatest(stock-reserved,0)`
- **RISK**：低（附加式、幂等、可回滚，CREATE OR REPLACE 保留授权）· **CHERRY_PICK_RECOMMENDATION**：⚠️ **属 owner 门控迁移**，由发布负责人排期，非 agent 执行

### DEF-06（RT-24）PDP 失败无优雅降级
- **DEFECT_ID**：RT-24（原为 P1"双通路竞态"，经受控实验下调为 **P2** 并改写）
- **ROOT_CAUSE**：缺少服务端配置时 `supabaseAdmin`（`client.server.ts:9-20`）抛错 → 顾客看到**通用错误边界**；而成功路径依赖**回退目录**（`store-public.functions.ts:44-59`）渲染、同时仍在打 Supabase 错误日志 → **失败被掩盖**。**不是竞态**：可证明存活的服务器上 11/11 次确定性错误边界（§0.7）
- **FILES**：`src/integrations/supabase/client.server.ts`、`src/lib/store-public.functions.ts`、PDP 路由的错误边界与加载态
- **COMMIT_SHA**：（空，未提交）
- **SCREENSHOTS / EVIDENCE**：`deliverables/redteam-evidence/lead/pdp-controlled-experiment.json`（含每次采样的服务器存活对照）
- **BEFORE**：缺配置 → 通用错误边界；失败被回退目录掩盖成"看起来正常"
- **AFTER**（期望）：明确的"商店暂时不可用 + 重试"降级态；失败显式上报；本地/CI 启动即校验所需 env
- **TESTS**：在缺少 `SUPABASE_SERVICE_ROLE_KEY` 的环境加载 PDP，断言渲染降级态（而非通用错误边界），且不出现"回退目录假成功"
- **RISK**：低-中（触及错误边界与加载态）· **CHERRY_PICK_RECOMMENDATION**：✅ 建议修，但**不要再投入"卡加载 / 竞态"排查**——已证为服务器掉线假象

---

## ✅ 行动清单

| # | 行动 | 负责方 | 紧急度 | 期望完成 |
|---|------|--------|--------|---------|
| 1 | 修 `/notifications` 匿名崩溃（RT-03，**生产已复现**、候选 5/5 确定性）；并为 `/clubs`、`/notifications`、`/tournaments` 提供未登录友好态而非 401（RT-01/RT-17） | 前端 | **P1（最高）** | 发布前 |
| 2 | 修 PDP 视频→缩略图死胡同（DEF-01）与 `/notifications` 崩溃（DEF-03） | 前端 | P1 | 发布前 |
| 3 | 认证解析期禁止伪造身份（RT-04）+ 修 axe critical（RT-08） | 前端 | P1 | 发布前 |
| 4 | 统一 PDP 媒体宽高比消除 CLS（DEF-04）+ 替换 429KB 图标的 LCP（RT-06）+ 拆解 Feed 串行链（RT-07） | 前端 + 性能 | P1 | 发布前 |
| 5 | 由 owner 提供本地 `SUPABASE_SERVICE_ROLE_KEY` / auth storage-state，以解锁 PDP A/B/C/D、CHATS、Rewards/Membership、Admin、RTL 与"每用户通道计数"的完整复测 | **owner** | 高 | 下一轮 |
| 6 | 排期应用 `20260914050000_public_variant_available.sql`（owner 门控） | 发布负责人 | 中 | 下次迁移窗口 |
| 7 | 生产关闭/门控诊断浮层，并给 `/clubs`、`/notifications`、`/tournaments` 未登录友好态（RT-01 **P1**，已实测渲染内部信息；`_serverFn/eyJ…` 已确认**非 JWT**，无需按凭据事件处理） | 前端 + owner 决策 | 中 | 发布前或紧随其后 |
| 8 | 修 AVIF 的 ORB 拦截（RT-25），否则 AVIF 优化形同虚设、白付体积 | 前端 / 基建 | 中 | 发布前 |
| 9 | PDP 优雅降级：给出明确的"商店暂时不可用 + 重试"状态，移除回退目录对失败的掩盖（RT-24，P2）。**不要再追"静默卡加载 / 双通路竞态"**——受控实验已证其为开发服务器掉线的假象 | 前端 | P2 | 发布前 |

---

## ⚠️ 待完善 / 已知局限（NOT DONE，强制声明）

- **PDP 底部购买区（用户 9B）已在生产基线实测**（见 §4 数据块）：Buy 按钮 44px 达标、无横向溢出，但 **PDP 无底部导航**、`main pb=0` 未为 160px 悬浮条预留空间、条底距视口底仅 16px 且无 safe-area 处理。**候选本地未能复现**（受 ENV-01），故"候选是否更差"仍待补密钥后复测。
- **PDP 画廊完整交互（9C：全屏/缩放/双击/捏合/计数/Escape/变体）仍未完成**：候选 PDP 在**存活服务器**上稳定落在错误边界（缺密钥，11/11），生产 PDP 呈"视频 hero、0 缩略图"端态 → 两侧都无法稳定驱动完整画廊交互。**注意根因不是"非确定性"**（§0.7 已撤回）。
- **认证面全部未覆盖**：CHATS、Sessions、Rewards/Membership、Admin、QR 核销、Flex/Team League、以及**每用户实时通道计数与 `sp:*` 卡片级通道增殖**——无测试凭据，provision 脚本会写生产库，**超出只读授权**。
- **RTL（AR/UR）未测**：未验证阿拉伯/乌尔都文渲染与 mojibake。
- **INP 未真实测量**：仅 long-task 代理。
- **CLS 健康态读数已补齐（生产 PDP = 0.208，0 console 错误）** → 已排除"错误态假象"；候选侧 0.1042–0.2204 仍混有错误态影响，故候选健康态真值未知（宽高比根因已代码确认）。
- **`/store` 与部分生产数字来自累计计数器**：已用"近 24h 速率"纠偏，但逐时段趋势未做。
- **设计师完整 13 条明细**见其 `visual-findings.json`（本表仅并入可交叉验证者）。
- 未触碰：支付 / RLS / 迁移执行 / 后端架构 / Lovable agent（未发任何消息，未消耗额度）。

---

## 📚 成员产出索引

- `gstack-qa-lead`（质量门神）：`deliverables/redteam-evidence/qa-lead/qa-findings.json` + `qa-summary.md`
- `gstack-designer`（设计师）：`deliverables/redteam-evidence/designer/visual-findings.json` + `visual-summary.md` + 41 张截图
- `gstack-investigator`（排障手）：`deliverables/redteam-evidence/investigator/perf-findings.json` + `perf-summary.md` + 原始指标 JSON + `measure.cjs` / `ws.cjs`
- 主理人（编排/独立验证）：`deliverables/redteam-evidence/lead/` → `prod-anon-probe.cjs`（生产匿名可达性）、`debug-overlay-probe.cjs`（浮层可激活性）、`prod-pdp-probe.cjs` + `prod-pdp-probe.json`（生产 PDP 9A/9B/9D）、`prod-overlay-routes.cjs` + `prod-overlay-routes.json`（生产逐路由浮层与 401）、生产库只读核查（§0.5/§0.6）

---

> 本报告由软件工坊 AI 协作生成，关键决策请由工程负责人复核。成员结论与主理人验证冲突处，一律以可复现的实测为准（本报告已据此改判 2 条、证伪 1 条、纠偏 1 条）。
