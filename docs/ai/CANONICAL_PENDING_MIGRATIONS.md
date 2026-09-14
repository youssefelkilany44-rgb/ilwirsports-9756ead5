# CANONICAL PENDING MIGRATION SET — ILWIR SPORTS

> Orchestrator-authored 2026-09-13. Resolves the migration-truth conflict between the Agent 2
> escalation list and the Agent 1 release packet. **No production SQL is authorized until an owner
> confirms applied-state with the prechecks below.**

## Method

Production applied-state is **NOT derivable from the repository**: `docs/db-dump/` is a 2026-06-08
snapshot that predates every `202609*` migration, there is no `supabase_migrations` history dump, the
`.env` anon key is expired (REST returns 401), and no service-role key or Supabase CLI is available.
Every classification below therefore states its evidence class:
- `STATIC`: proven from repository files alone.
- `DOC_CLAIM`: asserted by a repository document; not independently probed.
- `UNKNOWN`: no repository evidence; requires an owner probe.

## Canonical set

| Migration | Classification | Evidence |
|---|---|---|
| `20260620051026_*.sql` (hitpay_webhook_events) | `ALREADY_APPLIED` (implied) | `STATIC`: table + `hitpay_webhook_events_uniq` constraint is relied on by live code and predates the dump cutoff |
| `20260904030000_honours_ledger.sql` | `UNKNOWN` | No `supabase_migrations` history in repo; absent from the June dump by date |
| `20260904030200_session_co_hosts.sql` | `UNKNOWN` | Same. Agent 2 escalation claims it is needed; not verifiable in-repo |
| `20260904030600_team_identity_and_registrations.sql` | `UNKNOWN` | Same. Agent 2 escalation claims it is needed; not verifiable in-repo |
| `20260904030700_club_honours.sql` | `UNKNOWN` (required for BE-01 to render live data) | `STATIC`: table + policy exist in file; BE-01 code now reads it. If unapplied, `sections.honours` reports `unshipped` — honest, not broken |
| `20260912090000_admin_public_schema_metadata.sql` | `PENDING_REQUIRED` | `STATIC`: `verify-pending-migrations.mjs` passes 1/1 non-destructively; listed in `PRODUCTION_MIGRATION_PACKET.md` |
| `20260912100000_public_catalogue_boundary_reconcile.sql` | `PENDING_REQUIRED` | Same, 1/1 pass |
| `20260912120000_orders_paid_at.sql` | `PENDING_REQUIRED` | Same, 1/1 pass; `orders.paid_at` absent from the June dump DDL |
| `20260912100658_10922cd4-*.sql` (organizer guards) | `ALREADY_APPLIED` | `DOC_CLAIM`: `docs/ai/ASTRA_CONVERGENCE_PLAN.md:162` lists it as "Already-applied". Corrects the planner's "untriaged" flag |
| `20260909120000_join_session_no_kicked_reactivation_NOT_APPLIED.sql` | `SUPERSEDED / do not replay` | `DOC_CLAIM`: `DB-APPLY-MANIFEST.md` — already applied in effect; replay is UNSAFE |
| `20260909_laneC_signed_action_consumptions_NOT_APPLIED.sql` | `SUPERSEDED / do not replay` | `DOC_CLAIM`: `FINAL_CONVERGENCE_LEDGER.md:79` — WAS-REQUIRED, NOW-APPLIED |
| `20260914090000_attendance_verified_xp_NOT_APPLIED.sql` | `PENDING / OWNER DECISION REQUIRED` | `STATIC`: Session 3 (2026-09-14). Gates `session_attended` XP on `attended_at IS NOT NULL` so host-attested attendance cannot earn the verified-attendance reward. Amounts unchanged; no history rewrite. **Registered here to match the other two `_NOT_APPLIED` files** (it was missing from this manifest). |

## ⚠️ HAZARD: the `_NOT_APPLIED` suffix does not stop the CLI

`20260914090000_*` is the **highest version present in `supabase/migrations/`**, and nothing in
`.github/`, `scripts/` or `package.json` filters the `_NOT_APPLIED` suffix — `db-migration-preflight.yml`
dry-run-applies everything under `supabase/migrations/**`. So `supabase db push` / `migration up`
**would apply it**, despite the filename, and would apply it *first* (highest version = last in order).

Recommended handling, in priority order:
1. ~~Move every `*_NOT_APPLIED.sql` to `supabase/migrations-pending/`~~ — **DONE 2026-09-14**, using
   the repo's existing `supabase/drafts/` convention instead of a new directory:
   all four files (the three `_NOT_APPLIED` ones **plus** the owner-forbidden
   `20260904030600_team_identity_and_registrations.sql`, which was also sitting in the apply band)
   now live in `supabase/drafts/pending-owner-review/` with a `.DRAFT.sql` suffix.
   Content is byte-identical; only the location changed. See that folder's `README.md`.
   Guarded by `src/test/pending-migrations-apply-band.test.ts`, whose negative control was run
   (a planted `*_NOT_APPLIED.sql` in the band fails the test and names the file).
2. Or rename to `*.sql.pending`.
3. Or add an explicit exclusion to `db-migration-preflight.yml`.

`supabase/migrations/` is now a clean apply band — no `_NOT_APPLIED` file and no forbidden
migration remains in it, so the CLI can no longer reach them.

## Required owner prechecks before applying the 3 `PENDING_REQUIRED` files

1. `SELECT version, name FROM supabase_migrations.schema_migrations ORDER BY version;` — capture the
   full applied set, not just the max timestamp.
2. `SELECT to_regclass('public.club_honours');` and the same for `session_co_hosts`,
   `team_season_registrations`, `honours_ledger` — resolves the three `UNKNOWN` rows.
3. `SELECT column_name FROM information_schema.columns WHERE table_name='orders' AND column_name='paid_at';`
4. Apply in ascending timestamp order: `...090000`, `...100000`, `...120000`, then
   `NOTIFY pgrst, 'reload schema';`.
5. Post-apply: `verify-public-catalogue-boundary.mjs` and `verify-commerce-migrations.mjs --release-precheck`.

## Rollback

Each pending migration is additive and forward-only (`CREATE OR REPLACE` / additive column / view
recreation). There are no down-migrations in the repository. Rollback for a failed apply is a manual
`DROP`/restore from the pre-apply snapshot; capture a Supabase PITR bookmark before applying.

## Consequence for this release

The 3 `PENDING_REQUIRED` migrations are **not** a hard blocker for a source merge or Lovable publish —
the application code is written to work both before and after them (dual-path `orders.paid_at`,
`sections.honours` = `unshipped` when the table is absent). They ARE required for full Store/admin
fidelity and for the first-sale inventory/paid-at write path to be exact. This is a single grouped
owner gate, not seven questions.
