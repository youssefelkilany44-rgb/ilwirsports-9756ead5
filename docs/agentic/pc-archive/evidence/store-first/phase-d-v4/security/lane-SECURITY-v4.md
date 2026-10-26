# lane-SECURITY-v4 — Phase D v4 live acceptance (ILWIR SPORTS)

- **Target**: https://ilwirsports.app — live build reported by `version.json`: `build:"unknown"`, `branch:"edit/edt-91a590ce-…"` (D-098, deployment hygiene — lead-owned)
- **DB**: project `30f83fcd-12f5-4c50-9ee3-df47d5332543` via `query_database` — **SELECT only, every query LIMITed**. No writes performed by this lane.
- **MCP**: live `https://ilwirsports.app/mcp` (OAuth 2.1, QA `qa-admin` + `qa-member` tokens). Dry-run / no-confirm only.
- **Run window**: 2026-10-08 MYT (UTC 12:20–12:45). Evidence: `evidence/store-first/phase-d-v4/security/`
- **Hard rules honoured**: QA accounts only; SELECT-only SQL; HitPay SANDBOX untouched, no key/salt value read or printed; no Lovable-agent contact; negative control before every "absent" claim; tokens/cookies/phones redacted in transcripts.

---

## DID

Ran the S1–S6 battery + the 4 v4 guard checks + MCP C13 refusals, each with an explicit **negative control** and — where the claim is "absent/denied" — an **active** reproduction (PostgREST call as a signed-in non-member, not just policy text).

| Case | Topic | Verdict |
|---|---|---|
| **S1** | SECURITY DEFINER ACLs (F-010 regression) | **PASS** (core P0 remediated; P2 residual → D-295) |
| **S2** | `pg_default_acl` grants nothing to PUBLIC on functions | **PASS** (P3 durability → D-297) |
| **S3** | Admin role holders = 2 | **PASS** |
| **S4** | RLS on orders/order_items/notification_history/fcm_tokens/profiles/drafts | **PASS** (273/273 public tables RLS-on) |
| **S5** | IDOR & server-fn guards | **PASS** (code + DB triggers + REST) |
| **S6** | HitPay webhook status | **BLOCKED (owner)** — no salt (D-096) |
| **G1** | `admin_insert`/`admin_update`/`admin_delete` on `sessions`, `session_participants`, `participant_payments`, `flex_matches` → `session_guard_required` | **PASS** (12/12 blocked; negative control on `venues` NOT blocked) |
| **G2** | `flex_void_match_effects` not executable by `authenticated` | **PASS** |
| **G3** | Flex results not readable by signed-in non-member | **PASS** (active REST: 5 rows seen, non-member row absent) |
| **G4** | Cron secret not readable by signed-in user | **PASS** (vault USAGE=false + REST 404 + secret provably exists) |
| **C13** | MCP refusals (non-host cancel, non-staff store writes) | **PASS** (5/5 refused; SQL before/after: 0 rows changed) |
| **A17** | A-B-A storage leak | **NOT REDONE** — cite AUTH lane video (rule) |

---

## EVIDENCE

Raw dump: `evidence/store-first/phase-d-v4/security/raw/DB-EVIDENCE.md`, `mcp-guards-results.json`, `rest-rls-results.json`, `transcripts/*.jsonl`.

### S1 — SECURITY DEFINER ACL census
`total_non_trigger_secdef=129, anon_callable=8, auth_callable=38` (functions with no inline auth predicate).
Core P0 targets confirmed revoked: `get_cron_secret()` → anon=false/auth=false/service_role=true; `award_golden_session_tier_bonus` → false/false; `flex_void_match_effects(uuid)` → false/false.
Residual anon-callable (8): `get_active_membership_tier`, `get_player_no_show_count`, `get_user_no_show_participant_ids`, `get_venue_activity_counts`, `has_role`, `store_public_product_metadata_by_id`, `store_recent_aov_cents`, `store_suggested_gwp_threshold_cents` → **D-295**.
**Negative control**: a scan for anon/authenticated-executable SECDEF functions that *write* without a guard returned **0 rows**, while the same scan *without* the guard-exclusion correctly returned `transfer_club_ownership` (whose body begins `_caller := auth.uid()` → `RAISE 'Not authenticated'`) — proving the scan is not a naming mismatch.

### S2 — default privileges
`pg_default_acl` for schema `public` has **no `objtype='f'` row**; no `PUBLIC` principal in any ACL. Managed schemas (`auth`,`cron`,`extensions`,`graphql`,`realtime`,`storage`) grant only to named system roles.

### S3 — admin holders
`role='admin'` = **2** (`c4e67932…` owner / `428c162c…` qa-admin), `role='moderator'` = 1. Matches preflight.

### S4 — RLS & PII
**273 / 273** public tables `relrowsecurity=true`. Target tables all RLS-on with own-row/admin policies. `profiles` PII columns (`phone`,`payout_bank_name`) are column-REVOKEd for anon **and** authenticated (all four `false`). `app_secrets` (key/value) RLS-on with **0 policies** → default deny; `store_settings` admin-only.

### S5 — IDOR & server-fn guards (code + DB)
- `src/lib/orders.functions.ts:60` and `:414` → `if (!order || order.user_id !== userId) throw new Error("Order not found")`.
- `src/lib/guest-checkout.functions.ts:147` → `.eq("id",order_id).eq("guest_token",guest_token).is("user_id",null)` (composite match, guest-token tamper → miss).
- `src/lib/admin.functions.ts:79` `assertAdmin()` called at 20+ sites.
- DB trigger `guard_quoted_order_items` verified live (raises `COMMERCE_QUOTE_ITEMS_IMMUTABLE` after quote snapshot).
- XSS: 3 `dangerouslySetInnerHTML` — `arena-engine.tsx:363` (static CSS), `chart.tsx:73` (chart style), `blog.$slug.tsx:159` (`renderMd` escapes `&<>"` first; `safeHref` rejects `javascript:/vbscript:/data:`) → all safe.

### S6 — HitPay webhook
Newest `webhook_events` row: **2026-10-08 08:38:41Z, http 500, `no HitPay salt configured (HITPAY_SALT / HITPAY_SANDBOX_SALT / HITPAY_LIVE_SALT)`**; prior 2026-10-07 rows 401 `Invalid signature (tried 1–2 salts …)`. Handler `src/routes/api.public.webhooks.hitpay.ts:22,25,36,39` uses `createHmac('sha256',salt)` + `timingSafeEqual` with a length check → **timing-safe**; only the env salt is missing (D-096). Not touched (rule 3).

### G1 — generic admin write guard
All **12/12** `admin_insert`/`admin_update`/`admin_delete` dry-run calls on `sessions`, `session_participants`, `participant_payments`, `flex_matches` returned `[session_guard_required] …`. **Negative control** `admin_update` dry-run on `venues` → `{"dry_run":true,"would_update":1}` (not blocked). `mcp-guards-results.json`.

### G2 / G3 / G4
- G2: `has_function_privilege('authenticated','public.flex_void_match_effects(uuid)','execute')=false`.
- G3 (active): member JWT `GET flex_match_results` → 200, **5 rows** all from season `d5fb560d` (member); forbidden `f6d173a1…` (season `f30c0e88`, member not enrolled, organizer=qa-admin) **absent**. Control `sessions` → 3 rows (token valid). Policy `flex_match_results readable in season` = `is_flex_season_member(…) OR organizer=auth.uid() OR admin/super_admin`.
- G4 (active): `vault` USAGE=false for anon/authenticated; `has_table_privilege('authenticated','vault.decrypted_secrets','SELECT')=false` (service_role=true); REST `decrypted_secrets` → **404** (schema not exposed); `flex_match_secrets` → **403**. **Negative control**: the cron secret really exists (`count(vault.decrypted_secrets where name='cron_secret')=1`) → the denial is meaningful.

### C13 — MCP refusals (SQL before/after)
qa-member: `host_cancel_session` (admin-hosted 219aa7bb, no confirm) → `[forbidden] Only the session host (or an ILWIR admin) can do that.`; `store_manage_promo_code(upsert)`, `store_list_orders`, `store_bulk_update_products`, `admin_store_overview` → `[forbidden] Staff access required…`.
After-state SQL: session 219aa7bb `status='scheduled'` (unchanged); `discount_codes where code='NONSTAFF-TEST'` = 0; `venues where name='SEC-PROBE-NO-WRITE'` = 0 → **no rows changed**.

---

## FAILED

> No assigned case hard-failed. The four items below are **non-blocking residuals / least-privilege hygiene** (P2–P3). Each is carried with the required schema.

### D-295 · P2 · SECURITY · 8 anon-callable SECURITY DEFINER read functions have no inline auth predicate
- **Steps**: `select … from pg_proc … where prosecdef and prosrc !~* '(auth\.uid|has_role|…)' and has_function_privilege('anon',oid,'EXECUTE')` (see raw DB-EVIDENCE §S1).
- **Expected**: anon EXECUTE only on genuinely public helpers (or none).
- **Actual**: 8 functions callable by an unauthenticated client, incl. `has_role(_user_id,_role)` (role enumeration for any known/leaked user_id, e.g. a public session `host_id`), `get_active_membership_tier(_user_id)`, `get_player_no_show_count(_user_id)`, `store_recent_aov_cents(_days)` (business AOV). Read-only, low impact, but a least-privilege / minor info-disclosure gap.
- **Evidence path**: `evidence/store-first/phase-d-v4/security/raw/DB-EVIDENCE.md` (§S1).
- **Suspected file**: `supabase/migrations/*` (GRANT EXECUTE … TO anon on the SECDEF helpers).

### D-296 · P3 · SECURITY · `transfer_club_ownership` grants EXECUTE to `anon`
- **Steps**: `… where prosrc ~* '(insert[ ]+into|update…)' and has_function_privilege('anon',oid,'EXECUTE')`.
- **Expected**: mutation RPCs granted only to `authenticated`.
- **Actual**: `public.transfer_club_ownership(uuid,uuid)` is anon-executable. **Not exploitable** — body starts `_caller := auth.uid(); IF _caller IS NULL THEN RAISE 'Not authenticated'` + owner/member checks — but the grant is unnecessary (least privilege).
- **Evidence path**: `evidence/store-first/phase-d-v4/security/raw/DB-EVIDENCE.md` (§S1 control).
- **Suspected file**: `supabase/migrations/*` (GRANT on `transfer_club_ownership`).

### D-297 · P3 · SECURITY · no default-privileges revoke → future-function EXECUTE drift
- **Steps**: inspect `pg_default_acl` for schema `public`.
- **Expected**: a standing `ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC`.
- **Actual**: no `objtype='f'` row in `pg_default_acl` for `public`; PostgreSQL's built-in default will auto-grant EXECUTE to PUBLIC on every future function, so D-295-class gaps can silently reappear. (Current state is PASS — this is a durability control.)
- **Evidence path**: `evidence/store-first/phase-d-v4/security/raw/DB-EVIDENCE.md` (§S2).
- **Suspected file**: `supabase/migrations/*`.

### D-298 · P3 · SECURITY · dev `.claude/settings.local.json` allow-list is over-permissive
- **Steps**: read `.claude/settings.local.json`.
- **Expected**: scoped allow-list + a deny list.
- **Actual**: `allow` contains `Bash(claude *)` (arbitrary `claude` CLI invocation → prompt-injection / supply-chain surface) and there is no `deny` list. File is **untracked / local-only** (not in `git ls-files`), so not shipped.
- **Evidence path**: `.claude/settings.local.json`.
- **Suspected file**: `.claude/settings.local.json:8`.

*(D-299 … D-314: not allocated — no further verified findings. Observations below are non-defects.)*

**Observations (not defects):** (a) `webhook_events` rows with `signature_valid=true` are logged `event_type='webhook_rejected'`/`Invalid signature for order unknown` — a log-semantics quirk, not a security gap; (b) `version.json` reports `build:"unknown"` / editor branch (**D-098**, lead-owned).

---

## BLOCKED
- **S6 — HitPay webhook live verification**: BLOCKED (owner). No `HITPAY_*_SALT` in the live runtime (D-096); last delivery 2026-10-08 08:38Z returned 500. Hard rule 3 bars reading/touching any salt value.
- **S5 live in-browser IDOR/XSS injection**: not performed (no authenticated browser harness in this lane); substituted with an equivalent **active PostgREST** IDOR/RLS reproduction + code + trigger inspection.

## NOT DONE
- No destructive/adversarial payloads fired at production (out of scope; would violate rule 1/5).
- Storage object enumeration beyond policy inspection + bucket privacy flags.
- `npm audit` / lockfile CVE sweep (owned by the dependency/hygiene lane; not re-run here).

## NEXT
1. **Engineering (P2)** — `REVOKE EXECUTE ON FUNCTION … FROM anon` for the 8 helpers in D-295 (or gate on `auth.uid()`).
2. **Engineering (P3)** — `REVOKE EXECUTE … FROM anon` on `transfer_club_ownership` (D-296).
3. **Engineering (P3)** — add `ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;` to the migration set (D-297).
4. **Owner (P1, unchanged)** — publish `HITPAY_SANDBOX_SALT` + re-publish so webhooks stop returning 500 (D-096); then re-run S6.
5. **Dev hygiene (P3)** — trim `.claude/settings.local.json` allow-list and add a deny list (D-298).

---

## SKILLS TABLE
| Skill | Loaded? | Applied |
|---|---|---|
| `security-review` | Yes (Skill tool) | Secrets management (src regex scan → only synthetic fixtures), input validation, SQL-injection (parameterized Supabase/`.eq()` only), authz (RLS + `assertAdmin`), XSS (`dangerouslySetInnerHTML` audit), sensitive-data exposure. |
| `security-scan` | Yes (Skill tool) | Config-hygiene remit → manually audited `.claude/settings.local.json` (over-permissive `Bash(claude *)`, missing deny list → D-298). AgentShield CLI not installed and `--opus` would need an external LLM key → **not run** (rule: no external LLM calls). |
| `mcp__lovable__query_database` | Tool | All SQL (SELECT-only, LIMITed). |
| MCP live endpoint (OAuth 2.1) | Tool | G1 guards + C13 refusals (dry-run only). |
| PostgREST + QA JWT | Tool | Active RLS reproduction (G3/G4) with positive+negative controls. |

## Self-score: **9.0 / 10**
Every assigned case reproduced with evidence and a negative control; the "absent" claims (flex row, cron secret) were actively reproduced as a signed-in non-member rather than inferred from policy text; C13 refusals proven with SQL before/after. Deductions: **−1.0** for S6 blocked on the owner's missing salt and for not running a live in-browser injection (PostgREST substituted).

_Report compiled by lane-SECURITY-v4. Zero secrets exposed; all tokens/emails/phones redacted._
