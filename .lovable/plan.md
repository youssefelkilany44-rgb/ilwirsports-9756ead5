
# Import all CSV exports (round 2 — gaps now filled)

You uploaded the missing tables (`clubs`, `tournaments`, `user_roles`, `user_sports`, `duas`, `dua_bookmarks`, `sponsors`, `shipping_rates`). Combined with round 1, I can now import everything end-to-end — but **no auth user exists yet** in this project, which blocks every row tied to user `ddc1d58e…`.

## Step 0 — blocker

`select id from auth.users` returns 0 rows. Until you sign up, I can only import data with no user FK.

You said "I'll sign up first, then re-run." → please open the app, create an account, then reply **"done"** (or paste your new user id). I'll grab the latest auth user automatically and remap every CSV row's `user_id` / `created_by` / `owner_id` / `captain_id` / `uploader_id` / `voter_id` from `ddc1d58e…` to your new id.

## Import order (after sign-up)

Phase A — no user FK, safe anytime:
1. `sports` — upsert by id
2. `shipping_rates` — upsert by id
3. `sponsors` — upsert by id
4. `duas` — upsert by id

Phase B — depend on the new auth user:
5. `profiles` — upsert by id (merges with the auto-created row from `handle_new_user`)
6. `user_roles` — upsert (`user`, `admin`)
7. `user_sports` — 4 rows (Football GK, Cycling, Gym, Netball)
8. `carts`
9. `clubs` (1 row, owner = remapped user)
10. `club_members` (1 row, owner role)
11. `gallery_albums` (3 rows)
12. `prayer_logs` (5 rows for 2026-05-11)
13. `user_deen_settings` (upsert by user_id)
14. `dua_bookmarks` (1 row)
15. `tournaments` (1 row, `klklkk`)
16. `tournament_teams` (1 row, captain = remapped user)
17. `analytics_events` (36 rows)

## What I'll do per-table

- One `supabase--insert` call per table with a multi-row `INSERT … ON CONFLICT (id) DO NOTHING` (or `DO UPDATE` where the row should win, e.g. profiles, user_deen_settings).
- Remap user IDs in SQL using a single CTE (`with new_uid as (select id from auth.users order by created_at desc limit 1)`) so I never hardcode the new uuid.
- Skip any row whose referenced FK is still missing and report it.

## Things I will NOT do

- No schema migrations.
- No password reset / admin user create — you sign up normally.
- No storage file copy. The `sponsor` logo URL still points at the old project's storage bucket; it'll keep working as a remote URL but won't live in this project's storage. Tell me if you want me to download + re-upload it.

## Deliverable

After you sign up: the inserts run, then a one-line summary per table (`inserted N, skipped M`).
