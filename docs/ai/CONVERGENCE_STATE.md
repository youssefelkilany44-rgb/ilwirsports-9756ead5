# ILWIR SPORTS - Convergence State

Status: WAVE 0 IN PROGRESS
Snapshot: 2026-09-12

## Canonical source

- GitHub repository: `youssefelkilany44-rgb/ilwirsports-9756ead5`
- Canonical branch: `main`
- Current GitHub main SHA: `b0228b4ccc8783850d535ca007089af59c9b10d4`
- Lovable project: `30f83fcd-12f5-4c50-9ee3-df47d5332543`
- Lovable-reported latest commit: `b0228b4ccc8783850d535ca007089af59c9b10d4`
- Lovable project status: published, public, ready
- Open PR: `#1 ci/fix-importer-lint`, head `18bf4065c45484555907f4062766d5b68522630a`, open and mergeable

PR #1 was reviewed read-only against current `origin/main`: it changes seven
importer/MCP files only (148 additions, 69 deletions), preserves draft-first
behavior, and passes the local PR diff whitespace gate. The PR head has 16
completed failed workflow runs in the connector, but sampled Typecheck, Vite
Build, and RLS jobs each expose zero steps; those samples are classified as
`EXTERNAL_CI_STARTUP_FAILURE`, not application failures. Main currently has no
workflow runs returned by the same connector. The PR remains unmerged pending a
real executable CI result and owner review.

The GitHub connector and Lovable connector agree on the source SHA. This is source
parity only. It does not prove production deployment parity.

## Worktree boundaries

- Wave 0 worktree: `D:\app\ilwirsports2\_codex_work\wave0-convergence-0912`
- Wave 0 branch: `codex/wave0-convergence-0912`
- Wave 0 base: `b0228b4ccc8783850d535ca007089af59c9b10d4`
- Legacy root checkout: `D:\app\ilwirsports2`, dirty `master` at
  `dbb872fa6ccc7865575121fdef4a9cc86954fcf0`; preserved and not edited
- Prior convergence worktree: `D:\app\ilwirsports2\_codex_work\conv-root-integration`,
  branch `codex/commerce-kernel-convergence-0910`, SHA
  `343b5884d71fd372e2e715354659bfdbc183c778`; three sport-hub QA files are dirty and preserved

Git proves the prior convergence SHA is an ancestor of current `main`. The old
release pointer is therefore historical where it names the earlier candidate or
pre-importer deployment.

## Observed runtime evidence

The read-only ilwirsports admin connector reported:

- 12 products total, 4 live, 8 draft
- 33 feed-included products, 0 skipped
- 59 orders, gross `461505` cents
- 0 active offers, 1 active boost

Recent sanitized store errors include:

- `/admin/store`: `orders.paid_at` does not exist in the live query path
- `/store` and product paths: `public.store_public_products` is missing from the schema cache
- `/admin/store/products`: product validation receives missing `title` and related fields
- `/store` and `/admin/store/products`: realtime `CHANNEL_ERROR`
- historical `/store` hydration failures and missing server-role configuration telemetry

Additional direct connector probes changed the classification:

- The current source `getStoreToday` projection selects `created_at` and
  `updated_at`, not `paid_at`; the observed `paid_at` error is therefore not
  reproduced in the current source tree and may be stale deployment telemetry.
- The live admin product list returns 12 rows, including 4 published active rows
  and 8 archived inactive rows. This differs from the overview label of 8 drafts
  and needs a status-contract review.
- Direct admin reads find `store_public_products` and
  `store_public_product_variants`, but the connector receives `permission denied`
  for those views. This proves object resolution, not browser-role readability.
- The connector schema-list operation itself fails with `Invalid schema:
  information_schema`, so it cannot be used as live column evidence.
- The current MCP source explicitly calls PostgREST `.schema("information_schema")`,
  which explains that connector failure and is a separate MCP defect.
- The current public-view migration sets `security_invoker = true` but grants the
  public views to `anon` and `authenticated` only. The admin service-role probe is
  denied on the views, so the admin/MCP privilege contract needs review.
- The feed status endpoint reports 33 included and 0 skipped; the relationship
  between that count and the 4 active products is not yet explained.

These are runtime signals. They are not replaced by passing source tests.

## Tool and planner state

- `codex` is installed at version `0.151.0`
- `opencode` is installed at version `1.2.1`
- `agy` is installed at version `1.2.1`
- `testsprite` is installed at version `0.6.0`
- Warp `oz` is present and was verified with host permission: `Oz v0.2026.09.09.08.26.stable_02`
- `oz whoami` identifies Yusuf Hatem in `YUSUF's Team`
- `oz model list` proves `claude-5-1-fable-medium` and `gpt-6-astra-high` are available
- Native Fable planner status is available with configured `claude-fable-5` high-effort seat
- A non-coding planner probe and the Wave 0 review both returned `PLAN_DRAFT`; no executor was
  released before this doc-only checkpoint

## Current truth boundary

Known:

- GitHub `main` and Lovable's reported latest source SHA match.
- The importer pipeline is present on current `main`.
- The store has observed runtime failures listed above.
- The prior 486/778 task count is reproducible from current `tasks.md` checkbox rows.

Not yet proven:

- production runtime SHA equals GitHub `main`
- Lovable preview and public deployment behavior after the current source
- live database migration state for the current main migrations
- HitPay live cutover readiness
- physical-device FCM delivery
- AdSense account approval
- complete user journeys across all seven tabs

The public catalogue view is therefore classified as `OBJECT_PRESENT_ACCESS_UNPROVEN`,
not missing and not green.

No production SQL, live HitPay mode change, Lovable build credit, Lovable Publish
action, email send, or destructive cleanup was performed in this wave.

## Fable checkpoint

Wave 0 docs received `APPROVE_WITH_NONBLOCKING_NOTES` from the native Fable planner
on 2026-09-12. The next ordered waves are W0-LAND (this doc-only checkpoint),
W1-LEDGER, W2-AUDIT, W3-FIX-LOWRISK, W4-ASTRA architecture review, and W5-EXTERNAL
owner/provider gates. The planner's required notes are preserved in `WORK_QUEUE.md`;
this snapshot must not be described as spec-converged or release-green.
