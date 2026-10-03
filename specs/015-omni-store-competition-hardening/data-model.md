# Data model 015 (forward-only additions)

## products (existing — add nullable columns)
| Column | Type | Rule |
|---|---|---|
| fulfillment_type | text null | CHECK in FULFILLMENT_TYPES |
| billing_model | text null | CHECK in ('free','one_time','subscription'); 'subscription' refused by publish gate (out of scope) |
| inventory_policy | text null | CHECK in INVENTORY_POLICIES |
| delivery_method | text null | CHECK in DELIVERY_METHODS |
| payment_policy | text null | CHECK in PAYMENT_POLICIES |
| external_url | text null | https only; required iff kind='external_link' |
| requires_package | boolean not null default false | replaces slug check `ilwir-obsidian-energy` (backfill true for that row only) |
| free_claim_limit | int not null default 1 | 1..100 |
| download_limit | int not null default 5 | 1..100 |
`product_kind` CHECK widened to include `digital_download`, `external_link`.

## store_settings (existing — add)
`min_badge_paid_units int default 10`, `delivery_window_text jsonb` (locale→text), `returns_policy_text jsonb`.

## product_digital_assets (new)
id uuid pk · product_id fk · storage_path text (bucket `store-digital`) · filename · mime · bytes · version int · is_current bool · created_by · created_at. Unique (product_id) where is_current.

## product_entitlements (new)
id uuid pk · product_id · order_id null · order_item_id null · free_claim_id null · user_id null · email_hash text null · status ('active','revoked') · downloads_used int · revoked_reason · created_at. CHECK exactly one of order_item_id / free_claim_id. Unique (order_item_id) and unique (free_claim_id). RLS: owner select; no client write.

## product_download_events (new)
id · entitlement_id · user_id · allowed bool · reason text · created_at. Admin select only.

## free_claims (new)
id · product_id · variant_id · user_id null · email_hash · idempotency_key unique · order_id · created_at. Unique (product_id, user_id) and (product_id, email_hash) up to free_claim_limit (enforced in RPC).

## Attendance (new)
- `attendance_presence(session_id, flex_match_id null, user_id, device_hash, distance_m, accuracy_m, pair_ref, platform, created_at)` — purge > 24 h; **no lat/lng columns**.
- `attendance_proofs(id, session_id null, flex_match_id null, user_id, kind, scanner_id, decision ('accept','review','reject'), confidence 0..100, distance_m, accuracy_m, pair_distance_m, geo_result, device_hash, reasons text[], signals jsonb, reviewed_by, reviewed_at, created_at)`; unique accepted per (session_id,user_id).
- `attendance_anomalies(id, kind, severity, user_id, session_id, flex_match_id, device_hash, details jsonb, created_at, resolved_at, resolved_by)`.
- `session_checkin_secrets(session_id pk, secret bytea)` and `flex_match_secrets(match_id pk, secret bytea)` — REVOKE ALL from anon/authenticated.
- `user_devices(user_id, device_hash, platform, first_seen, last_seen, pk(user_id,device_hash))`.
- `sessions.geofence_m int not null default 150 check 50..500`.

## Competition (new)
`qualifier_rules(season_id pk, top_n int default 8, format text default 'single_elimination', created_by, created_at)`.

## State transitions
- Entitlement: active → revoked (refund/admin). Never re-activated; a new grant creates a new row.
- Proof: review → accept|reject (resolve_attendance_review); accept is terminal.
- Free claim order: created as `paid` + `payment_mode='free'`; normal fulfilment states after.
