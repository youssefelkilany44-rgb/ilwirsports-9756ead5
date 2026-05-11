
# Import uploaded data from original project

You uploaded 9 CSV exports. I'll import them via the Lovable Cloud insert tool (no schema changes — the tables already exist with the right columns).

## Order of import (respects foreign keys)

1. **sports** — upsert by `id`. Most rows already exist; this just ensures any missing slugs (pickleball, volleyball, gym-fitness, hiking, netball) are present.
2. **profiles** — 1 row for user `ddc1d58e…` (jooo). Insert with `ON CONFLICT (id) DO UPDATE` so it merges with the auto-created profile from `handle_new_user`.
3. **carts** — 1 row, depends on profile.
4. **club_members** — 1 row. ⚠ References `club_id = 2ea64c53-f948-4e5c-aa34-7132594c6807` which is **NOT in the uploads**. I'll skip this row and flag it (see Gaps below).
5. **gallery_albums** — 3 rows, depend on profile (`created_by`).
6. **prayer_logs** — 5 rows for today's 5 prayers.
7. **user_deen_settings** — 1 row, upsert by `user_id`.
8. **tournament_teams** — 1 row. ⚠ References `tournament_id = 2adeb274…` which is **NOT in the uploads**. Skip and flag.
9. **analytics_events** — 36 rows, no FK constraints, safe last.

## Gaps you'll want to fix

These rows reference IDs that weren't exported, so I can't import them cleanly:

- **club_members** row → needs the `clubs` table export (club `2ea64c53…`).
- **tournament_teams** row → needs the `tournaments` table export (tournament `2adeb274…`).

If you re-export those two tables (and their dependencies like `tournament_matches` if any), I'll import them in a follow-up.

## What I will NOT do

- No schema migrations — all target columns already exist.
- No password / auth user creation. The user `ddc1d58e…` must already exist in `auth.users` for the profile insert to satisfy implicit references; if not, you'll need to sign up with that email first or I'll generate a new UUID and remap.

## Auth user precheck

Before running the inserts I'll run one read query: `select id from auth.users where id = 'ddc1d58e-b26f-4a2c-b788-bbee5a2e37fa'`. If missing, I'll stop and ask you whether to (a) sign up that user first, or (b) remap all rows to your current logged-in user id.

## Deliverable

After approval: a sequence of `supabase--insert` calls (one per table), then a short report of rows inserted vs skipped.
