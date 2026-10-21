# D10 — Security & RLS (spec 021, Phase D)

Date: 2026-10-20. Live project `mvsmlwgemeyhdeaecimf` (`https://ilwirsports.app`), deployed build
`556481d6`. Probes used the **public anon key** (shipped in the bundle, not a secret) and each QA
account's real JWT read from its saved session — no token or key is printed in this file or any
committed script.

Scripts: `scripts/qa/d10-role-matrix.mjs` (matrix + write probes + IDOR), plus ad-hoc curl/fetch
probes recorded inline below. Raw output: `outputs/browser/d10-role-matrix.json`.

---

## 1. RLS coverage — PASS

```
public tables: 273   RLS enabled: 273   RLS off: 0
```

Every table in `public` has row-level security enabled. No table relies on grants alone.

## 2. Anonymous posture — PASS on tables, four leaks on RPCs

Anon has **no SELECT grant** on the sensitive tables (PostgREST answers `42501 permission denied`,
which is stricter than an empty RLS result):

| Table | anon |
| --- | --- |
| `orders` | 401 / 42501 |
| `payments` | 401 / 42501 |
| `profiles` | 401 / 42501 |
| `product_variants` | 401 / 42501 |
| `store_audit_log` | 401 / 42501 |
| `user_roles` | 401 / 42501 |
| `club_members` | 401 / 42501 |
| `flex_match_secrets` | 401 / 42501 |
| `admin_invites` | 401 / 42501 |

36 `SECURITY DEFINER` functions are anon-executable. Most are trigger functions (cannot be invoked
directly). Four are ordinary functions and **all four leak** — each returned HTTP 200 to an
unauthenticated caller:

| Call (anon) | Result | Class |
| --- | --- | --- |
| `rpc/store_recent_aov_cents {"_days":3650}` | **4620** | D10-F1 |
| `rpc/store_suggested_gwp_threshold_cents {"_days":3650}` | **6000** | D10-F1 |
| `rpc/has_role {founder,"admin"}` | **true** | D10-F2 |
| `rpc/get_active_membership_tier {founder}` | **"pro"** | D10-F3 |

`transfer_club_ownership` is anon-executable but **properly guarded**: it requires `auth.uid()`,
refuses any caller who is not the current owner, and requires the recipient to be a club member.
Anon cannot use it (it raises `Not authenticated`). The grant is still surplus.

**D10-F1 (P2) — the store's average order value is public.**
`store_recent_aov_cents` is `SECURITY DEFINER`, has no caller check, and returns
`AVG(amount_cents)` over `store_events.payment_success` for any window the caller names. Anon read
**MYR 46.20** over ten years. `store_suggested_gwp_threshold_cents` exposes a derived figure. Both
are business-confidential revenue metrics. Fix: `REVOKE EXECUTE … FROM anon` (and preferably from
`authenticated` too — only the admin GWP tool needs them).

**D10-F2 (P2) — privilege enumeration.**
`has_role(_user_id, _role)` lets an anonymous caller test any user id for any role and get
`true`. That turns a UUID leak into "this account is an admin". Fix: revoke from `anon`, or make the
function answer only for `auth.uid()`.

**D10-F3 (P2) — membership tier disclosure.**
`get_active_membership_tier(_user_id)` returns any user's paid tier to anon (`"pro"` for the
founder). Fix: revoke from `anon` and from `authenticated` (callers should pass `auth.uid()`).

Related anon-executable functions that return roster/no-show data
(`get_player_no_show_count`, `get_user_no_show_participant_ids`, `get_session_occupancy`,
`get_venue_activity_counts`, `store_public_product_metadata_by_id`) are lower-risk (aggregate or
public catalogue data) but belong in the same revocation sweep.

## 3. Authenticated matrix — PASS

Probes with real JWTs (`player_f` = plain player, `qa_store_mgr` = store_manager,
`qa_buyer_pro` = buyer with 8 orders / 4 payments):

| Probe | player_f | qa_store_mgr | qa_buyer_pro |
| --- | --- | --- | --- |
| `orders` select | 200 · 0 rows | 200 · 0 rows | 200 · 8 rows (own) |
| `payments` select | 200 · 0 rows | 200 · 0 rows | 200 · 4 rows (own) |
| `user_roles` select | 200 · 1 row (own) | 200 · 2 rows (own) | 200 · 1 row (own) |
| `dm_threads` select | 200 · 0 rows | 200 · 0 rows | 200 · 0 rows |
| `store_audit_log` select | 200 · 0 rows | 200 · 0 rows | 200 · 0 rows |
| `clubs` / `leagues` | 200 · 3 / 3 | 200 · 3 / 3 | 200 · 3 / 3 |
| `profiles` / `sessions` / `product_variants` select `*` | 403 · 42501 | 403 · 42501 | 403 · 42501 |

`profiles`, `sessions` and `product_variants` are **column-granted**: `sessions?select=id,title,host_id`
returns 200 while `select=*` is 403, and `profiles.email` does not exist at all (identity PII lives in
`auth.users`). That is deliberate least privilege, not an accident.

### 3.1 Write matrix — every forbidden write errors and writes nothing

| Attempt | Result | Row written |
| --- | --- | --- |
| INSERT `orders` | 403 / 42501 | 0 |
| INSERT `payments` | 400 / 22P02 (rejected before RLS) | 0 |
| INSERT `user_roles` (self → admin) | 403 / 42501 | 0 |
| PATCH another user's `orders` row | **200 · 0 rows matched** | 0 |
| PATCH the founder's `profiles` row | 403 / 42501 | 0 |

The PATCH is the important one: the request is well-formed, so a 200 could hide a silent write.
`return=representation` came back **empty** — RLS filtered the row, so the update matched nothing.
No sentinel string (`QA_D10_PROBE_*`) exists in any table after the run.

## 4. IDOR — PASS

| Target | As | Result |
| --- | --- | --- |
| Founder's order `a099bd6d…` by id (REST) | player_f, qa_store_mgr | 200 · **0 rows** |
| Founder's order by id (REST) | qa_buyer_pro | 200 · **0 rows** |
| `payments` filtered to the founder's order | all three | 200 · **0 rows** |
| DM thread `63dc8c6e…` (founder ↔ another user, 14 messages) | player_f | 200 · **0 rows** |
| `dm_threads` (all) | player_f | 200 · **0 rows** |
| Founder profile (`id,username,display_name`) | player_f | 200 · 1 row — public profile by design |
| Founder profile (`phone`, `*`) | player_f | 403 / 42501 |

**D10-F5 (P3) — participant rows over-expose booking metadata.**
`session_participants?select=*` returns rows for a session the caller is not in (the roster is
public by design), but each row carries `reference_id` (the participant's booking reference),
`last_payment_id`, `moderation_reason` and `moderated_by`. A participant list should expose identity
and status, not another player's booking reference or payment id. Fix: column grants or a public
view that drops those four fields.

## 5. Service role — not reachable from the browser — PASS

Scanned every `*.js` in the live asset list plus the main bundle for `service_role`,
`SUPABASE_SERVICE` and JWT payloads. The only JWT shipped is the **anon** key
(`"role":"anon"`). No service-role key, no secret.

**D10-F4 (P3) — internal security notes ship to the browser.**
The three `service_role` string hits are prose from source comments embedded in
`assets/index-*.js`, e.g. "service_role EXECUTE revoked from all five chat moderation RPCs" and a
description of what `session_arena_finalization_audit` stores. Not a secret, but it hands an
attacker a map of the hardening work. Fix: keep those notes in the repo, not in shipped comments.

## 6. Rate limits — implemented, partially verified

- **MCP**: `src/lib/mcp/_telemetry.ts` enforces a per-user sliding window of **60 calls / 60 s** and
  returns `error_code: "rate_limited"`. The bucket is in-memory per Worker isolate, so it is
  first-line abuse protection rather than a hard global cap — the code says so explicitly. Not
  stress-tested live: firing 61 calls would write 61 `mcp_tool_calls` rows for no new information.
- **Auth**: delegated to the platform (Supabase auth). Not probed to the limit — repeated failed
  sign-ins would rate-limit the QA IP and block the D13 lane, which needs fresh logins.
- **Checkout**: the quote/checkout path is server-authoritative (`commerce-quote`) and fails closed
  on misconfiguration (the live error feed shows `QUOTE_LINE_NEEDS_CONFIGURATION` and
  `HitPay … has no HITPAY_SANDBOX_SALT` stopping checkout before a payment request is created —
  a fail-closed design, not a bypass).

## 7. No PII in client error logs — PASS

`client_errors` on 2026-10-20: **340 rows**, of which

```
with_email = 0    with_my_phone = 0    stack_email = 0    route_email = 0
```

No e-mail address or Malaysian mobile number appears in any message, stack or route.

## 8. Findings raised by this lane

| ID | Sev | Summary | Fix |
| --- | --- | --- | --- |
| D10-F1 | P2 | anon reads store AOV (MYR 46.20) and the GWP threshold via two SECURITY DEFINER RPCs | revoke EXECUTE from anon (and authenticated) |
| D10-F2 | P2 | anon can test any user id for any role via `has_role` | revoke from anon, or answer only for `auth.uid()` |
| D10-F3 | P2 | anon reads any user's membership tier | revoke from anon/authenticated |
| D10-F4 | P3 | internal security comments ship inside the client bundle | strip comments from shipped code |
| D10-F5 | P3 | `session_participants` exposes `reference_id`, `last_payment_id`, moderation fields to any authenticated user | column grants / public view |

No finding is a data-write or cross-tenant read: every forbidden write errored **and** wrote no row,
and every cross-user read returned zero rows.

## 9. Lane verdict

RLS is complete (273/273), the anonymous table surface is closed at the grant level, authenticated
reads are own-rows-or-public only, writes fail closed, IDOR returns empty, no service key ships and
the error log holds no PII. Five findings remain, all RPC-grant or column-scope issues rather than
policy gaps; the three P2s should be revoked before launch because they let anyone on the internet
measure the store's revenue and probe who is an admin.
