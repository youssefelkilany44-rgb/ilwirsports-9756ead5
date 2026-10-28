# 025 Store future-proof: tasks

Source: `specs/025-store-future-proof/audit.md`. One task per GAP, plus Phase D live tasks. Rule for every task: write the named test first and watch it fail, then change code. Run the focused test file, `npx tsc --noEmit`, and eslint on touched files. No local production build (AGENTS.md). HitPay stays sandbox. Money-path tasks (S003, S004) need owner approval before any code change.

## Gaps

- [x] S001 Marketing tool has no test and no change protection (audit row 7b) — DONE (cloud lane STORE): src/test/025-store-marketing-tool.test.ts Tests  9 passed (9)
  - Missing: `store_manage_marketing` has no test referencing the tool or module. Live items are gated only by a boolean `confirm`.
  - Files: `src/lib/mcp/tools/store-manage-marketing.ts` (guard `:66`, `wantLive` `:102`).
  - Test first: `src/test/025-store-marketing-tool.test.ts`. Cases: non-staff refused; `upsert_banner` with `active=true` and no `confirm` saves INACTIVE and returns the note; `deactivate` requires kind and id; overview returns no invented values.
  - Acceptance: test green. Decide whether live marketing should also get a previewed diff (note in the test, not required for green).

- [x] S002 Promo-code tool has no behaviour test (audit row 7a) — DONE (cloud lane STORE): src/test/025-store-promo-tool.test.ts Tests  7 passed (7)
  - Missing: only `022-sm-error-mapping.test.ts` mentions the tool. The upsert/publish gate is untested.
  - Files: `src/lib/mcp/tools/store-manage-promo-code.ts` (guard `:42`, publish gate `:73`).
  - Test first: `src/test/025-store-promo-tool.test.ts`. Cases: new code is `draft` without `confirm`; `status=published` without `confirm` stays draft; `percent` value outside 1-100 is refused; `amount` is MYR; `pause` sets draft; non-staff refused.
  - Acceptance: test green. No new promo code is created against a real database.

- [x] S003 Bulk product update is not bound to the previewed plan (audit row 3b) — DONE 2026-10-29. Owner answered YES (OWNER_DECISIONS §C D14). Preview and `dry_run` both return `plan_hash`; apply recomputes it from a fresh read and refuses a missing or mismatched hash with `stale_preview`, writing nothing. A retry of an already-applied plan reports `already_applied` instead of re-writing. Refused rows are still skipped, not failed. Evidence: `src/test/025-bulk-update-binding.test.ts` 8 passed; `mcp-full-control-1008.test.ts` 22 passed; `015-product-authority`/`015-publish-visibility`/`015-security-negatives`/`025-live-edit-preview`/`mcp-store-confirmation-boundary`/`mcp-store-current-authority` 57 passed. The one existing bulk caller was updated to carry the hash, not to drop the assertion.
  - Missing: `store_bulk_update_products` applies on boolean `confirm=true`. A product changed between preview and apply is not refused, unlike `diff_hash` tools.
  - Files: `src/lib/store-order-ops.server.ts` `storeBulkUpdateProducts` (`:526`, guard `:530`, confirm gate `:589`), `src/lib/mcp/tools/store-bulk-update-products.ts`.
  - Test first: extend `src/test/mcp-full-control-1008.test.ts` or add `src/test/025-bulk-update-binding.test.ts`. Case: apply with a plan hash that no longer matches the current products returns `stale_preview` and writes nothing. Case: products with `refused_reasons` are still skipped.
  - Acceptance: preview returns a plan hash; apply without the matching hash is refused; existing 22 tests still pass.

- [x] S004 Refund confirm is not token-bound (audit row 8c) — MONEY PATH — DONE 2026-10-29. Owner answered YES (OWNER_DECISIONS §C D14). The preview (and `dry_run`) returns a `refund_token` bound to order + amount + idempotency key, minted AFTER the `assert_refund_allowed` ceiling read so the token covers the ceiling the operator saw. A confirm with no token, a different amount, or a different order is refused before any provider call; a spent token is refused as `confirm_token_used`. The replay branch still runs BEFORE the ceiling check and BEFORE the token gate, so a replay with the same key returns the recorded result with no token. Evidence: `022-w4-store-refund-replay.test.ts` 11 passed; `022-s-refund-ceiling.pglite.test.ts` 15 passed; `022-mcp-confirm-token-uses.pglite.test.ts` 7 passed; `021-d3f4-refunded-bypass` 5 passed; `mcp-full-control-1008` 22 passed. `@/lib/refund/*` and every HitPay call untouched; `HITPAY_MODE` never assigned.
  - Missing: `store_refund_order` applies on boolean `confirm=true`. The preview shows `refund_cents`, but the confirm does not check that the amount or order is unchanged. The idempotency key and the `guard_refund_claim` ceiling trigger still protect against double refunds.
  - Files: `src/lib/store-order-ops.server.ts` `storeRefundOrder` (`:326`, preview `:358-363`, confirm gate `:412`), `src/lib/mcp/tools/store-refund-order.ts`. Do not change `@/lib/refund/refund-order` or any HitPay code.
  - Test first: extend `src/test/022-w4-store-refund-replay.test.ts` with: confirm with a different `amount` than the previewed one is refused; a replay with the same key still returns the recorded result (must not regress).
  - Acceptance: refund needs a preview token or hash bound to order, amount and key; replay test and ceiling test (`022-s-refund-ceiling.pglite.test.ts`) still green. Result still reads back `amount_cents` and status exactly.

- [x] S005 Article status can publish or schedule with no preview and no drip check (audit row 10d) — DONE 2026-10-29. Owner answered REFUSE + YES (OWNER_DECISIONS §C D14/D15). `store_set_article_status` is now two-step for `published` and `scheduled`: the first call returns a preview and a `confirm_token` bound to the article, the target status, the target date and the readiness score; the second call with that token writes once and audits once. A second article onto a date already held by a published or scheduled article is refused with `slot_taken` and nothing is written — it is never silently re-slotted. The slot is the UTC date of `published_at` (the table has no slot column) and the check fires only when the article is NEWLY taking that date, so a legacy same-day pair stays editable. `draft` still needs no token. Evidence: `025-article-status-drip.test.ts` 8 passed; `022-mcp-store-articles.test.ts` 7 passed; `s019-article-tools.test.ts` 7 passed. Session story pages (spec 023) untouched.
  - Missing: `store_set_article_status` accepts `published` or `scheduled` with only the readiness ≥ 60 gate. There is no preview, no confirm token, and no per-slot check. AGENTS.md says editorial articles publish by drip (one per slot, `published_at`), never by a direct status change.
  - Files: `src/lib/mcp/tools/store-set-article-status.ts` (guard `:39`, readiness `:102`), `docs/content/article-queue.md`.
  - Test first: `src/test/025-article-status-drip.test.ts`. Case: `published` on an editorial article without a confirm token is refused; `scheduled` with `published_at` in a slot already taken is refused. Owner must confirm the exact rule first.
  - Acceptance: owner-confirmed rule encoded; `s019-article-tools.test.ts` (7) and `022-mcp-store-articles.test.ts` (7) still green. Session story pages (spec 023) keep their own rule and are not changed.

- [x] S006 Attach-media-from-URL has only read-error tests (audit row 4b) — DONE (cloud lane STORE): src/test/025-attach-media-confirm.test.ts Tests  6 passed (6)
  - Missing: no test for a successful attach, a rights refusal, or the confirm step.
  - Files: `src/lib/mcp/tools/attach-product-media-with-confirmation.ts` (requireAdmin `:30`, confirm `:64`).
  - Test first: `src/test/025-attach-media-confirm.test.ts`. Cases: no `confirm` returns a preview and writes nothing; missing rights returns `rights_confirmation_required`; confirm rehosts once and never publishes the product.
  - Acceptance: test green; product stays inactive after attach.

- [x] S007 Retry-import has no success-path test (audit row 2c) — DONE (cloud lane STORE): src/test/025-retry-import.test.ts Tests  5 passed (5)
  - Missing: `store_retry_import` is referenced only by the read-error file.
  - Files: `src/lib/mcp/tools/store-retry-import.ts` (requireAdmin `:35`).
  - Test first: `src/test/025-retry-import.test.ts`. Cases: a retry with an existing `original_request_id` returns the existing draft unchanged; a new `retry_request_id` creates one inactive draft; non-admin refused.
  - Acceptance: test green; no publish path reached.

- [x] S008 Validate-JSON-LD tool has no tool-level test (audit row 11d) — DONE (cloud lane STORE): src/test/025-validate-jsonld-tool.test.ts Tests  4 passed (4)
  - Missing: `seo-jsonld-validate.test.ts` covers the library, not the MCP handler.
  - Files: `src/lib/mcp/tools/validate-product-jsonld.ts` (requireAdmin `:89`).
  - Test first: `src/test/025-validate-jsonld-tool.test.ts`. Cases: valid product JSON-LD returns a pass verdict; missing price returns a fail verdict without a guessed value; non-admin refused.
  - Acceptance: test green.

- [x] S009 Share-article tool has no handler test (audit row 10g) — DONE (cloud lane STORE): src/test/025-share-article.test.ts Tests  7 passed (7)
  - Missing: `022-rv-connector-guide.test.tsx` only lists the name.
  - Files: `src/lib/mcp/tools/share-article.ts`.
  - Test first: `src/test/025-share-article.test.ts`. Cases: unpublished or future-dated slug returns `not_found`; published slug returns article URL, OG card and share links; no secret or private field in the output.
  - Acceptance: test green.

- [x] S010 Failing test: digital asset attach audit row (audit row 10i) — coordinator: stale assertion after C2-06 (788b2acd7) added `audit_failed`; expectation now the full new shape `{...INSERTED_ROW, audit_failed:false}` (2/2).
  - Missing: `mcp-attach-digital-asset-authority-audit.test.ts` fails 1 of 2: `expected { id: 'asset-1', …(4) } to deeply equal { id: 'asset-1', …(3) }` on "writes exactly one store.product_asset_attach audit row attributed to the staff user".
  - Files: `src/test/mcp-attach-digital-asset-authority-audit.test.ts`, `src/lib/mcp/tools/store-attach-digital-asset.ts` (guard `:46`).
  - Test first: reproduce with the single file. Decide whether the test expects a stale field (test bug) or the audit row lost a field (product bug). Fix the right side only.
  - Acceptance: 2 of 2 passing; `mcp-store-upload-attach-021.test.ts` (6) still green.

- [x] S011 Failing matrix test: 12 tests, article propagation (new finding, not on the known list) — coordinator: caused mid-run by T25 adding `.or()` to `sitemap-articles`; the test double gained a real `.or()` (49/49 green), fixed in the T25 commit.
  - Missing: `022-sm-store-mcp-matrix.test.ts` fails 12 of 49 with `supabaseAdmin.from(...).select(...).eq(...).or is not a function`. The failing names cover publishing and unpublishing articles of each type (physical, power_up, digital_download, external_link), so public-read and sitemap propagation has no green proof right now.
  - Files: `src/test/022-sm-store-mcp-matrix.test.ts` (mock chain).
  - Test first: none new; the existing 49 are the test. Fix the mock to match the query chain used by the handler, or fix the handler if it drifted.
  - Acceptance: 49 of 49 passing. Confirm first whether the mock or the handler is wrong.

- [x] S012 Marketplace adapter routing is tested only for Shopee (audit adapters table) — DONE (cloud lane STORE): src/test/025-marketplace-adapter-routing.test.ts Tests  9 passed (9)
  - Missing: no per-provider chain test for AliExpress, Lazada or Amazon. No test that missing Apify credentials falls through cleanly for every protected provider.
  - Files: `src/lib/product-source-adapters.server.ts` (`DEFAULT_ACTORS` `:59-64`, `apifyCredentials` `:73`, `adaptersForUrl` `:498`), `src/lib/product-source-types.ts` (`:88`, `:103`).
  - Test first: extend `src/test/product-source-adapters.test.ts` with a table test for shopee, aliexpress, lazada, amazon: `adaptersForUrl` order is apify, public_reader, direct_html; with no env creds the apify adapter throws the "not connected" message and the chain moves on. Use stubbed fetch only.
  - Acceptance: all four providers covered; no network call; no claim that any actor works.

- [x] S013 Two import protocols for the same job (audit rows 2a, 2b) — done 2026-10-28 (owner decision §E: one preview-then-confirm workflow): `store_import_marketplace_product` and `store_retry_import` now preview and write only with `confirm=true`; `src/test/025-import-protocol-parity.test.ts` 8/8, 2 negative controls red then byte-identical restore. `025-retry-import.test.ts` updated to pass confirm (the protocol is the change, not a relaxed assertion).
  - Missing: `import_product_url_as_draft` uses preview then `confirm=true`. `store_import_marketplace_product` writes the draft immediately (idempotent by `request_id`). Both create inactive drafts, but the agent experience differs.
  - Files: `src/lib/mcp/tools/import-product-url-as-draft.ts` (`:42`, `:108`), `src/lib/mcp/tools/store-import-marketplace-product.ts` (`:44`).
  - Test first: `src/test/025-import-protocol-parity.test.ts`. Both tools return an inactive draft, neither sets `is_active` or `catalog_visible`, and neither publishes.
  - Acceptance: decide the single protocol (owner); document it in the tool description; parity test green.

- [x] S014 Role split: import, retry, feed and attach tools are admin-only, the rest of the store is store-manager (audit guard model) — DONE 2026-10-29. Owner answered NO + NO + YES + YES (OWNER_DECISIONS §C D14). `attach_product_media_with_confirmation` and `admin_get_channel_feed_status` moved to `requireStaff(ctx, STORE_ROLES)`; import, marketplace import, import status, retry, feed preview diff and JSON-LD validation stay `requireAdmin`. The test was written first and failed on exactly those two rows before the guards moved. Evidence: `025-store-role-matrix.test.ts` 5 passed — 29 rows pinning file, tool name and guard, plus behavioural proof that a store manager passes attach and feed status and is still refused by import and retry; `025-attach-media-confirm` 6, `mcp-attach-media-read-errors` 3, `mcp-channel-feed-status-urls` 2, `022-sm-error-mapping` 11, `mcp-boundary-audit`/`mcp-store-integrity`/`022-sm-store-mcp-matrix` 59 passed.
  - Missing: store managers cannot run import, retry, attach-media, feed or JSON-LD tools, although `STORE_ROLES` includes `store_manager`. This may be intended; it is not written down.
  - Files: `src/lib/mcp/tools/_admin.ts` (`requireAdmin`), `_staff.ts` (`STORE_ROLES` `:34`).
  - Test first: `src/test/025-store-role-matrix.test.ts` listing each store tool and its allowed roles. The test fails until the owner states the intent.
  - Acceptance: owner decision recorded; matrix matches it.

- [x] S015 Live product text edits apply without a preview (audit row 3a) — done 2026-10-28 (owner decision §E: preview + confirmation for title/description/SEO on a live product): one token fingerprints the whole live edit (price + text) so a token issued for one title cannot apply another; drafts still apply directly; price still needs a reason. `src/test/025-live-edit-preview.test.ts` 6/6, 2 negative controls red then byte-identical restore.
  - Missing: only price changes need `confirm_token`. Title, description and SEO edits on a live product apply on a plain call; the description says "use dry_run=true to preview".
  - Files: `src/lib/mcp/tools/store-update-live-product.ts` (`:72`, `:75`, `:168`).
  - Test first: `src/test/025-live-edit-preview.test.ts`. Case: a live title edit with no `dry_run` and no token returns a preview, not a write. OWNER DECISION: is preview required for live text edits or only for price?
  - Acceptance: decision recorded; live catalog truth still enforced (existing tests stay green).

- [x] S016 Feed preview diff not verified this run (audit row 11b) — UNVERIFIED — coordinator: the diff tools were fixed on branch `integration/root-glm-canonical-0909-sy0pld` commit `8bb70d07` (per-variant price, preorder kept for Meta/TikTok; 11/11 tests). Not yet on cloud/023 or main: cherry-pick it as the S016 fix.
  - Missing: `mcp-feed-preview-diff-ids.test.ts` and `021-d3f6-feed-diff.test.ts` were excluded (another worker editing `feed-preview-diff`).
  - Files: `src/lib/mcp/tools/feed-preview-diff.ts` (requireAdmin `:15`).
  - Test first: none new. When the other worker lands, run both excluded files one at a time and record Tests lines.
  - Acceptance: both files green on the landed commit.

## Phase D tasks (live: run only after owner authorization of the exact action)

- [ ] D01 (Phase D, live) Import a real Shopee product link as a draft — **BLOCKED (owner-gated):** the owner must name the exact Shopee listing and authorize running the importer against production. Also needs the Apify env names present in the live environment (names only, never values).
  - Run `import_product_url_as_draft` (preview, then confirm) and `store_import_marketplace_product` on one real Shopee listing the owner chooses.
  - Record: which adapter won (apify_actor, public_reader or direct_html), `attempts`, `missing_fields`, and whether the Apify env names are set in the live environment (names only, never values).
  - Expected: an INACTIVE draft; no price, stock or rights invented. Mark result UNVERIFIED until this runs.

- [ ] D02 (Phase D, live) Import a real AliExpress product link as a draft — **BLOCKED (owner-gated):** same as D01 with one AliExpress listing the owner names. No listing has been provided, and inventing one would fabricate product truth.
  - Same steps as D01 on one AliExpress listing.

- [ ] D03 (Phase D, live) Import a real Lazada or Amazon link as a draft (optional, owner picks one) — **BLOCKED (owner-gated):** the owner picks Lazada **or** Amazon and names the listing. Neither has a direct routing test (S012), so an `unsupported` result must be recorded as such, not worked around.
  - Same steps as D01. Amazon and Lazada have no direct routing test (see S012).

- [ ] D04 (Phase D, live) Create, edit, archive and delete a QA product — **BLOCKED (owner-gated):** needs a product the owner explicitly marks as QA. The delete leg additionally needs a product with zero orders — never a real one.
  - Use only a product the owner marks as QA. `store_create_product_from_json` (inactive draft), `store_update_live_product` (price with `confirm_token`), `store_set_product_active` archive (diff_hash), `store_delete_product` (diff_hash, never with orders).
  - Never hard-delete a real product. Record every audit row.

- [ ] D05 (Phase D, live) Admin orders flow on a sandbox order only — **BLOCKED (owner-gated):** needs a QA order the owner authorizes. The refund leg needs a **HitPay sandbox** order, S004 complete, and an explicit owner yes; HitPay stays in sandbox regardless (AGENTS.md).
  - `store_list_orders`, `store_get_order`, then `store_update_order_status` paid → packed → shipped with a tracking number on a QA order.
  - Refund: only on a HitPay sandbox order, and only after S004 is done and the owner says yes. Read back `amount_cents` and status. UNVERIFIED unless the provider confirms.
  - Never change HitPay to live mode (AGENTS.md).

- [ ] D06 (Phase D, live) Promo and marketing draft check — **BLOCKED (owner-gated):** creating even an inactive promo/banner writes to production, so the owner must authorize the exact drafts. Nothing may go live; go-live is a separate owner decision.
  - `store_manage_promo_code` upsert as draft, and `store_manage_marketing` upsert_banner inactive. Confirm nothing is live. Owner says go-live separately.

- [ ] D07 (Phase D, live) Post-publish live check after any store change — **BLOCKED (owner-gated):** needs a store change the owner has published. Measured 2026-10-29: `/version.json` serves `build: "unknown"`, so the SHA check cannot pass until a deploy lands after the `bump-version.mjs` fix (`docs/agentic/DEPLOY_PROOF_2026-10-29.md`); until then the build must be fingerprinted by behaviour and labelled UNVERIFIED.
  - `curl https://ilwirsports.app/version.json` must show the pushed SHA. Probe `/`, `/store`, `/sessions`, `/about` 10 times each, all 200 under 5 s. Then `node scripts/live-smoke.mjs`. If `build: unknown`, fingerprint by behaviour.
