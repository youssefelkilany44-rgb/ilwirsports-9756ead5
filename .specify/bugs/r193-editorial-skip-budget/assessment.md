# R193: Provider-spent skipped editorial slot incorrectly reusable

## Evidence (2026-11-18 MYT)
- `src/lib/article-editorial-autopilot.server.ts` claims `hub` slot, calls paid Lovable AI, then sets status `skipped` with a JSON detail for quality rejection.
- `src/lib/article-agent-budget.server.ts` previously reclaimed **any** `status=skipped` slot by `UPDATE status=claimed` without checking if AI was called.
- Production shows 18-Nov `hub` slot 2 status skipped, detail `{slug:futsal-player-captain-pre-match-brief,published:false,blocked:[no_actionable_original_examples]}`. Provider call was made; future tick could reclaim the same slot. No user-facing publication but extra paid generation attempt possible.
- Historical product source scans could have status skipped with exact detail `no_sourced_product_candidate` before provider call; preserve this **only** known-safe reclaim path.

## Acceptance
- Pre-provider known product skip remains eligible for atomic reclaim.
- Post-provider hub or product quality blocks are never reclaimed; all failures cannot bypass the daily model-call cap.
- Concurrency/10 slots, old product lifecycle, R186 manual-lock and SEO gates retain tests; protected 8GB compiler/security passes.
- Separate Lovable bot preview auth revision guard restored; do not undo new unrelated email/download hardening.
- Source merge and production deployment receipts tracked independently. Never run paid model calls to test budget correctness.
