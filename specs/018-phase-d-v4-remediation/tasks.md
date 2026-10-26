# Tasks — Spec 018 (Phase B input). Spec Kit 1.1.2. Plan: lanes below; spec.md = FR list.

## Autonomous Implementation Contract
Inspect before editing. Verify against the repo, not the report. Fix root causes. No TODOs, stubs or weakened tests.
Per task: UNDERSTAND → TRACE → IMPLEMENT → focused test + tsc → tick. No full suites, no build, no live E2E. Those belong to Phase C/D.

Environment:
- Worktree: `D:/app/ilwirsports2/_codex_work/phase-c-0929`, branch `fix/017-launch-blockers`, base `origin/main` 3747e1b17.
- Node: `/c/Users/joo/.workbuddy-ai/binaries/node/versions/22.22.2-6/node.exe`
- Tests: `node node_modules/vitest/vitest.mjs run <files>`
- Typecheck: `node node_modules/typescript/bin/tsc --noEmit -p .`
- Live column truth: `src/integrations/supabase/types.ts`

Never:
- touch secrets, HITPAY_MODE or `previewAuthStorage.ts`;
- message the Lovable bot;
- push (pushing is Phase C).

Run `git checkout -q public/version.json` after any build.

## STATE AT HANDOFF (uncommitted in worktree — REVIEW FIRST: `git diff`)
- **DONE, tested (lead):** refund failed-key retry. Files: `src/lib/refund/refund-order.ts`, `src/lib/refund-state-machine.ts`, the tests `refund-failed-key-retry-1008`, `refund-concurrency-and-persistence` and `staff-refund-state`. Refund suites pass 99/99.
- **DONE (lead):**
  - Spec Kit 1.1.2 scaffolding in `.specify/` (templates, scripts, workflows, extensions).
  - `.specify/feature.json` points to spec 018.
  - `specs/018-phase-d-v4-remediation/spec.md`.
- **PARTIAL, unverified (workers stopped mid-task):**
  - `src/components/store/useAddToCartFlow.ts`, `src/lib/store/free-claim.functions.ts`, `src/test/015-free-claim.test.tsx` → D-095
  - `src/lib/guest-account.server.ts`, `src/test/receipt-breakdown-wiring.test.ts` → D-275
  - `src/lib/store-paid-delivery.server.ts`, `src/test/store-paid-delivery.test.ts` → D-276
  - `src/lib/payment-qr-payload.ts`, `src/lib/qr-validator.ts` → D-135
  - `src/routes/api.public.og.session.$sessionId.ts` → D-076
  - `src/lib/mcp/tools/admin-season-close-readiness.ts` → D-257
  - The league and seo-ux workers may also have left edits. Run `git status`.
- **Live DB actions already done:** refund row `3f848daa` was set from UNVERIFIED to failed. Reason: it never reached HitPay.
- **Owner already did:** added `HITPAY_SALT` (the API-key salt) in Lovable Secrets. `HITPAY_SANDBOX_WEBHOOK_SALT` is present. **Publish is still required.**
- **Delete** the scratch folder `evidence_tmp_qr/`. Never commit it.

## Lane P — payments/store/membership (one agent). Skill: `engineering-payments-billing-engineer`, `react-patterns`
- [x] T001 D-095: review the partial diff. The server free-claim Zod `shipping` must be `.nullish()`, and the client must send `undefined` for digital products. Test: `src/test/015-free-claim.test.tsx` and new cases in `src/test/payments-fixes-1008.test.ts`.
- [x] T002 D-275: `guest-account.server.ts` `fetchOrderBreakdownWith` may select only real `orders` columns (check types.ts; `discount_cents` does NOT exist). Map the Subtotal, Discount and Shipping lines. On a read error, `console.error` with the order id. Test: `receipt-breakdown-wiring`.
- [x] T003 D-276: in `store-paid-delivery.server.ts` `resolvePaidOrder`, keep the paid-evidence check (a succeeded payment is required). For a paid order whose payment is `pending`/`pending_review`, return the new reason `store_paid_payment_not_captured`, retryable while attempts remain.
  - **Wrong implementation to avoid:** trusting `orders.status` alone. Live proof shows orders 26624c92 and fcbcbedc are simulator-paid sandbox orders with no capture.
  - Test: the pending case gives no email; a succeeded payment still delivers.
  - Output the SQL that marks those 8 jobs `suppressed`. The lead applies it in Phase C.
- [x] T004 D-157 (`src/routes/membership.tsx` ~318–334): when checkout errors, hide the overlay immediately. Show the friendly i18n text "Payments are temporarily unavailable. You have not been charged." with a Retry button. Log the raw error.
- [x] T005 D-176: the lower-tier "Manage"/downgrade action needs an AlertDialog confirm (current tier → new tier, effective date, current plan cancelled).
- [x] T006 D-155/156: `PerkGate.tsx:44–66` and `EarlyAccessGate.tsx:93`:
  - show the real MYR price from the same source `/membership` uses (never hard-coded);
  - add the `#tier` anchor;
  - fix the duplicated "ILWIR ILWIR+" at `PerkGate.tsx:58`.
- [x] T007 D-117: show "Awaiting payment" when no payment attempt exists. Keep "Confirming payment" only when an attempt exists. D-097: PDP sticky bar ≤80px at 375px, while tap targets stay ≥44px (`ProductDetail.tsx`).
- [x] T008 i18n keys for en/ms/ar/id/tr/ur/fr in `src/lib/i18n-domain-resources.ts` (append only). Run the i18n tests.

## Lane M — MCP + sessions (one agent). Skill: `react-patterns`, `security-review`
- [x] T010 D-135/215: review the partial diff. Accept EMVCo PFI `01` and `02`, keep the CRC16 and MY/DuitNow checks, and keep rejecting a URL QR. Tests (new `src/test/mcp-sessions-fixes-1008.test.ts`): 000201 ok, 000202 ok (compute CRC), URL rejected, bad CRC rejected.
- [x] T011 D-216/136: a vision-model guess is never accepted as a decoded payload. Return `qr_unreadable` ("upload a sharper, cropped photo of the QR").
- [x] T012 D-138: in `host_create_session` and `host_edit_session`, an ISO time with no offset is Asia/Kuala_Lumpur (+08:00). Echo the stored time in MYT. Test: `2026-10-09T21:30` → `13:30:00Z`.
- [x] T013 D-139/217: MCP-created sessions get a slug from the same helper the app's create path uses.
- [x] T014 D-076: review the OG partial diff. Format with `timeZone: "Asia/Kuala_Lumpur"`.
- [x] T015 D-075: extract a shared `canDeleteSession` + delete from `hostDeleteSession` (`src/lib/session-host-ops.server.ts`). Add a createServerFn that uses it (host or admin only), and a "Delete session" AlertDialog in `src/components/sessions/ManageSessionSheet.tsx` (~480), shown only when deletable. One rule for MCP and UI. i18n keys.
- [x] T016 D-257: review the `admin-season-close-readiness.ts` diff. Use only tables and columns present in types.ts (no `league_seasons.end_date`, no `league_matches`).

## Lane L — leagues (one agent). Skill: `database-migrations`, `postgres-patterns`
- [x] T020 D-255: Team HQ must not use a PostgREST embed of `profiles` from `league_team_players` (the FK points to `auth.users`). Fetch profiles with `.in('id', ids)` and merge. Roster MIN and MAX must be enforced and reachable.
- [x] T021 D-256: new migration `supabase/migrations/20261008230000_d256_league_grants.sql` (idempotent): `GRANT EXECUTE ON FUNCTION public.list_public_league_teams(<exact args>) TO service_role;`. Take the exact signature from types.ts or the creating migration. No anon grants.
- [x] T022 D-236: Flex staff force-confirm must go through the same authority as `organizerResolveDispute` / RPC `confirm_flex_match_result` (result, ratings, Honours, notify). Authorised server-side and idempotent. Share the code; do not duplicate it.
- [x] T023 D-235: show console dispute names (fix the profiles.id vs flex_players.id key). D-259: block cross-team duplicate players server-side, plus a trigger in the same migration. Never use a unique index that could fail on existing rows.
- [x] T024 D-260/237: localise Team League and the console strings (7 locales).
- [x] Test file: `src/test/leagues-fixes-1008.test.ts`.

## Lane S — SEO/auth/push UX (one agent). Skill: `marketing-seo-specialist`, `accessibility`
- [x] T030 D-335/336/337: one shared hreflang helper giving the full reciprocal set (7 locales + x-default). Use it in `src/routes/__root.tsx:307–312` and the locale routes. `/store` and the PDP get the set; noindex pages get none.
- [ ] T031 D-338/339/340: canonicals on `/leagues/<id>` and `/sessions/<id>`. Bad ids throw `notFound()` so the response is a real 404. D-341: PDP `og:image:type` taken from the file extension. D-342/343: fix the sitemaps. — open: converge 2026-10-09 line says T031-T034 stay open; no DONE record for T031
- [ ] T032 D-055: `LegalConsentGate.tsx:60` skips `/reset-password`, `/forgot-password`, `/auth/callback` and `/login`. D-056: a bare `/auth/callback` short-circuits to `/login` in ≤5s (`src/lib/oauth-callback-session.ts:13`). Keep `auth-callback-never-hangs-1008` green. D-057: signup records agreement versions, idempotently. — open: converge 2026-10-09 says DONE, but the same line says T031-T034 stay open; owner to confirm
- [ ] T033 D-198: show the push success toast only after the token row is persisted. D-196: fix the delivered_at stamp guard (no DB default change). D-195: never downgrade `fcm_tokens.platform` to `web`. — open: converge 2026-10-09 says DONE, but the same line says T031-T034 stay open; owner to confirm
- [ ] T034 D-321: hide the Playbook chip on `/checkout*` and `/cart`. D-158/238/262: fix the hydration mismatches that can be proven (move time/locale reads into effects). — open: converge 2026-10-09 says DONE, but the same line says T031-T034 stay open; owner to confirm
- [ ] Test file: `src/test/seo-ux-fixes-1008.test.ts`. — open: no task id; the same test file is covered by T069 [x]

## Lane X — security follow-up (after lanes). Skill: `security-review`
- [x] T040 The HitPay simulator ran on prod. In `src/lib/simulator-gate.ts`, allow it only when admin AND `HITPAY_MODE !== 'live'` AND the request host is not `ilwirsports.app` or `www.ilwirsports.app`. The simulator must never set an order to paid without a payment row marked simulated (`src/lib/hitpay-simulator.functions.ts:58`). Test with a negative control.

## Final (non-parallel)
- [x] T050 /speckit-converge against spec.md. Audit for leftover TODOs, stale callers, missing i18n keys and stray files (`evidence_tmp_qr/`, `scripts/_*.mjs`).
- [x] T051 Commit one commit per lane on `fix/017-launch-blockers`. Do NOT push. Then hand off to **Phase C**: review, push gate with `--build`, apply the T021 migration live, apply the T003 SQL, then owner Publish. After that comes **Phase D v5**, built from the v4 prompt and checking that the `/version.json` SHA equals the pushed SHA.

## Analyze (lead, 2026-10-08)
- Every FR-018-01…17 maps to a task. P0 FR-018-01 = owner Publish (secrets present) plus T003/T040 plus the refund retry (done).
- No two lanes share files. The i18n file is append-only per lane; conflicts are possible, so rebase-merge it at T051.
- Out of scope, carried to Spec 019:
  - Performance: D-315/316/317/319/320.
  - SECDEF hardening: D-295/296/297.
  - New features: D-258, D-175/177/178/179.
  - D-277, QA test hygiene.
- **CLEAN**

## Converge (2026-10-09, after Phase B commit c421d1d1d)
Assessed the codebase against spec.md. Done = checked above (lane tests: payments 11, mcp-sessions 25, leagues, simulator-gate 24, refund 99, auth/callback 18; tsc clean).
T032 (D-055, D-056) and T033 (D-198) and T034 (D-321) are DONE; the sub-items below are not, so T031–T034 stay open.

### Appended tasks (remaining Phase B work — gaps found by converge)
- [x] T060 D-338/339: add `<link rel="canonical">` to `src/routes/leagues.$leagueId.tsx` and `src/routes/sessions.$sessionId.tsx` heads (absolute https://ilwirsports.app URL, same helper other routes use).
- [x] T061 D-340: bad league/session ids → `throw notFound()` in the loader so SSR answers 404 (copy the product/club route pattern).
- [x] T062 D-341: PDP `og:image:type` derived from the image URL extension (webp/png/jpeg) or omitted.
- [x] T063 D-342/343: sitemap index stops listing an empty `sitemap-uk.xml`; locale URLs only where `hasLocaleTwin` is true (`src/lib/sitemap-shared.ts` already imports `HREFLANG_LOCALES`).
- [x] T064 D-057: email signup records accepted terms/privacy versions into `profiles_private` idempotently, via the same server fn existing users use.
- [x] T065 D-196: SW delivery-stamp guard reachable without changing DB defaults.
- [x] T066 D-195: `fcm_tokens` upsert never downgrades `android-pwa`/`ios-pwa`/`android`/`ios` → `web`.
- [x] T067 D-158/238/262: fix provable React #418 mismatches (time/locale reads moved to effects).
- [x] T068 Lane X follow-up: remove the dead "paid" option from `src/routes/admin.notifications.hitpay-simulator.tsx`.
- [x] T069 `src/test/seo-ux-fixes-1008.test.ts` covering T030/T032/T033/T034 + T060–T067.
- [x] T070 Verify the pre-existing `src/test/session-core-contract.test.ts:151` failure also fails at the pre-018 base (claimed by lane M); if it does, fix the test to target `findPublicSessionBySlug`.
