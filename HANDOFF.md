# ILWIR SPORTS Web App Handoff

Claude transfer detail: `CLAUDE_HANDOFF_2026-08-12.md`

Updated: 2026-08-12

## Source Of Truth

- Worktree: `D:\app\ilwirsports2\_codex_work\join-hotfix`
- Repository: `https://github.com/youssefelkilany44-rgb/ilwirsports-d9235bc6.git`
- Branch: `main`
- Verified base before this repair batch: `4b2f65b`
- Lovable project: `30f83fcd-12f5-4c50-9ee3-df47d5332543` in workspace `Sk3JSFX6Zwy96urp5L5p`
- Lovable editor: `https://lovable.dev/projects/30f83fcd-12f5-4c50-9ee3-df47d5332543`

## Operating Contract

1. Read `AGENTS.md` and this file.
2. Run `git status --short` and `git fetch origin main` before editing.
3. Use one writer in this worktree. Use isolated worktrees for parallel code edits.
4. Preserve unrelated user or agent changes. Never force-push.
5. Run focused tests, TypeScript, and relevant lint. Build only when shared boundaries change.
6. Keep HitPay sandbox. Do not publish Store drafts or invent catalog truth.
7. A GitHub push proves only GitHub. Confirm Lovable's reported commit, then confirm `https://ilwirsports.app` separately.

## Current State

- Production session joining and Google OAuth repairs are present in history (`a12a0bf`, `dbe4415`, `7b7d6ef`).
- Store/catalog sitemap truth and protected MCP Store mutations are present at `1c2ccce`.
- The sync loop now keeps its generated `autopilot_error.txt` outside Git status so a previous failure cannot block every later run.
- Canva rendering is blocked by connector authentication. Briefs may be queued, but no design, export, schedule, or publication may be claimed.
- A forward-only runtime repair restores `anon` execute access to the public aggregate `get_venue_activity_counts` RPC and changes notification quiet-hour timezone lookup from the nonexistent `profiles.timezone` to `profiles_private.reminder_timezone`.
- Permanent rule: do not message or invoke the Lovable agent unless Yusuf explicitly authorizes that exact action in the current request. Use Git and the file-based agent bus for routine coordination.

## Next Safe Work

1. Confirm the `20260812014500_venue_activity_notification_runtime_repair.sql` migration is applied in production, then verify guest venue/session discovery and one real notification enqueue.
2. Run Store production evidence checks for the single public Home Kit: product route, cart, sandbox checkout, feed inclusion/skips, and mobile preview.
3. Complete only catalog fields backed by founder evidence; unknown stock, identifiers, shipping, and claims stay unknown.
4. Resume the Canva queue from `D:\app\ilwirsports2\memeory\memory\ILWIR_CANVA_QUEUE.md` after authentication is restored.

## Not Done

- Custom-domain production parity for the latest commit is not proven here.
- AdSense approval, Search Console indexing, Canva output, social scheduling, and publication are external states and remain unverified until directly checked.
- A Lovable security scan is not available through Git alone; use exact finding IDs or the authenticated Lovable scanner.
- The local migration regression, targeted lint, and TypeScript pass do not prove the migration has reached the production database.
- The separate Lovable preview `[object Response]` blank-screen incident remains unverified and is not claimed fixed by this database repair.

## 2026-08-18 Resume — truthful PDP conversion signals

- Renamed the existing `best_seller` badge to **Popular this month**. Its source remains the real
  rolling-30-day paid/shipped/delivered/packed order aggregation; stale scheduled-cache rows older
  than two hours are now rejected and recomputed from orders.
- Kept the existing selected-variant low-stock signal inventory-backed and added stable browser
  evidence attributes: `pdp-low-stock`, `data-variant-id`, and `data-stock`.
- Added unit/component coverage plus `e2e/store-conversion-signals.spec.ts`. The Playwright proof is
  intentionally opt-in via `STORE_SIGNAL_EXPECTATIONS=popular,low-stock`; prepare real DB state first.
  A low-stock proof also requires the seeded `STORE_EXPECTED_VARIANT_ID` and `STORE_EXPECTED_STOCK`.
- Verified locally: 22 focused Vitest tests pass, TypeScript passes, Playwright lists all 4 projects.
- Blockers: DB access audit could not run (`DATABASE_URL`/PG env absent); local PDP rendered
  Unavailable for the same missing backend config; no production/deployment claim. The complete
  unit workspace is not green independently of this slice (2,315 passed, 61 failed, 124 skipped,
  plus 28 snapshot failures); the focused store suite above is green.
