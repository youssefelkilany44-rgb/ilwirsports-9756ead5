# Lane L1 — Security & RLS (Phase D v2 live acceptance)

- Target: https://ilwirsports.app — build SHA `57b536b9c3f717966dc7ad432025f5560cff9c18` (Spec 016 tip)
- DB: Lovable MCP `query_database`, project `30f83fcd-12f5-4c50-9ee3-df47d5332543` — **SELECT only** (no writes performed)
- Date: 2026-10-06 (UTC). Run from `D:/app/ilwirsports2/_codex_work/workspace-move-recovery`
- Hard rules honoured: HitPay SANDBOX untouched; no Lovable agent contact; no real-member accounts; no passwords printed; no secret-returning functions called; SELECT-only SQL.

---

## DID

Ran 6 read-only acceptance cases (S1–S6) against the live catalog + repo source. Verdicts:

| Case | Topic | Verdict |
|---|---|---|
| S1 | anon/auth-executable SECDEF fns with no auth check (F-010 regression) | **FAIL (P2 residual; P0 core remediated)** |
| S2 | `pg_default_acl` grants nothing to PUBLIC on functions | **PASS** (with P2 durability caveat) |
| S3 | admin holders — "QA Admin" / "E2E Accept Peer User" gone (F-006) | **FAIL** |
| S4 | RLS enabled on orders/order_items/notification_history/fcm_tokens/profiles/drafts (+ anon must not read drafts) | **PASS** |
| S5 | IDOR / cart-price tamper / guest-token / non-admin fn / XSS | **PASS (code+DB evidence)**; live browser injection BLOCKED |
| S6 | HitPay webhook rows + 200 on header deliveries + no "Invalid signature" spike | **FAIL** |

---

## EVIDENCE

### S1 — SECURITY DEFINER ACLs (F-010)
Query (non-trigger RPC-exposed SECDEF fns, no inline auth predicate):
```sql
select count(*) as total_non_trigger_secdef,
       count(*) filter (where has_function_privilege('anon',p.oid,'EXECUTE'))          as anon_callable_no_check,
       count(*) filter (where has_function_privilege('authenticated',p.oid,'EXECUTE')) as auth_callable_no_check
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.prosecdef
  and format_type(p.prorettype,null) not in ('trigger','event_trigger')
  and p.prosrc !~* '(auth\.uid|has_role|is_staff|is_suspended|current_setting|auth\.jwt|is_admin)';
```
Result: `total_non_trigger_secdef=128, anon_callable_no_check=8, auth_callable_no_check=38`.

- **F-010 P0 core REMEDIATED** — the two named exemplars are now NOT callable by anon or authenticated:
  - `get_cron_secret()` → `anon_exec=false, auth_exec=false` ✅
  - `award_golden_session_tier_bonus(uuid,uuid,int)` → `anon_exec=false, auth_exec=false` ✅
- **Residual (8 anon-callable, no inline check)** — info-disclosure oracles, P2:
  `has_role(uuid, app_role)`, `get_active_membership_tier(uuid)`, `get_player_no_show_count(uuid)`,
  `get_user_no_show_participant_ids(uuid[])`, `store_recent_aov_cents(int)`,
  `store_suggested_gwp_threshold_cents(int)`, `get_venue_activity_counts(uuid[],uuid)` (benign public),
  `store_public_product_metadata_by_id(uuid)` (benign public).
  → anon can call `rpc/has_role(<any-uuid>,'admin')` / `get_active_membership_tier(<any-uuid>)` and read role/tier/no-show facts about arbitrary users. No PII/secret returned → P2.
- **Residual (38 authenticated-callable, no inline check)** — mostly RLS predicate helpers taking an explicit `_user_id`/`_uid` (`is_staff`, `is_suspended`, `is_session_host`, `can_view_session`, `is_club_admin`, …) plus a few data fns (`get_top_card_referrers`, `season_mvp_counts`, `user_membership_tier`, `verify_session_qr_token`). Boolean/aggregate oracles → P2.
- All `admin_*`, `host_*`, `*_with_audit`, `confirm_*`, `decide_*` SECDEF fns carry an inline `has_role`/`auth.uid`/`is_staff` check (`has_any_check=true`).

### S2 — default privileges
```sql
select pg_get_userbyid(d.defaclrole) grantor, n.nspname schema, d.defaclobjtype objtype,
       array_to_string(d.defaclacl,', ') acl from pg_default_acl d
left join pg_namespace n on n.oid=d.defaclnamespace order by 2,3;
```
- `public` schema has **no function (`f`) default-ACL row** — nothing grants EXECUTE to `PUBLIC`/anon/authenticated. Only `S`/`r` rows exist (grantee `sandbox_exec`).
- The only `objtype='f'` rows are in `graphql`, `graphql_public`, `storage`, `auth`, `cron`, `extensions`, `realtime`, `pgmq` — grants go to named roles (`anon`,`authenticated`,`service_role`,`dashboard_user`) in Supabase-managed schemas, never to `PUBLIC`. **No PUBLIC grant → PASS.**
- P2 caveat: because there is *no* `public/f` default-ACL row, the built-in PostgreSQL default (`EXECUTE → PUBLIC`) still applies to **future** functions. The F-010 fix was per-function REVOKE; a `ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC` is not evidenced → new SECDEF fns can re-drift.

### S3 — admin holders (F-006) — **NOT remediated**
```sql
select ur.user_id, ur.role, u.email, u.created_at, u.last_sign_in_at
from user_roles ur left join auth.users u on u.id=ur.user_id
where ur.role in ('admin','moderator') order by ur.role, u.created_at;
```
Result (emails masked):
| role | email (masked) | user_id | last_sign_in (UTC) |
|---|---|---|---|
| admin | `y***4@gmail.com` (real owner) | c4e67932-… | 2026-10-06 10:08 |
| admin | `q***n@ilwirsports.app` (**"QA Admin"**) | 428c162c-… | **2026-10-06 10:22 (today)** |
| admin | `e***2@ilwirsports.app` (**"E2E Accept Peer User"**) | 89960315-… | 2026-09-30 11:07 |
| moderator | `e***m@ilwirsports.app` | aba42ecf-… | (never) |

**F-006 is NOT remediated** — both QA/E2E accounts still hold live `admin` on production, and the QA-admin session was active ~15 min before this probe.

### S4 — RLS + anon draft access
```sql
select c.relname tbl, c.relrowsecurity rls_enabled from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='r'
  and (c.relname in ('orders','order_items','notification_history','fcm_tokens','profiles') or c.relname ilike '%draft%');
```
Result — **RLS enabled = true on all**: `orders, order_items, notification_history, fcm_tokens, profiles, product_ai_drafts, product_seo_drafts, store_product_input_drafts, wizard_drafts`.
Policies (from `pg_policies`): orders/order_items = own-row + admin only; notification_history/fcm_tokens = own-row only; **drafts = authenticated + admin/author only → anon has NO SELECT policy on any draft table → anon cannot read drafts ✅**.
PII hardening (strong):
```sql
select has_column_privilege('anon','public.profiles','phone','SELECT'),   -- false
       has_column_privilege('anon','public.profiles','payout_bank_name','SELECT'),   -- false
       has_column_privilege('authenticated','public.profiles','phone','SELECT');     -- false
```
`profiles` contains `phone`, `payout_bank_name/holder/last4/encrypted`, `gender`, but **anon AND authenticated lack column-SELECT on all PII columns** (column-level REVOKE). The anon-visible `profiles read public or self` policy (`is_public=true OR id=auth.uid()`) therefore exposes only non-PII columns.

### S5 — IDOR / tamper / XSS (code + DB; live HTTP BLOCKED)
- **Another user's download id → refused**: `src/lib/orders.functions.ts:57-60` loads order by id then `if (!order || order.user_id !== userId) throw new Error("Order not found")` before minting a signed URL; storage RLS is the second gate (`storage.functions.ts:6-10,121`). ✅
- **Tampered `?user_id=` ignored**: all order/cart queries filter `.eq("user_id", userId)` from the session context, and RLS `orders` SELECT = `(auth.uid()=user_id) OR has_role(auth.uid(),'admin')` — a client-supplied user_id cannot widen scope. ✅
- **Guest token X on order Y refused**: `src/lib/guest-checkout.functions.ts:147` = `.eq("id",order_id).eq("guest_token",token).is("user_id",null)` → both must match; mismatch returns null. ✅
- **Cart price tampering → server recompute**: DB triggers enforce it, not the client — `guard_commerce_quote` (BEFORE INSERT/UPDATE on orders), `guard_quoted_order_items` (BEFORE I/U/D on order_items), `guard_store_cart_line` (cart_items), `orders_recompute_totals` (AFTER I/U/D on order_items → `trg_order_items_totals`), `guard_commerce_payment_owner` (payments). ✅
- **Non-admin server-fn calls refused**: `src/lib/admin.functions.ts` calls `await assertAdmin(supabase,userId)` at the head of every admin handler (≈30 sites, e.g. :144,:460,:537,…); admin status sourced only from `public.user_roles` (:218); SECDEF `admin_*` fns carry `has_role` checks. ✅
- **XSS**: no user-controlled `dangerouslySetInnerHTML` — only 3 sites: `components/ui/chart.tsx` (static), `lib/arena-engine.tsx:363` (static CSS keyframes), `routes/blog.$slug.tsx:159` whose `renderMd` HTML-escapes `[&<>"]` first (:98-102). Product title / chat / team name render via React text nodes (auto-escaped). ✅ (injection-by-construction; live browser test not run)

### S6 — HitPay webhook
```sql
select event_type,http_status,signature_valid,left(coalesce(error,''),80) error,created_at
from webhook_events where provider='hitpay' order by created_at desc limit 20;
```
- Rows **are** landing after publish (latest 2026-10-06 10:45 UTC) ✅ endpoint live.
- **Header deliveries FAIL**: every header delivery → `http_status=401, signature_valid=false`, error `Invalid signature (tried 1 salt, header delivery — set HITPAY_<MODE>_WEBHOOK_SALT)`.
- 3-day roll-up: `succeeded` 89×401, `completed` 63×401, `recurring_billing.subscription_updated` 46×401, `recurring_billing.method_attached` 23×401 → **221 rejected deliveries / "Invalid signature" spike** ✗.
- Cause: sandbox webhook salt env var not configured (code path `api.public.webhooks.hitpay.ts:315-322`). HMAC itself is **timing-safe** (`createHmac('sha256')` + `timingSafeEqual`, :22-28,:36-42) — security-sweep #2 PASS at code level.
- Observation (P2): a parallel `event_type='webhook_rejected', http_status=200, signature_valid=true` row stream exists (221 rows) — appears to be a second/legacy logging path; worth de-duplicating.

---

## FAILED
- **S1 (P2)**: 8 anon-callable + 38 authenticated-callable non-trigger SECDEF fns with no inline auth check remain (expect 0). P0 exemplars remediated.
- **S3 (P0/P1)**: F-006 NOT remediated — `q***n@ilwirsports.app` ("QA Admin") and `e***2@ilwirsports.app` ("E2E Accept Peer User") still hold live admin; QA-admin signed in 2026-10-06 10:22 UTC.
- **S6 (P1)**: All HitPay header webhook deliveries 401 / `signature_valid=false`; `HITPAY_<MODE>_WEBHOOK_SALT` not set; 221 "Invalid signature" events in 3 days.

## BLOCKED
- S5 live browser checks — XSS payload injection into product title / chat / team name; another-user download id → HTTP 404; tampered `?user_id=` over the wire; guest-token-over-HTTP. Reason: no authenticated QA browser session provided to this lane; HTTP-only. Marked BLOCKED, not failed.
- S6 live re-test of header delivery = 200 — cannot set/verify `HITPAY_<MODE>_WEBHOOK_SALT` (Hard rule 1: never touch HitPay keys/mode/secrets). BLOCKED to owner.

## NOT DONE
- Storage-bucket object-level RLS policy enumeration (`storage.objects`) — not required by S4 scope; adjacent to L2.
- RPC probes executed with the public anon key (would strengthen S1) — deliberately skipped to avoid touching keys.

## NEXT
1. **Owner (P0)**: remove `admin` from `q***n@ilwirsports.app` (428c162c-…) and `e***2@ilwirsports.app` (89960315-…); rotate those credentials (F-006).
2. **Owner (P1)**: set `HITPAY_SANDBOX_WEBHOOK_SALT` so header deliveries return 200; re-verify `webhook_events` signature_valid=true.
3. **Eng (P2)**: revoke EXECUTE from anon/authenticated on the 8+38 residual no-check SECDEF fns (or add inline checks); add `ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC` to stop re-drift.
4. **Eng (P2)**: de-duplicate the dual webhook logging path.
5. Re-run S5 live browser injection with a QA session (handoff to whichever lane owns browser harness).

## SKILLS TABLE
| Skill | Loaded? | Applied |
|---|---|---|
| security-review | Yes (Skill tool) | RLS/authorization, XSS, HMAC, secrets, error-leak checks |
| security-sweep | Yes (Skill tool) | RLS auth.uid verification, webhook timing-safe HMAC, secret scan, server-fn validation |

## self-score /10
**7.5 / 10.** All six cases covered with live SQL + source evidence; S1/S3/S6 defects located precisely with masked identifiers; strong PASS proof for S2/S4/S5. Deductions: S5 browser-level injection and S6 live re-verification were BLOCKED (no QA session / cannot touch HitPay salt), and S1 severity is a judgement call (P2 vs literal "0").

_No secrets, passwords, or real-member identifiers appear in this report. All emails masked._
