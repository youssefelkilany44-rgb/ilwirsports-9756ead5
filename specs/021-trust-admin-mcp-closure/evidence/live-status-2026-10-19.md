# Live status — 2026-10-19 (evening, MYT)

## Code

- `main` pushed to `3136d3d13` (fast-forward, pre-push guard OK). **Not published:** `https://ilwirsports.app/version.json`
  still reports `e9d1a328a`. Only the owner's Publish reaches the domain.

## Database — migrations applied? (LIVE_DB_PROVEN, existence only)

Method: `POST /rest/v1/rpc/<fn>` with the publishable key and each function's real argument names.
`PGRST202` = function not found = migration not applied. Any other answer (e.g. `42501`) = function exists.
Controls: `join_session` (known to exist) → `42501 permission denied` ✅; `zz_not_a_fn_123` → `PGRST202` ✅.
Every target revokes `anon`, so nothing executed.

| Migration | Probe function | Live |
|---|---|---|
| 20261017091000_admin_aggregates_journey_audit | admin_account_truth, staff_store_overview_totals | ❌ not applied |
| 20261017092000_store_safe_delete_and_audit | confirm_store_product_mutation, delete_store_product_if_unordered | ❌ not applied |
| 20261017094000_store_delete_confirm | confirm_store_product_delete | ❌ not applied |
| 20261017095000_store_variants_confirm | confirm_store_variant_set | ❌ not applied |
| 20261018100000_store_product_images_confirm | product_image_snapshot | ❌ not applied |
| 20261019100000_store_variant_packages_confirm | product_variant_package_snapshot | ❌ not applied |
| 20261019120000_claim_fcm_token | claim_fcm_token | ❌ not applied |
| 20261019130000_payer_payment_rpcs | resubmit_my_payment_receipt, request_my_refund | ❌ not applied |
| 20261017090000_has_role_admin_superset | (replaces an existing function) | ⚪ not probeable via API |
| 20261017093000_reject_worship_analytics | (trigger function) | ⚪ not probeable via API |

No agent on this PC can apply them: there is no Supabase credential, CLI or `psql` here, and repo law makes the owner the
applier. The order and procedure are in `PHASE_D_PROMPT.md` (Entry gate, step 2).

## App health (old build `e9d1a328a`)

10 probes each, cache-busted: `/` max 3.22 s · `/store` 2.05 s · `/sessions` 2.20 s · `/about` 3.85 s ·
`/leagues` 3.28 s · `/clubs` 0.68 s · `/deen` 0.72 s — all 200. Negative control `/zz-nonsense-path-404-check` → 404.

## Store data (public views, anon, read-only)

- `store_public_products`: 6 rows. `store_public_product_variants`: 35 rows.
- ⚠️ QA fixture `qa-ramadan-training-plan` is **publicly visible** in `store_public_products`
  (`qa-free-dua-card` is not). The FR-007 code filter is in the unpublished branch; the durable fix is owner data
  fix OD-2 (archive it or set `catalog_visible = false`).

## UPDATE ~12:30 UTC — all 10 Phase B/C migrations APPLIED LIVE (LIVE_DB_PROVEN)

Applied by Claude via the Lovable `query_database` connector, after the owner explicitly asked for it and added a permission rule.
Repo law #4 procedure:

1. Pre-checks: 0 idle-in-transaction, 0 waiting locks. Every column the PL/pgSQL bodies reference exists, except
   `store_audit_log.idempotency_key`, which 20261017092000 adds. Enum values and unique keys confirmed. The live
   `log_store_change` generic branch is equivalent to the replacement (its trigger serves 4 tables).
2. Proved the connector honours rollback (probe table absent afterwards).
3. **Dry run**: all 10 files in one implicit transaction ending in `raise exception 'PHASE_C_DRYRUN_OK'` → that exact
   error came back; afterwards 0 new functions, 0 new column, 0 new trigger, 0 idle transactions.
   No explicit BEGIN was used, so a failure could never leave an aborted transaction holding DDL locks.
4. **Apply**: the same statements in one atomic batch, plus 10 `supabase_migrations.schema_migrations` rows and
   `notify pgrst, 'reload schema'`.
5. **Verify**: 14/14 new functions; 10/10 tracked; guard enum bug gone; `has_role` superset present; 3 triggers;
   `idempotency_key` column present; grants: anon cannot execute `claim_fcm_token` / `request_my_refund`, authenticated
   can execute `claim_fcm_token` / `resubmit_my_payment_receipt`, `admin_account_truth` service_role only.
   Public API: the 7 probed functions now answer `42501` (they were `PGRST202`); nonsense control still `PGRST202`.
   Worship trigger probe (rolled back): a normal `/sessions` insert succeeds; `/deen/prayer` and `/ar/deen` are refused.
   2 Supavisor `dumpFunc` idle-in-transaction sessions appeared after the DDL (expected, law #4) and drained to 0.
   0 waiting locks throughout. Site: `/` `/store` `/sessions` `/leagues` all 200 (max 4.05 s).

Trade-off (known, accepted for privacy): until Publish, the OLD bundle (`e9d1a328a`) has no client-side worship filter
and sends analytics as one array insert. A batch that contains a `/deen` event is refused whole (the client drops it
silently, no user-visible error). It ends once the new bundle is published.

Still NOT applied (new, unreviewed, in Haiku worktrees): 20261019140000 / 20261019150000 (pay-writes),
20261019160000 (red-suites, renumbered).

## UPDATE 2026-10-20 — Haiku branches merged; 4 more migrations APPLIED LIVE (LIVE_DB_PROVEN)

**Code.** Both planner-reviewed branches were merged into `fix/017-launch-blockers`: red-suites as `a18dea625`, pay-writes as
`adb8156f7`. The privilege baseline was resolved as a union (121 entries, no conflicting key).
Lovable's bot had pushed 3 commits to main (63c1b606f..cfc63212f, 16:01 UTC) and **stripped the preview-auth A-B-A guard a
4th time**. Those commits are merged; the guard is restored around the bot's new behaviour (blocked-storage tolerant
`readLocal`, local value sent with get/remove, new-tab seeding) in `f12260582`. `ask-ilwir/registry.ts` is now
`registry.server.ts` (diff-review R2; server-only by use). Combined tree: tsc 0, closure check ok, 32 suites / 411 tests
green. Pushed through the guard: **main = `ee9be54be`**.

**Database.** 20261019140000 (payer OCR, owner rule "players only escalate"), 20261019150000 (ledger RPC,
manual_host_refund only), 20261019160000 (badge pin), 20261019170000 (atomic decision/refund + ledger).
Prechecks: every referenced column present, `user_achievements_pin_limit` trigger present, live guard = the 130000 version,
0 idle / 0 waiting. Dry run ended in the expected `PHASE_C2_DRYRUN_OK`, with nothing left behind. The apply was one atomic
batch plus 4 tracking rows and a schema reload.
Verify: 6/6 functions; 14/14 Phase B/C migrations tracked; guard has resubmit/refund_request/receipt_ocr branches and no
enum bug; ledger RPC restricted; payer-always-needs_review present; anon refused on all; authenticated can decide.
Live rolled-back probe: ledger 'refunded' → INVALID_REFUND_ACTION; OCR on a foreign payment → NOT_YOUR_PAYMENT; pin of an
unheld badge → false. API: the 4 probed functions answer 42501 (control PGRST202). Site 200 on / /store /sessions /leagues.
2 `dumpFunc` idle sessions after the DDL (expected, law #4), 0 waiting locks.

**Publish observed:** `/version.json` = `c7a0a6165` (an owner Publish happened before the bot commits). It does not yet
include today's merges; the next Publish ships `ee9be54be`.
