# R11 growth transport and serialization boundaries

## Problem and implementation

The pinned full guard at 7e10bc22b66471c138c3aea22f7c970d2f52b18d failed TypeScript before any release. Generated database declarations do not yet describe candidate RPCs/registration columns. This correction keeps RPC data unknown until the existing runtime schemas validate it; it does not regenerate database declarations or cast returned data into trusted business receipts.

- The FCM registration reader validates the entire selected row set before sending. Missing/null/malformed inventory is unavailable evidence, while an actual empty array remains empty. Parser errors exclude device tokens. Actor/id filters and registration-version compare-and-delete remain intact.
- Push-report JSON leaves preserve finite nested JSON and reject values that serialization would lose. Provider acceptance, signed device delivery and interaction remain distinct existing fields.
- The analytics low-stock label accepts one identified product relation and retains Unknown Product for missing or ambiguous relations. Currency, refund, consent and attribution authority are unchanged.
- Workflow activate/pause calls carry their exact discriminants. Self-test failure handling respects the actual result union. Email, wishlist, journey and broadcast RPC envelopes remain subject to the existing runtime guards.

## Verified

Executed node <bus>/R11-AGENT04-TYPE-BOUNDARIES-check.cjs run05 with the existing repository dependencies and unit workspace. The exact commands are in run05-receipt.json and the immutable raw-log manifest.

- 195/195 service/contract tests across 15 files and 22/22 happy-dom UI tests across 3 files; zero failures or pending/skipped tests.
- New-file strict lint, scoped baseline lint and formatting checks all exit 0. No lint configuration or required guard was changed.
- Runs01-04 stopped at formatting/baseline-comparison findings before application tests. Their original receipts, raw diagnostics and losslessly compressed logs are retained.
- The baseline comparator proves unchanged full lines using exact Git hunks and retains corresponding original Prettier evidence; every new/modified or unproven finding blocks. The reviewer independently approved this narrow comparison and inspected its actual blocking classifications.
- The already-owned wishlist worker was fully formatted after repeated legacy formatting regrouping. wishlist-format-equivalence.json records equal parsed TypeScript structure and before/after hashes; the affected service regressions passed.
- Independent source review found two new-test defects before execution (Vitest array row spreading and omitted detailed self-probe results). Both were corrected and re-read; final commit review is recorded separately in the canonical independent review receipt.

## Integration and live acceptance

No SQL, generated database types, dependencies, feature flags, schedules or provider calls changed. This package still depends on the separately reviewed FCM registration-version/receipt migration and existing campaign/journey policies. Missing candidate columns fail closed. Agent05 remains the sole production migration, main-promotion and Lovable publication coordinator.

Agent01 retains the central MCP draft/approval and nullable currency-guidance handoff. After current-main integration, the exact combined pin still needs full TypeScript/protected guard and independent review before normal push. Production requires verified compatible migrations/source, approved QA own-device and admin journeys, exact served release identity and truthful provider/device receipts. This source package does not establish those live stages or the Article Brain ten-publication MYT-day target.

Portable evidence: evidence/r11-type-boundaries/validated-source-manifest.json. All 21 implementation/test file hashes are bound to the successful run. The canonical independent reviewer file is INDEPENDENT_GROWTH_REVIEW_R10_20261125.md on the shared coordination bus.
