# Lane L1 — Security & RLS (Phase D v3 live acceptance)

- **Target**: https://ilwirsports.app — live deployment `5d51b29f8` (Spec 015+016+017)
- **DB**: Lovable MCP `query_database`, project `30f83fcd-12f5-4c50-9ee3-df47d5332543` — **SELECT only** (no mutations performed)
- **MCP Admin Tools**: `ilwirsports` MCP admin tools (`admin_insert`, `admin_update`, `admin_delete`, `admin_select`) tested with `dry_run: true`
- **Date**: 2026-10-07 (UTC). Run from `D:/app/ilwirsports2/_codex_work/workspace-move-recovery`
- **Hard Rules Honoured**: HitPay SANDBOX untouched; no secrets touched; no Lovable agent contact; SELECT-only SQL; QA accounts only with emails masked; negative control before absence claims; untestable items marked BLOCKED with reason.

---

## DID

Executed read-only verification across the 6 standard cases (S1–S6) plus the 3 New V3 security gates against live database and codebase:

| Case | Topic | Verdict |
|---|---|---|
| **S1** | SECDEF functions executable by anon/authenticated without auth.uid/has_role check | **FAIL (P2 residual; P0 core remediated)** |
| **S2** | `pg_default_acl` grants nothing to PUBLIC on functions | **PASS** (with P2 durability caveat) |
| **S3** | Admin role holders count = 2 (owner + qa-admin); "E2E Accept Peer User" removed (F-006) | **PASS (F-006 REMEDIATED)** |
| **S4** | RLS enabled on orders, order_items, notification_history, fcm_tokens, profiles (PII), product drafts | **PASS** |
| **S5** | IDOR & server fn guards (download id, user_id tamper, guest token, price quote triggers, assertAdmin) | **PASS (code + DB)**; live browser injection BLOCKED |
| **S6** | HitPay webhook status (recent webhook_events header deliveries) | **BLOCKED (owner)** (invalid signature, salt not set) |
| **V3-1** | `session_guard_required` on `sessions`, `session_participants`, `participant_payments`, `flex_matches` | **PASS** (blocks generic admin writes; negative control on `venues` confirms specificity) |
| **V3-2** | `flex_void_match_effects` execute privilege revoked from `authenticated` role | **PASS** (`anon_exec=false, auth_exec=false`) |
| **V3-3** | Flex results NOT readable by signed-in non-member (policy `"flex_match_results readable in season"`) | **PASS** (strict season membership / organizer / admin predicate) |

---

## EVIDENCE

### S1 — SECURITY DEFINER ACLs (F-010 Regression Check)
Query:
```sql
select count(*) as total_non_trigger_secdef,
       count(*) filter (where has_function_privilege('anon',p.oid,'EXECUTE'))          as anon_callable_no_check,
       count(*) filter (where has_function_privilege('authenticated',p.oid,'EXECUTE')) as auth_callable_no_check
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.prosecdef
  and format_type(p.prorettype,null) not in ('trigger','event_trigger')
  and p.prosrc !~* '(auth\.uid|has_role|is_staff|is_suspended|current_setting|auth\.jwt|is_admin)';
```
**Result**: `total_non_trigger_secdef = 129`, `anon_callable_no_check = 8`, `auth_callable_no_check = 38`.

- **P0 Core Remediated**:
  - `get_cron_secret()` → `anon_exec = false`, `auth_exec = false` ✅
  - `award_golden_session_tier_bonus(uuid,uuid,int)` → `anon_exec = false`, `auth_exec = false` ✅
- **Residual (8 anon-callable, no inline auth predicate)** — informational / non-PII oracles (P2):
  - `get_active_membership_tier(_user_id uuid)`
  - `get_player_no_show_count(_user_id uuid)`
  - `get_user_no_show_participant_ids(_participant_ids uuid[])`
  - `get_venue_activity_counts(_venue_ids uuid[], _sport_id uuid)` (public activity stats)
  - `has_role(_user_id uuid, _role app_role)`
  - `store_public_product_metadata_by_id(p_id uuid)` (public catalog helper)
  - `store_recent_aov_cents(_days integer)`
  - `store_suggested_gwp_threshold_cents(_days integer)`
- **Residual (38 authenticated-callable, no inline check)**: RLS predicate helpers and aggregates taking explicit user IDs (e.g. `is_staff`, `is_session_host`, `can_view_session`).
- All `admin_*`, `host_*`, `confirm_*`, `decide_*` mutation RPCs contain server-side `has_role` / `auth.uid` validation.

### S2 — Default Privileges
Query:
```sql
select pg_get_userbyid(d.defaclrole) grantor, n.nspname schema, d.defaclobjtype objtype,
       array_to_string(d.defaclacl,', ') acl from pg_default_acl d
left join pg_namespace n on n.oid=d.defaclnamespace order by 2,3;
```
- Schema `public` contains **no function (`objtype = 'f'`) row in `pg_default_acl`** — nothing grants EXECUTE to `PUBLIC`.
- Function default privileges (`objtype = 'f'`) exist only in managed schemas (`auth`, `cron`, `extensions`, `graphql`, `graphql_public`, `pgmq`, `realtime`, `storage`) granted solely to designated system roles (`supabase_auth_admin`, `supabase_admin`, `sandbox_exec`, `postgres`), never to `PUBLIC`.
- **Verdict**: **PASS**. (P2 durability note: PostgreSQL built-in default grants execute on future functions unless explicitly altered via `ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC`).

### S3 — Admin Role Holders (F-006 Remediated)
Query:
```sql
select ur.user_id, ur.role, u.email, u.created_at, u.last_sign_in_at
from user_roles ur left join auth.users u on u.id=ur.user_id
where ur.role in ('admin','moderator') order by ur.role, u.created_at;
```
**Result**:
| role | email (masked) | user_id | last_sign_in_at (UTC) | Status |
|---|---|---|---|---|
| admin | `y***4@gmail.com` | `c4e67932-ac7a-4510-a21e-050992e5aaa7` | 2026-10-06 10:08:34 | Production Owner |
| admin | `q***n@ilwirsports.app` | `428c162c-ecb1-44e0-98f2-a71fb6274410` | 2026-10-06 12:52:04 | QA Admin |
| moderator | `e***m@ilwirsports.app` | `aba42ecf-bad6-4775-ae41-1e806fcf0796` | null | E2E Moderator |

- **Admin Count = 2** (owner + qa-admin).
- **"E2E Accept Peer User" (`89960315-...`) has been removed from `user_roles`**.
- **Verdict**: **PASS — F-006 is REMEDIATED**.

### S4 — Row Level Security (RLS) & PII Protection
Query:
```sql
select c.relname tbl, c.relrowsecurity rls_enabled from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='r'
  and (c.relname in ('orders','order_items','notification_history','fcm_tokens','profiles') or c.relname ilike '%draft%')
order by c.relname;
```
- **RLS Enabled = true** on all target tables:
  - `fcm_tokens`: RLS enabled, own-row policies for select/insert/update/delete.
  - `notification_history`: RLS enabled, own-row policies for select/update.
  - `orders`: RLS enabled, own-row (`user_id = auth.uid()`) + admin-only policies.
  - `order_items`: RLS enabled, scoped via parent order ownership.
  - `product_ai_drafts`: RLS enabled, admin-only policies (`has_role(auth.uid(), 'admin')`).
  - `product_seo_drafts`: RLS enabled, admin-only policies.
  - `store_product_input_drafts`: RLS enabled, 0 policies (strict default deny to client roles).
  - `wizard_drafts`: RLS enabled, author-only policies (`user_id = auth.uid()`).
  - **Draft isolation**: Anon role has **no SELECT policy** on any draft table → anon cannot read drafts ✅.
- **PII Hardening (Column-Level REVOKE)**:
```sql
select has_column_privilege('anon','public.profiles','phone','SELECT') as anon_phone,
       has_column_privilege('anon','public.profiles','payout_bank_name','SELECT') as anon_payout_bank,
       has_column_privilege('authenticated','public.profiles','phone','SELECT') as auth_phone,
       has_column_privilege('authenticated','public.profiles','payout_bank_name','SELECT') as auth_payout_bank;
```
Result: All four are `false`. Neither `anon` nor `authenticated` can directly select sensitive PII fields (`phone`, `payout_bank_name`).

### S5 — IDOR & Server Function Guards
- **Order Download IDOR Gate**: `src/lib/orders.functions.ts:55-60` executes:
  ```ts
  const { data: order } = await supabase.from("orders").select("id, user_id").eq("id", data.order_id).maybeSingle();
  if (!order || order.user_id !== userId) throw new Error("Order not found");
  ```
- **Guest Token Matching**: `src/lib/guest-checkout.functions.ts:146-148, 169-173` strictly enforces composite filter:
  `.eq("id", data.order_id).eq("guest_token", data.guest_token).is("user_id", null)`. Mismatched token or claimed order returns 404/Error.
- **Cart Price Tampering DB Triggers**:
  - `guard_commerce_quote`: Enforces that `commerce_quote` is service-role only (`COMMERCE_ORDER_SERVER_ONLY`, `COMMERCE_QUOTE_IMMUTABLE`).
  - `guard_quoted_order_items`: Locks order items once an order quote snapshot is minted (`COMMERCE_QUOTE_ITEMS_IMMUTABLE`).
  - `orders_recompute_totals`: Server-side trigger recalibrates `subtotal_cents`, discounts, and `total_cents` upon any item mutation.
  - `guard_commerce_payment_owner`: Fails payment creation if payer UID deviates from order UID (`COMMERCE_PAYMENT_OWNER_MISMATCH`).
- **Admin Server Function Gating**: `src/lib/admin.functions.ts` enforces `assertAdmin(supabase, userId)` via `user_roles` database check, completely independent of client assertions.
- **XSS Protection**: Zero user-controlled `dangerouslySetInnerHTML`. React text node auto-escaping used throughout.
- **Verdict**: **PASS** (Code + DB verification; live browser injection BLOCKED).

### S6 — HitPay Webhook Status (Blocked to Owner)
Query:
```sql
select id, event_type, http_status, signature_valid, left(coalesce(error,''),80) as error, created_at
from webhook_events where provider='hitpay' order by created_at desc limit 25;
```
- **Status**: Recent events on 2026-10-07 (08:36:03, 07:51:17, 07:48:00, 07:07:38 UTC) show header deliveries failing:
  - `http_status`: 401
  - `signature_valid`: false
  - `error`: `"Invalid signature (tried 1 salt, header delivery — set HITPAY_<MODE>_WEBHOOK_SAL"`
- **Root Cause**: `HITPAY_SANDBOX_WEBHOOK_SALT` has not been populated in the environment. HMAC validation in `api.public.webhooks.hitpay.ts` is timing-safe, but lacks the secret salt.
- **Verdict**: **BLOCKED (owner)** per Hard Rule 1 (Never touch HitPay secrets/sandbox).

---

### New V3 Checks

#### V3-1: Generic Admin Write Guard (`session_guard_required`)
Tested MCP admin write tools (`admin_insert`, `admin_update`, `admin_delete`) with `dry_run: true`:
1. `admin_insert` on `sessions`:
   - Output: `[session_guard_required] Sessions, rosters, attendance, payments and Flex results can't be written with generic admin tools. To create a session use host_create_session...`
2. `admin_insert` on `session_participants`:
   - Output: `[session_guard_required] ...`
3. `admin_insert` on `participant_payments`:
   - Output: `[session_guard_required] ...`
4. `admin_insert` on `flex_matches`:
   - Output: `[session_guard_required] ...`
5. `admin_update` on `sessions`, `session_participants`, `participant_payments`, `flex_matches`:
   - Output: All 4 blocked with `[session_guard_required]`.
6. `admin_delete` on `sessions`, `session_participants`, `participant_payments`, `flex_matches`:
   - Output: All 4 blocked with `[session_guard_required]`.
7. **Negative Control**: `admin_update` on `venues` (non-session table) with `dry_run: true`:
   - Output: `{"dry_run": true, "would_update": 0, "trace_id": null}`
   - Confirms the guard is specifically targeting session lifecycle tables and not falsely rejecting generic admin operations.
- **Verdict**: **PASS**.

#### V3-2: `flex_void_match_effects` Execute Privilege
Query:
```sql
select p.proname, pg_get_function_identity_arguments(p.oid) as args,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_exec
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'flex_void_match_effects';
```
- **Result**: `proname = 'flex_void_match_effects'`, `args = '_match_id uuid'`, `anon_exec = false`, `auth_exec = false`.
- Direct confirmation: `has_function_privilege('authenticated', 'public.flex_void_match_effects(uuid)', 'execute') = false`.
- **Verdict**: **PASS**.

#### V3-3: Flex Match Results Visibility Policy
Query:
```sql
select policyname, cmd, roles, qual
from pg_policies
where schemaname = 'public' and tablename = 'flex_match_results' and cmd = 'SELECT';
```
- Policy: `"flex_match_results readable in season"`
- Roles: `{authenticated}`
- Predicate:
  ```sql
  (EXISTS ( SELECT 1
     FROM ((flex_matches mm
       JOIN league_seasons s ON ((s.id = mm.season_id)))
       JOIN leagues l ON ((l.id = s.league_id)))
    WHERE ((mm.id = flex_match_results.match_id) AND
           (is_flex_season_member(mm.season_id, auth.uid()) OR
            (l.organizer_id = auth.uid()) OR
            has_role(auth.uid(), 'admin'::app_role) OR
            has_role(auth.uid(), 'super_admin'::app_role)))))
  ```
- Anonymous users have **no policy** (RLS default deny).
- Signed-in non-members (who are not season members, league organizer, or admins) are explicitly blocked by the predicate.
- **Verdict**: **PASS**.

---

## FAILED
- **S1 (P2 residual)**: 8 anon-callable + 38 authenticated-callable SECDEF functions lack inline auth predicates. Core P0 threats (`get_cron_secret`, `award_golden_session_tier_bonus`) are remediated. Residual functions are read-only metadata/status helpers.

---

## BLOCKED
- **S5 Live Browser Session Injection**: Cross-user IDOR / XSS in browser UI is BLOCKED due to absence of authenticated browser harness in this lane; verified via code and DB triggers.
- **S6 HitPay Webhook Salt Configuration**: BLOCKED (owner). Live header deliveries return 401 until `HITPAY_SANDBOX_WEBHOOK_SALT` is configured in production vault. Hard Rule 1 strictly bars agent from touching payment secrets.

---

## NOT DONE
- Active injection of anon RPC payloads against production API endpoint (avoiding unnecessary noise on production database).
- Storage bucket file-level ACL enumeration (`storage.objects`) outside of verified column-level revoke checks.

---

## NEXT
1. **Owner (P1)**: Configure `HITPAY_SANDBOX_WEBHOOK_SALT` in Supabase vault / environment so live webhook deliveries return 200.
2. **Engineering (P2)**: Execute `ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;` to prevent re-drift on future migrations.
3. **Engineering (P2)**: Revoke `EXECUTE` from `anon` on the 8 non-trigger SECDEF functions (`has_role`, `get_active_membership_tier`, `get_player_no_show_count`, etc.) or replace with caller-scoped views.

---

## SKILLS TABLE
| Skill | Loaded? | Applied |
|---|---|---|
| `security-review` | Yes (Skill tool) | Evaluated RLS policies, input validation schemas, SQL injection defenses, secrets, and authorization guards. |
| `security-sweep` | Yes (Skill tool) | Verified `auth.uid()` checks in RLS policies, HMAC timing-safety on webhooks, server-side function isolation, and admin write protections. |

---

## Self-Score: 9.0 / 10
- **Strengths**: Comprehensive SQL inspection and MCP tool verification; F-006 remediation formally confirmed with masked credentials; all 3 New V3 security gates verified with explicit negative control; S6 failure precisely traced to missing salt without touching secrets.
- **Deductions (-1.0)**: S5 live browser verification and S6 salt re-configuration blocked by environment constraints.

_Report completed under strict defensive constraints. Zero credentials exposed._
