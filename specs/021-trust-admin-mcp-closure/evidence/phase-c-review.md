# Phase C — code review of spec 021 Phase B + live-defect fixes (2026-10-19)

Reviewer persona: `wb-expert-code-review-expert` (loaded via the Skill tool). Branch `fix/017-launch-blockers`,
worktree `_codex_work/phase-c-0929`. Scope: `origin/main...HEAD` (28 commits, 321 files, +29 842/−759) with
priority on migrations, authority, and the three live defects reported from the phone on 2026-10-19.

`origin/main` re-fetched 2026-10-19 19:1x MYT: 0 behind, 28 ahead — fast-forward, no bot commits to merge.

## Verdict

Phase B is mergeable after the Phase C fixes below. No blocker found in the Phase B migrations. Two Phase B
gate misses were found and fixed (stale MCP count pins). Three live defects were fixed at their owning boundary.

## Live defects (from the 2026-10-19 screenshots)

| # | Severity | Root cause (repo evidence) | Fix | Proof |
|---|---|---|---|---|
| L1 | 🔴 | Push banner showed raw `new row violates row-level security policy (USING expression)`. `fcm_tokens.token` is UNIQUE; clients `upsert(..., {onConflict:"token"})`. When a second account signs in on the same phone the row is owned by the first account; the UPDATE half is refused by `USING (auth.uid() = user_id)` (`20260530215354_…sql:61`). SELECT is own-rows only, so the client cannot even see the conflict. | `20261019120000_claim_fcm_token.sql` — narrow SECURITY DEFINER claim (token moves to `auth.uid()`, previous owner's topic subs for that token dropped, D-195 platform preserve kept, anon revoked, no policy widened). `src/lib/fcm-claim.ts` is the one write path for `fcm.ts`, `native-push.ts`, `fcm.functions.ts`; falls back to the old upsert only while the RPC is not deployed; UI never receives DB text. | `phase-c-live-defects` 15/15 (incl. negative controls); `fcm-registration` 6/6, `-extended` 9/9 |
| L2 | 🔴 | `fcm_topic_subscriptions` has INSERT/SELECT/DELETE policies but **no UPDATE policy** (`20260530101525_…sql`), so `upsert(onConflict:"token,topic")` failed on every re-subscribe; the error was ignored. | `ignoreDuplicates: true` (DO NOTHING) and the error is now returned. | `phase-c-live-defects` |
| L3 | 🟠 | "This session is for a specific player category" shown **twice** with no way forward. The toast used the localised sentence as title and the identical English `r.message` as description. DB gate is correct (host exempt; refuses when `profiles.gender` is NULL/mismatched). | `SetCategoryToJoinSheet` + `my-category.functions.ts`: the refusal opens a sheet on the page, reads the category through `get_my_profile_sensitive_fields`, sets it once (never offers a flip), then joins in the same motion; already-set → plain "isn't in your category" state. Duplicate description removed for the remaining refusals. 11 keys × 7 locales. | `phase-c-live-defects`; `015-join-errors` 7/7; `join-phone-inline-017` 10/10 |
| L4 | 🟡 | MCP `join_session_with_confirmation` mapped `PHONE_REQUIRED` / `CATEGORY_RESTRICTED` to "please try again" — a retry can never succeed. | Stable `phone_required` / `category_restricted` codes with the real next step. | `phase-c-live-defects`; `session-mcp-join-contract` 6/6 |

**Host sees JOIN** — not reproducible from code: `SessionDetailActionBar.tsx:97` renders Cancel / SCAN QR for
`isHost`, never Join. The phone was signed in as a different account than the MCP host (the push-token
cross-account conflict in L1 points the same way). Phase D D1.2 re-checks this live.

Implementation note caught in review: the first draft filtered `.is("gender", null)`; `authenticated` has no
SELECT grant on `profiles.gender` (table SELECT revoked `20260622204325`, per-column re-grant excludes gender),
so the WHERE would 42501. Rewritten to read through the RPC first.

## MCP "stays connected 24/7"

Repo truth from `node_modules` (not docs): `@lovable.dev/mcp-js@0.20.0` builds a fresh `McpServer` +
`WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined })` per request and verifies the
Bearer token every request — already stateless, nothing in memory to lose on a cold start. `@modelcontextprotocol/sdk@1.28.0`
turns thrown errors, invalid input and unknown tools into HTTP 200 `CallToolResult { isError: true }`.
Our `wrapTools` already wraps all 110 tools in try/catch.

Changed: `classifyToolError` gives the model a stable `[code] message — hint` (own `[code]` kept;
`not_permitted` without policy text; `invalid_input`, `not_found`, `conflict`, `timeout`, `uncaught`) and a
null handler result is an `empty_result` error.

Not changed, deliberately: advertised scopes. The likely cause of "drops" is token refresh — MCP clients use
the refresh token only when `offline_access` is advertised and granted (supabase/auth#2628; PR #2630 not merged
as written). Live AS metadata lists `offline_access` today, but `/oauth/authorize` acceptance could not be
proven without registering an OAuth client (probe hit `oauth_client_not_found` first). Advertising it against
an AS that rejects it would break every new sign-in. → Phase D D2 with owner approval.

Live probes (2026-10-19): `/.well-known/oauth-protected-resource` 200; `POST /mcp` without a token → 401 with
`WWW-Authenticate: Bearer realm="mcp", resource_metadata=…`.

## Phase B migrations (8, unapplied)

| File | Review |
|---|---|
| `20261017090000_has_role_admin_superset` | ✅ super_admin ⊇ admin only; scoped roles exact-match; grants re-asserted. 💭 `search_path = public` (not `pg_catalog, public`) — matches the existing function. |
| `20261017091000_admin_aggregates_journey_audit` | ✅ `p_actor` trust is safe: execute is service_role only, actor re-checked with `has_role`. |
| `20261017092000_store_safe_delete_and_audit` | ✅ advisory-locked idempotency, stale-preview refusal, protected fields, FK backstop. 🟡 recreates `audit_products` trigger → short `SHARE ROW EXCLUSIVE` on `products`; apply with lock_timeout 8 s and no idle-in-transaction (law 4). |
| `20261017094000_store_delete_confirm` | ✅ one audit row via the envelope; replay returns `changed:false`. |
| `…093000`, `…095000`, `20261018100000`, `20261019100000` | ✅ same envelope pattern; service-role only. |

None were applied by an agent: no Supabase credential, CLI or `psql` exists on this machine, and the repo law
makes the owner the applier. Order and procedure are in `PHASE_D_PROMPT.md`.

## Phase B gate misses (fixed)

- `all-mcp-tools-registered` and `mcp-boundary-audit` still pinned 108 tools; T043/T044 made it 110
  (`mcp-registry-count` already said so). Neither file was in the 67-file gate. Pins updated; the stronger
  invariant (every tool file imported and registered) was already passing.

## Pre-existing failures (not caused by Phase C — proven on a clean HEAD worktree)

- `venue-badge-social-proof-render` 12 failed and `sign-in-returns-to-intent` 1 failed on clean `0736780ba` too.
- `db-load-client-polling` "no forced focus refetch" fails only with the **uncommitted** working-tree edits to
  `src/components/store/BoostBanner.tsx` / `BoostDetailsCard.tsx` (passes on clean HEAD). Those edits are not in
  any commit and were not staged by Phase C.

## Client-bundle boundary (from the pre-push diff review)

- 🟠 **Fixed** `ProductDetail.tsx` (browser upsell read, 021 FR-007) imported `store-public-catalogue.server`.
  Pure guard moved to `store-public-catalogue-eligibility.ts`; the `.server` module re-exports it.
- **Fixed (naming)** `store/mutation-protocol.ts` (`node:crypto`) is only imported by a `.server` module →
  renamed `mutation-protocol.server.ts`.
- **Reviewer false positives fixed in `scripts/review-diff.cjs`**: 4 "undeclared dependency" criticals were regex
  literals in `.toMatch(/from "@\/lib\/i18n"/)` assertions; 1 (`@tanstack/start-server-core` in
  `021-root-locale.test.tsx`) is real but transitive and test-only → now reported as minor.
- **Guard portability**: the advisory bot-commit listing used `|| true` (not a cmd.exe command) and failed the
  remote check on Windows. JS try/catch now; the fast-forward gate itself is unchanged.
- Final guard run: `PRE-PUSH GUARD: OK — safe to push main (fast-forward only)`.

## RLS write-path audit

Read-only sweep by a `database-reviewer` agent; the HIGH rows below were re-verified by hand against the
migrations and call sites (trigger body `20260818093330_…sql:1-53`, `payments-flow.functions.ts:154-271, 981-998`,
`CinematicPaymentStage.tsx:139, 626`). SOURCE_READY only — no live `pg_policies` probe.

| # | Sev | Defect | Status |
|---|---|---|---|
| R1 | 🔴 HIGH, live since 2026-08-18 | `guard_participant_payment_update` lets a payer change only `method/receipt_*/notes/updated_at` while pending, so a player **cannot re-upload after "Re-upload required" or "Rejected"**. Worse (PGlite, exact text): its last check compares the `payment_review_status` column with `payment_status` literals → `operator does not exist: payment_review_status <> payment_status`, so **every** payer update of their own row errors. | **FIXED, SOURCE_READY + PGlite** — owner option (b): `20261019130000_payer_payment_rpcs.sql` (`resubmit_my_payment_receipt`, guard re-created with the enum fix and a flag trusted only for the exact transition shape). `choosePayAtVenue`/`submitReceipt` call it on the caller's client; legacy path only when the RPC is missing. Not applied live. |
| R2 | 🔴 HIGH | `requestRefund` sets `status:'refund_requested'` with the payer's client → same guard → every refund request fails. | **FIXED, SOURCE_READY + PGlite** — `request_my_refund` (own + approved only, idempotent, writes the ledger row). |
| R3 | 🟡 MED | Payer-triggered receipt OCR: `claim_receipt_ocr`'s status update is still refused for a payer (the guard reads the JWT role); the scan never runs. Host-triggered scans work. | OPEN — needs the same pattern for the OCR verdict write (a third RPC); out of the owner's option-(b) scope. |
| R4 | 🟡 MED | `payment_refund_events` has SELECT policies only; host decide / refund ledger inserts are silently dropped (errors unchecked). | Player refund-request row now written by `request_my_refund`; host paths OPEN. |
| R5 | 🟡 LOW-MED | `notifications` has no INSERT policy; ~10 sites insert a bell row for another user (payment decisions, waitlist promotion, league/tournament approvals, "You're Verified"). Push still goes out via `notifyUsers`. | NOT FIXED — route through the existing `create_notification` RPC |
| R6 | 🔵 LOW | `setBadgePin` updates `user_achievements` with no UPDATE policy → 0 rows, returns `ok:true`; pin never persists. | NOT FIXED |
| R7 | 🔵 LOW | `payment_message_reports` upsert without `ignoreDuplicates`, no UPDATE policy → second report of the same message fails. | NOT FIXED |
| R8 | ✅ fixed | `fcm_tokens` cross-account upsert; `fcm_topic_subscriptions` re-subscribe. | Fixed in `4ce042d86` |

Unconfirmed (need a live ACL probe): `select *` on `sessions` after the per-column grant in
`20260930103000_session_core_privacy_waitlist.sql` (`sessions-mine.functions.ts`, `sessions.functions.ts:1870`);
direct `sessions` INSERT from `leagues.functions.ts:875` / `tournament-registrations.functions.ts:261`.

Negative controls (correctly allowed): `dm_reads` upsert (own key, INSERT+UPDATE policies), `toggleFollow`
(`ignoreDuplicates`), profile/onboarding writes ("profiles update self" + table re-grant `20260815072840`).

Not covered by the sweep: arena tables, fixtures/teams, league/flex/tournament organizer paths, admin-only pages.

## Pre-existing failures also seen (clean HEAD, not Phase C)

`service-role-rpc-guard` (1) and `catalogue-consumers-converted` (1) fail identically on clean `0736780ba`.
