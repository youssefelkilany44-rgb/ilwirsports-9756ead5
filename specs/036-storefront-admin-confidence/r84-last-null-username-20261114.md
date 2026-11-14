# Spec036 R84 / A109 — final historically NULL username

Date: 2026-11-14 MYT. R83 fixed 42 proven dropped-initial username records with permanent /u/aliases. Read-only post-R83 production check: 170 profile IDs with identical baseline checksum, 42 aliases, 0 currently short (<3-character) usernames, but **one** account still has username=NULL.

## Source of truth
- The single record has an active auth.users identity and matching original registration/display name. Its name-derived lowercase username is not used by any current profile or retired alias.
- There is no legacy handle to preserve for this NULL record. R82/A109 already creates unique usernames for *future* signups and protects normal user edits; this is a historical data correction only.
- Do not hardcode a customer UUID, name or email in tracked migration source.

## Safe R84 correction
- [x] SQL 20261114200500 checks EXACTLY 1 NULL profile, joins active auth.users, validates original name matches display, derives a 3–16 char lowercase handle using R82/A109 algorithm, acquires the signup advisory transaction lock, checks current/retired collisions and updates only username once.
- [x] No auth UUID, account kind, gender, phone, contacts, payments, memberships, XP or receipts are written. R83 alias triggers remain in effect; no alias required for previous NULL handle.
- [ ] Real PostgreSQL PGlite positive, ambiguous-count rejection, duplicate-name rejection and changed-original-name rejection.
- [ ] Full protected check/normal PR merge, Lovable exact SHA import and production migration rollback-only dry-run.
- [ ] Commit one migration and receipt in one transaction only if current live data still has exactly one eligible NULL username and no collision.
- [ ] Verify 0 null / 0 short usernames, 170 preserved profiles, UUID-set checksum unchanged, no duplicate lower(username), R83 42 old aliases preserved. Browser /u/new works.
- [ ] Explicitly keep A106 configured Split-Halves price chips and staff-OFF live toggle open; do not alter owner staff flag ON.
