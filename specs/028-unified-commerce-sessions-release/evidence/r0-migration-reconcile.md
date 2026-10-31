# Spec 028 — T003 Migration Reconcile (`20261031000000_multirail_payment_orchestration.sql` vs Live DB)

- **Timestamp**: 2026-10-31T18:26:15+08:00 (Asia/Kuala_Lumpur)
- **Agent**: `gemini4argon-20261031-1818-a8f2` (`MODEL: Gemini 4 Argon`)
- **Evidence Class**: `REAL_DB` (read-only `SELECT` via Lovable MCP `query_database` on `30f83fcd-12f5-4c50-9ee3-df47d5332543`)
- **Migration file**: `supabase/migrations/20261031000000_multirail_payment_orchestration.sql` (334 lines — **DO NOT EDIT**; recorded in `supabase_migrations.schema_migrations` at head `20261031000000 / multirail_payment_orchestration`).

---

## 1. Object-by-Object Reconcile Table (`in file` vs `live`)

| Object | In File (`20261031000000`) | Live DB (`30f83fcd-12f5-4c50-9ee3-df47d5332543`) | Match? |
|---|---|---|---|
| `schema_migrations` row `20261031000000` | `multirail_payment_orchestration` | Present (`version='20261031000000'`, `name='multirail_payment_orchestration'`) | **EXACT MATCH** |
| `public.hitpay_settings` (14 cols) | `id`, `mode`, `updated_at`, `updated_by`, `hitpay_enabled`, `whatsapp_enabled`, `duitnow_enabled`, `whatsapp_number`, `duitnow_qr_image_url`, `duitnow_account_name`, `duitnow_account_number`, `sandbox_webhook_url`, `live_webhook_url`, `domain_rules` (`jsonb`) | All 14 columns present with identical types & nullability (`mode='sandbox'`, `hitpay_enabled=true`, `whatsapp_enabled=true`, `duitnow_enabled=true`, `duitnow_qr_image_url=null`, `duitnow_account_number=null`, `whatsapp_number='+60179242617'`) | **EXACT MATCH** (G4 defect confirmed: DuitNow enabled while QR & account number are `null`) |
| Policy `"Admins update hitpay settings"` | `FOR UPDATE TO authenticated` (`has_role(auth.uid(),'admin')`) | Present alongside `"Admins read hitpay settings"` (`SELECT`) | **EXACT MATCH** |
| `public.public_payment_methods` | 10 cols (`id`, `hitpay_enabled`, `whatsapp_enabled`, `duitnow_enabled`, `whatsapp_number`, `duitnow_qr_image_url`, `duitnow_account_name`, `duitnow_account_number`, `domain_rules`, `updated_at`), RLS enabled | All 10 columns present; 1 row (`id=1`); RLS enabled; policy `"Public reads payment methods"` (`SELECT` for `anon, authenticated`) | **EXACT MATCH** |
| `public.sync_public_payment_methods()` | `RETURNS trigger`, `SECURITY DEFINER`, `SET search_path = ''`, revoked from `PUBLIC, anon, authenticated` | Present (`prosecdef=true`, `proconfig=["search_path=\"\""]`, `result_type='trigger'`, `grantees='{postgres}'`) + trigger on `hitpay_settings` | **EXACT MATCH** |
| `public.get_public_payment_methods()` | `RETURNS jsonb`, `LANGUAGE sql STABLE SECURITY DEFINER`, `SET search_path = ''`, `GRANT EXECUTE TO anon, authenticated, service_role` | Present (`prosecdef=true`, `proconfig=["search_path=\"\""]`, `result_type='jsonb'`, `grantees='{service_role,authenticated,anon,postgres}'`) | **EXACT MATCH** |
| `public.hitpay_admin_settings_view()` | `RETURNS jsonb`, `LANGUAGE sql STABLE`, `SET search_path = ''`, `GRANT EXECUTE TO service_role` | Present (`prosecdef=false`, `proconfig=["search_path=\"\""]`, `result_type='jsonb'`, `grantees='{service_role,postgres}'`) | **EXACT MATCH** |
| `public.admin_update_payment_rail(uuid, text, boolean)` | `RETURNS jsonb`, `SECURITY DEFINER`, `SET search_path = ''`, `service_role` only, inserts `admin_audit_log` | Present (`prosecdef=true`, `proconfig=["search_path=\"\""]`, `grantees='{service_role,postgres}'`) | **EXACT MATCH** |
| `public.admin_update_domain_rule(uuid, text, text, boolean)` | `RETURNS jsonb`, `SECURITY DEFINER`, `SET search_path = ''`, `service_role` only, inserts `admin_audit_log` | Present (`prosecdef=true`, `proconfig=["search_path=\"\""]`, `grantees='{service_role,postgres}'`; currently checks `p_domain IN ('store','memberships','flex_league')`) | **EXACT MATCH** |
| `public.admin_update_whatsapp_duitnow(uuid, text, text, text, text)` | `RETURNS jsonb`, `SECURITY DEFINER`, `SET search_path = ''`, `service_role` only, inserts `admin_audit_log` | Present (`prosecdef=true`, `proconfig=["search_path=\"\""]`, `grantees='{service_role,postgres}'`) | **EXACT MATCH** |
| `public.payments` receipt columns | `receipt_ocr jsonb`, `receipt_confidence text`, `receipt_analyzed_at timestamptz`, `receipt_status text` | All 4 columns present on `public.payments` (nullable) | **EXACT MATCH** |
| `supabase_realtime` publication | Adds `hitpay_settings`, `public_payment_methods`, `orders`, `payments` | All 4 present in `pg_publication_tables` for `supabase_realtime` (`session_lineup_spots` NOT present yet → M3) | **EXACT MATCH** |

---

## 2. Verbatim Live Outputs for L1 & L4 (`Q8`, `Q9`, `Q11`, `Q12`, `Q13`, `Q14`, `Q15`)

### Q8: `sync_public_payment_methods()` Live Definition
> **CRITICAL NOTE FOR L1 (M1)**: `sync_public_payment_methods()` is a **TRIGGER** function (`RETURNS trigger`), NOT a standalone `void` function! Re-sync in M1 MUST use `UPDATE public.hitpay_settings SET mode = mode WHERE id = 1;` (and ensure the trigger `ON public.hitpay_settings` also fires on `mode` and `duitnow_qr_verified_at`!).
> **CRITICAL NOTE ON `Q12` (`hitpay_secret_meta`)**: Live `public.hitpay_secret_meta` currently has **0 rows** (`null` agg) because `sandbox` mode reads credentials from `process.env` fallback until Vault slots are populated! Therefore in `M1`:
> - If `NEW.mode = 'sandbox'`, `hitpay_ready := NEW.hitpay_enabled` (server runtime resolver `resolveHitpayRuntime()` enforces env/Vault presence fail-closed).
> - If `NEW.mode = 'live'`, `hitpay_ready := NEW.hitpay_enabled AND EXISTS (SELECT 1 FROM public.hitpay_secret_meta m WHERE m.slot = 'live_api_key') AND EXISTS (SELECT 1 FROM public.hitpay_secret_meta m WHERE m.slot = 'live_salt')` (or `switchHitpayMode` live probe gate).

```sql
CREATE OR REPLACE FUNCTION public.sync_public_payment_methods()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  INSERT INTO public.public_payment_methods (id, hitpay_enabled, whatsapp_enabled, duitnow_enabled, whatsapp_number, duitnow_qr_image_url, duitnow_account_name, duitnow_account_number, domain_rules, updated_at)
  VALUES (1, NEW.hitpay_enabled, NEW.whatsapp_enabled, NEW.duitnow_enabled, NEW.whatsapp_number, NEW.duitnow_qr_image_url, NEW.duitnow_account_name, NEW.duitnow_account_number, NEW.domain_rules, now())
  ON CONFLICT (id) DO UPDATE SET hitpay_enabled=EXCLUDED.hitpay_enabled, whatsapp_enabled=EXCLUDED.whatsapp_enabled, duitnow_enabled=EXCLUDED.duitnow_enabled, whatsapp_number=EXCLUDED.whatsapp_number, duitnow_qr_image_url=EXCLUDED.duitnow_qr_image_url, duitnow_account_name=EXCLUDED.duitnow_account_name, duitnow_account_number=EXCLUDED.duitnow_account_number, domain_rules=EXCLUDED.domain_rules, updated_at=now();
  RETURN NEW;
END;
$function$
```

### Q9: `get_public_payment_methods()` Return Type & Body
- `pg_get_function_result`: **`jsonb`** (returns explicit `jsonb_build_object(...)`, so `M1` MUST update `CREATE OR REPLACE FUNCTION public.get_public_payment_methods() RETURNS jsonb` to include `'hitpay_ready', p.hitpay_ready, 'duitnow_ready', p.duitnow_ready, 'whatsapp_ready', p.whatsapp_ready` — return type remains `jsonb`, so no `DROP FUNCTION` needed, keep `REVOKE`/`GRANT EXECUTE TO anon, authenticated, service_role`).

```sql
CREATE OR REPLACE FUNCTION public.get_public_payment_methods()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT jsonb_build_object('hitpay_enabled',p.hitpay_enabled,'whatsapp_enabled',p.whatsapp_enabled,'duitnow_enabled',p.duitnow_enabled,'whatsapp_number',p.whatsapp_number,'duitnow_qr_image_url',p.duitnow_qr_image_url,'duitnow_account_name',p.duitnow_account_name,'duitnow_account_number',p.duitnow_account_number,'domain_rules',p.domain_rules,'updated_at',p.updated_at)
  FROM public.public_payment_methods p WHERE p.id=1
$function$
```

### Q11: `admin_audit_log` Columns
- `id` (`uuid`, NOT NULL)
- `actor_id` (`uuid`, NOT NULL)
- `actor_email` (`text`, YES)
- `action` (`text`, NOT NULL)
- `resource_type` (`text`, NOT NULL)
- `resource_id` (`text`, YES)
- `metadata` (`jsonb`, NOT NULL — **note**: `metadata` is `NOT NULL`! Always pass a `jsonb_build_object(...)`, never `NULL`!)
- `created_at` (`timestamptz`, NOT NULL)
- `target_table` (`text`, YES), `target_id` (`text`, YES), `before` (`jsonb`, YES), `after` (`jsonb`, YES)

### Q12: `hitpay_secret_meta` Columns & Rows
- Columns: `slot` (`text`, NOT NULL), `last4` (`text`, YES), `set_at` (`timestamptz`, NOT NULL), `set_by` (`uuid`, YES).
- Current live rows: `0` (empty).

### Q13: `admin_update_payment_rail` Audit Insert Pattern (for L4 M2 `admin_set_order_production_lock`)
```sql
INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
VALUES (
  p_actor,
  CASE WHEN p_locked THEN 'order.production_lock' ELSE 'order.production_unlock' END,
  'orders',
  p_order_id::text,
  jsonb_build_object('order_id', p_order_id, 'locked', p_locked)
);
```

### Q14: Enum Schema
- `public.order_status` (`nspname = 'public'`)
- `public.payment_provider` (`nspname = 'public'`)
- `public.payment_status` (`nspname = 'public'`)

### Q15: `session_lineup_spots` RLS Policy (for L6 M3)
- Policy: `"session_lineup_spots read active players with session"`
- `cmd`: `SELECT`, `roles`: `{authenticated}`
- `qual`: `(session_lineup_player_active(session_id, user_id) AND (EXISTS ( SELECT 1 FROM sessions s WHERE (s.id = session_lineup_spots.session_id))))`
- Keep policy unchanged in M3 (do not widen to `anon`).
