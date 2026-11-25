# R10 FCM independent-review corrections

## Scope and status

Parent: `c5430434c9af4acf9e5431e3f6d2199b4847b3fb`. Independent review of FCM candidate `da4ea60773357240cdb5744c0bb997053a45b21d` found four integration defects. This correction addresses the diagnostics import P1, scheduled-hook P1, and misleading legacy monitoring test P2. The registered MCP promo/product-launch producer P2 is being implemented separately. Final independent source approval is still required.

## Behavior

- The actual diagnostics route no longer imports the deleted global dispatcher test. Both diagnostics and monitoring link to the canonical administrator-owned registered-device tester.
- Registration presence is labelled registered; historical provider success is explicitly legacy evidence and never labelled device delivery. Historical retries remain blocked. CSV includes legacy_unverified and uses the existing spreadsheet-safe cell encoder.
- Inventory joins historical attempts by both account and token suffix. Read failures surface as unavailable instead of a successful empty result. A suffix match still does not identify a current registration version.
- The authenticated scheduled hook no longer rewrites approved scheduled campaigns to queued. The canonical dispatcher already selects due scheduled campaigns. Every authorized tick still calls it, including without FCM credentials, so transactional outboxes can drain.
- The hook reports HTTP503/ok:false for a failed, missing-secret, or uncertain dispatcher call. It makes no automatic retry after an uncertain request. Its compatibility promoted count is0; a successful ping is not delivery proof.
- The real approval guard remains unchanged. Native assertions confirm scheduled-to-queued is rejected and scheduled-to-sending remains a valid approved state transition.

## Verification

Windows focused process49572 at09:06MYT: ten suites,92 passed/one failed, exit1. The only failure was the new inventory fixture's13-character suffix against the real12-character suffix contract. The fixture was corrected to12 characters without changing production logic or expectations.

Affected inventory rerun process28304 at09:07MYT: six tests passed, exit0. The other87 unchanged tests had already passed, including four actual page-render/import tests, six actual scheduled-hook tests, and77 existing delivery/receipt/worker/service-worker/approval regressions.

Scoped ESLint with formatting: exit0 for the seven modified TypeScript/TSX source/test files. The inventory correction was linted again with exit0. Existing dependencies and happy-dom were preserved; tests used one worker and a512MB heap. No production build, provider send, full TypeScript, or full pre-push guard is claimed by these results.

Actual isolated PostgreSQL17.6 approval fixture: exit0. The receipt and native log are in `evidence/r10-fcm/approval-scheduled-receipt.json` and `approval-scheduled-native.txt`. Source SQL checksum is unchanged; the updated script checksum is recorded in the receipt. No production database was accessed.

Exact post-format source hashes and commands are recorded in `evidence/r10-fcm/review-corrections-tests.json`.

## Remaining release gates

Independent re-review of the committed corrections and separate producer fix; coordinated full repository guard; reviewed migration ordering/activation by Agent05; exact-source Lovable import/publication; signed-in/device acceptance. These source checks do not prove live delivery or completed release.
