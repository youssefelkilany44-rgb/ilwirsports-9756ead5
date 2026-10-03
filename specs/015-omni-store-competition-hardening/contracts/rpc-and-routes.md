# Contracts 015

All RPCs: `SECURITY DEFINER`, `SET search_path = ''` (or `public, pg_temp`), server `now()`,
REVOKE ALL FROM PUBLIC/anon unless stated, user-safe error codes (never raw SQL text).

## Store
| Name | Caller | Signature → result | Errors |
|---|---|---|---|
| `publish_product_atomic` | service_role (product authority) | `(_product_id uuid, _actor uuid) → jsonb {ok, readiness}` | `PUBLISH_NOT_READY` + reasons[] |
| `grant_product_entitlements_for_order` | trigger on order → paid | `(_order_id uuid) → int` | idempotent |
| `claim_free_product` | authenticated + service (guest) | `(_product_id uuid, _variant_id uuid, _email text, _shipping jsonb, _idempotency_key text) → jsonb {order_id, entitlement_ids}` | `FREE_CLAIM_NOT_FREE`, `FREE_CLAIM_LIMIT`, `OUT_OF_STOCK`, `PRODUCT_UNAVAILABLE` |
| `revoke_product_entitlements_for_order` | refund settlement | `(_order_id uuid, _reason text) → int` | — |
| Route `GET /api/store/download/$entitlementId` | signed-in owner or guest token | 302 to signed URL (600 s) | 403 not owner, 410 revoked, 429 limit, 404 asset missing (admin alerted) |
| Server fn `listMyLibrary` | authenticated | → items [{product, version, downloadsLeft}] | — |

## MCP tools (new/changed, all staff-gated, audited)
`store_create_product_draft`, `store_update_product_draft`, `store_set_variants`,
`store_attach_digital_asset`, `store_publish_product_with_confirmation` (two-step token),
`publish_product_page` (now two-step), `draft_edit_product_fields` (patch applied at publish),
`competition_staff_action` (cancel|postpone|void|close|notify, two-step).

## Ask ILWIR actions (staff-only)
`store_draft_product`, `store_update_price_stock`, `store_publish_product` (confirm=true required).

## Attendance
| Name | Signature → result |
|---|---|
| `post_attendance_presence` | `(_session_id uuid, _flex_match_id uuid, _lat float8, _lng float8, _accuracy_m float8, _platform text, _device_id text) → jsonb {geo_result, distance_m}` (stores distance only; 12/min) |
| `mint_attendance_challenge` | unchanged signature; TTL 30 s; 10/min |
| `consume_attendance_challenge` | `(_session_id uuid, _token text, _scanner_geo jsonb default null) → jsonb {decision, confidence, reasons, participant_id}` |
| `get_session_checkin_code` | `(_session_id uuid) → jsonb {code, step_ends_at}` host/co-host |
| `checkin_with_rotating_code` | `(_session_id uuid, _code text, _geo jsonb) → jsonb {decision, confidence, reasons}` |
| `resolve_attendance_review` | `(_proof_id uuid, _approve bool, _note text) → jsonb` host (no anomaly) / admin |
| `record_flex_scan` v2 | `(_match_id uuid, _code text, _geo jsonb) → jsonb {side, decision, both_scanned, status}` |
| `attendance_anomaly_sweep` | cron, service only |

Decision rules (defaults, configurable): hard reject on invalid/expired/consumed token,
self-scan, outside window, mock=true. Score: token fresh +40, player in geofence +30,
pair ≤ 100 m +20, accuracy ≤ 50 m +10, anomaly −40. ≥ 80 accept · 50–79 review · < 50 reject.
Location denied → max 60 (review).

## Sessions feature registry (TypeScript)
```ts
type SessionFeature<S> = {
  id: string; version: 1;
  settingsSchema: ZodType<S>; defaults: S;
  hooks?: Partial<Record<'beforeCreate'|'afterCreate'|'beforeJoin'|'afterJoin'|'afterLeave'|'afterCheckIn'|'afterEnd',
    (ctx: SessionHookCtx<S>) => Promise<HookResult>>>;
  slots?: { detail?: ComponentType; hostConsole?: ComponentType; createStep?: ComponentType };
  flag?: string; // feature flag key; off = hooks skipped, slots hidden
};
type HookResult = { ok: true } | { ok: false; code: string; message: string };
```
