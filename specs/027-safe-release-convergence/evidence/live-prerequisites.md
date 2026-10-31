# Authorized Live and External Prerequisites

**Date**: 2026-10-30  
**Worktree**: `w-ms-1028`  
**HEAD**: `a197987527fe8a770326b4190ed849e67c3a81ae`

No live mutation was attempted. Each prerequisite below is recorded as available,
unavailable, or owner-gated.

| Prerequisite | State | Evidence | Required next action |
|---|---|---|---|
| Authorized ILWIR MCP/database path | **BLOCKED** | The session tool registry exposes no `mcp__ilwir__*` tool. A current exact lookup for `mcp__ilwir__echo` / `mcp__ilwir__get_my_profile` returned only unrelated `mcp__brain__*` and `mcp__lovable__*` tools. | The owner must make the ILWIR MCP server available. Do not substitute REST, scraping, or the public site. |
| Read-only live schema probe | **BLOCKED** | Same authorized path unavailable. Needed to establish applied state for `20261030100000_product_parcels`, lineup settings/spots, article `session_id`, and realtime publication/RLS. | Probe through the authorized MCP/database path after it is available. No migration by inference. |
| Actual TikTok Shop Malaysia workbook | **BLOCKED** | No `.xlsx`/`.xls` file exists in the worktree. `specs/026-owner-requests-1028/social-commerce-channels.md` references `src/assets/tiktok-shop/batchupload_template_v5.0.2.xlsx`, but that file is not on disk. | Owner supplies the current workbook. Template status stays `provisional` until column-by-column comparison. |
| Actual Shopee workbook | **BLOCKED** | No workbook is present. Existing `shopee.v1` mapping is provisional source code only. | Owner supplies the current Shopee mass-upload workbook. |
| Second authenticated account for two-viewer realtime | **BLOCKED** | No authorized fixture account or credentials are available to this worktree. Production users must not be invented or reused. | Provision two non-production accounts through an approved path, then run the populated two-viewer acceptance. |
| HitPay sandbox merchant webhook configuration | **BLOCKED — owner-gated** | Source supports sandbox mode and mode-aware salts. Dashboard webhook registration and a signed sandbox delivery are not configured in this environment. | Owner configures the sandbox webhook URL and supplies a safe test event. Never enable live keys. |
| Supported notification devices | **BLOCKED** | No Android/desktop/iOS device is attached or authorized for provider delivery checks. | Owner authorizes specific devices and provider test sends. Unsupported-device claims remain explicit. |
| Reachable deployed build matching this source | **BLOCKED** | Nothing has been pushed or deployed in this worktree. Phase D requires production `/version.json` to equal the pushed SHA. | Owner publishes; then verify Lovable’s reported commit and the custom domain separately. |
| TestSprite run | **BLOCKED** | TestSprite CLI rejects localhost, and the currently deployed production build is not this SHA. | Run only against a reachable deployment whose `/version.json` equals the pushed SHA. |

## Hard stops

- No production migration or live database mutation without explicit per-action owner approval.
- No HitPay live key swap, real charge, or live mode.
- No real-user campaign dispatch.
- No product publication or marketplace upload.
- No Lovable-agent invocation without explicit authorization for that exact action.
- No deployment claim from a commit, push, HTTP 200, or green build.
