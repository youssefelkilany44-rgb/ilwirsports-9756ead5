# Flex Feed Reactions — Cross-Account E2E

Proves that `flex_feed_reactions` persist in the backend and sync across
two users in real time. Used as the Gatekeeper evidence for Flex Phase 2.

## What it covers

- Alpha logs in, opens the seeded league's Activity tab, taps 🔥.
- Beta logs in (separate browser context), opens the same Activity tab,
  sees Alpha's 🔥 count, taps 👏.
- Alpha refreshes, sees Beta's 👏 count.
- Each user removes their own reaction on teardown (RLS-safe; idempotent).

Selectors are aria-based; no app code changes are needed to run it.

## Required GitHub repo secrets

| Secret | Notes |
| --- | --- |
| `PLAYWRIGHT_BASE_URL` | Deployed preview or staging URL. **Never production.** |
| `E2E_ALPHA_EMAIL` / `E2E_ALPHA_PASSWORD` | Pre-seeded test user A, email-confirmed |
| `E2E_BETA_EMAIL` / `E2E_BETA_PASSWORD` | Pre-seeded test user B, email-confirmed |
| `E2E_SEEDED_LEAGUE_SLUG` | `/leagues/$slug` route param for the seeded league |

Both users must already be active members of the same flex season +
division and have **one** confirmed match between them (so exactly one
`FlexActivityFeed` card renders).

## Run locally

```bash
bun install
bunx playwright install --with-deps chromium

PLAYWRIGHT_BASE_URL=https://id-preview--<id>.lovable.app \
E2E_ALPHA_EMAIL=e2e_alpha@ilwirsports.app \
E2E_ALPHA_PASSWORD=... \
E2E_BETA_EMAIL=e2e_beta@ilwirsports.app \
E2E_BETA_PASSWORD=... \
E2E_SEEDED_LEAGUE_SLUG=<slug> \
bunx playwright test flex-feed-reactions-cross-account.spec.ts --project=chromium
```

If any required env var is missing the spec is **skipped**, not failed.

## CI artifacts

Workflow: `.github/workflows/e2e-flex.yml` (runs on PR + push to main +
manual dispatch).

On every run — pass or fail — the job uploads:

- `playwright-report/` — full HTML report
- `test-results/` — traces, videos, the per-step screenshots the spec
  attaches (`1-alpha-reacted-fire.png`, `2-beta-sees-alpha-fire.png`,
  `3-alpha-sees-beta-clap.png`)

Download from the workflow run's Artifacts panel under the name
`flex-reactions-playwright-report` (14-day retention).
