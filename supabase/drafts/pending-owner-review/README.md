# Pending owner review — NOT in the apply band

These files were moved here on **2026-09-14** out of `supabase/migrations/`.

## Why

The `_NOT_APPLIED` suffix in a filename is a **human signal only**. The Supabase
CLI applies every file in `supabase/migrations/` whose timestamp prefix has not
already been recorded — the suffix does not filter anything. So a single
`supabase db push` would have executed all of these, including one the owner
explicitly forbade. `docs/ai/CANONICAL_PENDING_MIGRATIONS.md` already recorded
this as a HAZARD and recommended the same relocation.

This matches the repo's existing convention: `supabase/drafts/` already holds
`.DRAFT.sql` proposals that are deliberately outside the apply band.

## What is here

| File | Status per project docs |
|---|---|
| `20260904030600_team_identity_and_registrations.DRAFT.sql` | **UNSAFE — do not apply as-is** (owner explicitly forbade this one) |
| `20260909120000_join_session_no_kicked_reactivation.DRAFT.sql` | SUPERSEDED / do not replay |
| `20260909_laneC_signed_action_consumptions.DRAFT.sql` | SUPERSEDED / do not replay |
| `20260914090000_attendance_verified_xp.DRAFT.sql` | PENDING / owner decision required |

Content is **byte-identical** to the files that were in `supabase/migrations/`.
Nothing was edited, only moved. The runtime code already fails closed without
these, so the app is safe with them unapplied.

## How to apply one deliberately

Read it, decide, then paste it into the Supabase/Lovable SQL editor yourself.
Do not move it back into `supabase/migrations/` — put the applied SQL in a new
timestamped file there instead, so the apply band only ever contains SQL that is
intended to run.

A regression test (`src/test/pending-migrations-apply-band.test.ts`) fails if a
`_NOT_APPLIED`-marked file or the forbidden team-identity migration reappears in
the apply band.
