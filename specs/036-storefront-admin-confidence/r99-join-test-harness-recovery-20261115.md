# Spec 036 R99 — G1 join-test harness recovery (15 Nov 2026 MYT)

## Prior evidence, not a new product defect
R90 documented 21 failing old T14 tests and retained the joined-player end-to-end journey as open. On latest R98 merged source (`db70f64412552d7e06c4fdeb8e29b317ca2b80de`), `src/test/023-join-pick-confirm.test.tsx` independently reproduced **31 passed / 20 failed**, which all clustered around the PickSpotSheet confirm and phone/category profile continuation. This did not establish 20 live user defects.

## Root cause verified by isolated fixture repair
The production `PickSpotSheet.tsx` imports three functions from `@/lib/lineup/lineup.functions`: `claimLineupSpot`, `joinAndClaimLineupSpot`, and `joinAndClaimSplitLineupSpot`. Its older Vitest `vi.mock()` supplied only the first two. Vitest's module-export guard throws when the third is accessed even in legacy split-mode-OFF sessions, so ordinary join callbacks never ran, producing generic text across unrelated tests. Adding the missing mock export recovered 16 of the 20 failures without changing application code.

Four remaining tests asserted a two-argument `onProfileRequired(requirement,spot)` call, but the current compatible signature is `onProfileRequired(requirement,spot,halvesSelected?)` and legacy mode intentionally supplies explicit `undefined`. Updating those assertions to match the current contract recovered the remaining four.

**After isolated test-only correction: 51/51 tests PASS.** No changed `src/components`, `src/routes`, SQL, payment, auth, profile or session behavior.

## Scope / release
- [x] Baseline rerun and JSON failure list, confirmed 20 old test failures.
- [x] Specific two-source causes, repaired test mock and optional callback expectations; 51/51 focused test green.
- [ ] Full protected TypeScript, guard tests, normal GitHub review/merge and exact Lovable sync and production verification as required for consistency.
- [ ] Real role-separated browser join acceptance still OPEN: fresh user phone/category, free/paid, waiting list, split 1H/FULL QR and receipts, leave/rejoin and host payment reconciliation. No synthetic financial writes or falsely awarded XP.

References: `src/components/lineup/PickSpotSheet.tsx`, `src/test/023-join-pick-confirm.test.tsx`, `specs/036-storefront-admin-confidence/tasks.md`, R90 baseline ledger.
