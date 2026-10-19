# PHASE D PROMPT — live verification of spec 021 + Phase C fixes

Paste this whole file to the Phase D agent. Read `HANDOFF.md` (top entry) and
`specs/021-trust-admin-mcp-closure/evidence/phase-c-review.md` first.

## Entry gate (do not start until all are true)

1. `https://ilwirsports.app/version.json` `sha` equals the pushed `main` SHA from the Phase C check-out.
   If it does not, STOP — the owner has not Published. A push to `main` is not a deploy.
2. The owner confirms these migrations are applied live, in this order, each with
   `SET lock_timeout = '8s'`, a rolled-back dry run first, and no `idle in transaction`
   sessions waiting (repo MERGE/PUSH/PUBLISH LAW, rule 4):
   `20261017090000_has_role_admin_superset` → `20261017091000_admin_aggregates_journey_audit`
   → `20261017092000_store_safe_delete_and_audit` → `20261017093000_reject_worship_analytics`
   → `20261017094000_store_delete_confirm` → `20261017095000_store_variants_confirm`
   → `20261018100000_store_product_images_confirm` → `20261019100000_store_variant_packages_confirm`
   → `20261019120000_claim_fcm_token` → `20261019130000_payer_payment_rpcs` (Phase C).
   Prove each with a catalog read (`pg_proc` / `pg_trigger`), not with the owner's word.
3. HitPay stays SANDBOX for all of Phase D. The live flip is a separate, owner-authorised step after Phase D signs off.

## Rules

- Never message or prompt the Lovable agent. Never force-push. Never read or print secrets.
- Evidence classes, never mixed: `SOURCE_READY` / `LOCAL_TESTED` / `LIVE_DB_PROVEN` / `DEPLOYED_BROWSER_PROVEN`.
- Every check below needs a positive case AND a negative control. A grep returning zero is a naming mismatch until proven otherwise.
- 375 px is a first-class target. Measure the DOM, do not trust a screenshot alone.
- Report: `DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT / SKILLS TABLE / self-score`. `NOT DONE` is never empty while work remains.

## D1 — The three live defects from 2026-10-19 (highest priority)

| # | Defect | Live proof required |
|---|---|---|
| D1.1 | Push: "new row violates row-level security policy (USING expression)" when a second account signs in on the same phone | Two test accounts, one device/browser profile. Sign in A → enable push → sign out → sign in B → enable push. Expect: no error banner, no toast; one `fcm_tokens` row for that token with `user_id = B`; A's `fcm_topic_subscriptions` for that token gone. Negative: anon `rpc('claim_fcm_token')` is refused. |
| D1.2 | Join on a men/women session by an account with no category showed the same sentence twice and no way forward | Account with `profiles.gender IS NULL` opens a MEN ONLY session → Join → the "Which sessions are yours?" sheet opens (no toast) → Men → joined in the same motion. Negative: an account already set to the other category gets the "isn't in your category" state, no write, no retry loop. Host of the session sees Cancel / SCAN QR, never Join. |
| D1.3 | MCP join returned "please try again" for refusals a retry can never fix | Via the MCP connector: `join_session_with_confirmation` on a category-restricted session with a no-category account returns `category_restricted`; with no phone returns `phone_required`. |

Note for the owner: the 2026-10-19 screenshots were taken signed in as a **different account** than the MCP host
(`SessionDetailActionBar` gives the host Cancel / SCAN QR, never Join). Confirm which account the phone uses before
reporting D1.2 as "host sees Join".

## D2 — MCP connector stays connected ("one authorization, 24/7")

Repo truth (Phase C, read from `node_modules`, `@lovable.dev/mcp-js@0.20.0` + `@modelcontextprotocol/sdk@1.28.0`):
- Transport is already stateless (`sessionIdGenerator: undefined`, fresh server per request, Bearer verified per request). No in-memory session map exists to lose on a cold start.
- Every tool error — thrown, invalid input, unknown tool — already returns HTTP 200 with a `CallToolResult` `isError: true`. Phase C made the text a stable `[code] message — hint`.

What is NOT proven and is the most likely cause of "drops": **token refresh.** Supabase's hosted OAuth server
issues refresh tokens, but MCP clients (claude.ai, ChatGPT, Copilot) only use them when `offline_access` is
advertised and granted (supabase/auth#2628; fix PR #2630 was not merged as written). On 2026-10-19 the live AS
metadata (`/.well-known/oauth-authorization-server/auth/v1`) DID list `offline_access`, but whether
`/oauth/authorize` accepts it could not be checked without registering an OAuth client.

Phase D steps (owner approval needed for step 1 — it creates an OAuth client on the project):
1. Register one throwaway public client via DCR; call `/oauth/authorize?...&scope=openid%20offline_access`.
   - Accepted → add `scopes_supported: ["openid","email","profile","offline_access"]` to the protected-resource
     metadata (mcp-js handler options) and re-test a full connect in claude.ai.
   - Rejected ("unsupported scope") → do NOT advertise it (it would break every new sign-in); record BLOCKED on Supabase.
2. Supabase Auth settings (dashboard, owner): confirm "Time-box user sessions" and "Inactivity timeout" are OFF
   and refresh-token rotation reuse interval is ≥ 10 s. Any of these silently ends MCP sessions.
3. Live soak: connect claude.ai once, call `get_my_profile` now, then again after 75 min idle. Expect no re-auth
   prompt. Repeat once in ChatGPT and Cursor if available. Record timestamps.
4. Probe: `POST /mcp` without a token → 401 with `WWW-Authenticate: Bearer ... resource_metadata=...`.
   `POST /mcp` with a valid token and a bogus `Mcp-Session-Id` → 200 (stateless accepts it). Nonsense tool name → 200 `isError`.

## D3 — Spec 021 live rows (BLOCKED in Phase B, never PASS without a live run)

Run the twelve FR-047 rows recorded BLOCKED in `evidence/phase-b-gate.md` (share identity, recap, CUJ-5, honours,
captain transfer, standings, close paths, qualifier idempotency, queue RLS), plus:
- Admin authority: a `super_admin`-only account passes every `has_role(...,'admin')` gate after `20261017090000`.
- Exact admin totals equal `count(*)` from the catalog for the same window (no capped sample).
- Store safe delete: product with an order → `has_orders`, no delete; product without → deleted, exactly one `store_audit_log` row; replay with the same key → `changed:false`.

## D4 — Store readiness for the HitPay flip (sandbox only in Phase D)

- Buyer states at 375 px and RTL (`ar`): empty, loading, failed, success, out of stock — each visible and actionable.
- Sandbox checkout end to end for: physical product, digital product (library download after paid webhook only), session fee, club fee, membership. Each must mark paid only from the signed webhook.
- `resolveHitpayMode`: confirm every checkout surface resolves through it (no surface reads `HITPAY_MODE` directly).
- Produce a one-page flip checklist for the owner (env keys, salt, webhook URL, a RM1 live test, rollback). Do not flip.

## D5 — App-wide RLS write paths

Phase C ran a read-only audit of every user-scoped insert/upsert/update/delete against the latest policies
(`evidence/phase-c-review.md` § RLS, rows R1–R7). For each row: reproduce live with a test account, then fix with
a forward-only migration or a narrow SECURITY DEFINER RPC (never by widening a policy to `true`).

**R1/R2 first (HIGH, payments) — fixed in `20261019130000`, prove it live after apply:**
paid sandbox session, test player + host. (1) Player uploads a receipt → host "Re-upload required" → player
re-uploads → status `pending`, new receipt, host sees it. (2) Same after "Rejected". (3) Host approves → player
requests a refund → `refund_requested` + exactly one `payment_refund_events` row; tap again → still one row.
Negatives: player cannot set `approved` directly; a stranger's `request_my_refund` → `NOT_YOUR_PAYMENT`;
resubmit on an approved payment → "already settled". R3 (payer OCR) and R4 (host ledger rows) remain open.

## D6 — UI/UX sweep (375 px first)

Sessions list/detail, Join flow, Store, Checkout, Profile, Notifications settings, Admin journey tab.
Every control acts; no raw database text ever reaches a user (search the live DOM for "row-level security",
"violates", "PGRST", "42501"); empty/loading/error/success states exist; reduced-motion respected.

## Exit

Phase D signs off only when D1 and D2.3 are `DEPLOYED_BROWSER_PROVEN`, D3/D4 have no FAIL, and NOT DONE lists
only owner-only items (the HitPay live flip).
