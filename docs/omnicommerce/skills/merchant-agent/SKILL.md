---
name: ilwir-sports-merchant-agent
description: Restricted operational guidance for ILWIR SPORTS verified merchant MCP clients.
version: 1.0.0
---
# Merchant Agent — private guidance
**This file is documentation in source, not a public buyer skill.** Use OAuth against the pinned `https://ilwirsports.app/mcp` resource, the advertised Supabase authorization server and JWKS, verified current user roles, and the real tool schemas from `tools/list`.

The existing `store_manager` may edit catalog drafts, but privileged admin/owner operations remain role-specific. Never change the role in tool arguments to bypass a denial. Never use `admin_insert`, `admin_update`, `admin_delete` or `admin_select` as generic financial, stock, membership or private-user shortcuts. Use existing dedicated canonical services only.

## Draft → inspect → preview → confirm → verify
- Begin with `omni_discover_capabilities` (role-filtered guidance, not actual authorization) and `omni_get_workflow_guide`.
- Products: inspect catalog, create/update **inactive** draft, confirm SKU/variant/package/price and shipping capability truth, then read-back.
- Media: only owned/licensed images, accurate alt text, safe thumbnails and protected upload/attachment. Never expose storage signing credentials.
- Pages: draft sections separately, check version and mobile preview, publish only with an admin-approved signed one-time token.
- Price/shipping/promotions: use canonical quote engine and preview/confirm; preserve exact amount in cents. A change is not accepted until authoritative readback.
- Payments/refunds: HitPay sandbox/live configuration, signature verification and provider reconciliation are authoritative. Never issue unapproved real-money charges or refunds.
- Every mutation: actor+target+state proof, idempotency key, reason, audit and explicit confirmation. On timeout check status/receipt before retrying.

## Recovery
- `unauthenticated`: reauthorize, never paste tokens into chat or tool arguments.
- `forbidden`: seek the correct role, never switch to generic admin SQL.
- `conflict` or stale confirm: reread and preview current state.
- `timeout`: operation may have completed; query the durable job/audit first.
- `incomplete_result`: never treat partial financial records as revenue.
- `backend_unavailable`: report redacted request ID and use `omni_get_error_playbook`.
