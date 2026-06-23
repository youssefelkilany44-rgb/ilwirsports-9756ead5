# Slice Scope Checklist — Part 3 (Frontend) vs Part 4 (Verification / State Audit)

One-slice-per-pass discipline. Before starting an edit, classify it under
**exactly one** column. If it spans both, split into two slices.

## Part 3 — Frontend-only

Allowed:
- JSX / Tailwind class changes in `src/components/**` and `src/routes/**`
- New presentational primitives (PlayerChip layout/slot API, etc.)
- Copy / empty-state / loading-skeleton edits
- Structural-regression vitest specs under `src/test/**` that read source as text
- `public/version.json` build tag bump

Forbidden in Part 3:
- Supabase migrations (`supabase/migrations/**`)
- Server functions (`*.functions.ts`, `*.server.ts`)
- RLS / GRANT / policy changes
- Playwright E2E specs under `e2e/**`
- CI workflow edits beyond test-trigger path tweaks
- Data seeding / fixture scripts

## Part 4 — Verification / State Audit

Allowed:
- Playwright E2E under `e2e/**` (bell-badge, club→league→tournament flow, etc.)
- RLS regression SQL (`tests/security/**`)
- CI workflow additions for E2E / audit jobs
- Read-only Supabase audits, `db-health` reports
- State-audit scripts under `scripts/**`
- Fixture seeding for E2E (`scripts/seed-*.mjs`)

Forbidden in Part 4:
- JSX / Tailwind / component refactors
- New product features
- Migrations that change schema beyond what an E2E fixture needs

## Pre-flight checks (every slice)

1. List files you intend to edit. Confirm they all sit on the same side.
2. If a Part-3 visual change requires a Part-4 proof, ship the visual change
   first and open a separate Part-4 slice for the Playwright proof.
3. Bump `public/version.json.build` with a slice tag (e.g. `p3-…`, `p4-…`)
   so the running preview tells you which slice is live.
4. Never edit `src/routeTree.gen.ts`, `src/integrations/supabase/*`, or any
   auto-generated file by hand.
