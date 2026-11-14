# Spec036 R83 / A109 — historical missing-initial handles, alias-safe repair
Date: 14 November 2026 MYT.

## Phase A production proof
- Live owner screenshot displays Zayan as @ayan, Ahmed as @hmed. Existing signup function applied [^a-z0-9_] before lower(), discarding uppercase initials. R82+ A109 future signup function and immutable DB trigger are already deployed.
- Production read-only join of profiles and auth.users found **42 exact deterministic original-generator matches**: original auth metadata username absent, original registration name still equals profile display_name, stored handle exactly equals the old generator result and differs from the corrected lower-before-regex handle.
- 42/42 corrected targets distinct and >=3 characters; zero active case-insensitive handle collisions and zero previous legacy handle collisions. No existing handles were updated during diagnosis.
- Existing unique lower(username) index and app /u/<handle> path need a retirement alias to avoid breaking saved links; administrative membership grant by exact friendly handle must recognize aliases. A couple unrelated 1–2 char legacy handles are outside this precise repair; do not guess.

## Phase B migration, safety and routes
- Forward-only SQL 20261114193000 creates profile_username_aliases with RLS and NO direct anonymous/member SELECT or write privileges; a narrow authenticated/anonymous exact-match resolver RPC returns one existing UUID for a supplied retired handle, never a bulk list. Service-only table writes, FK to existing profile, timestamp/repair reason and per-account index.
- Triggers reserve retired aliases against takeover by another account with per-handle transaction advisory locks (preventing concurrent signup/retirement races), and preserve OLD username on every later staff/service rename. The automatic signup generator's unique-violation retry treats a reserved old alias as unavailable.
- Only verified 42 exact-match candidates are migrated; entire transaction aborts if a collision or write race arises; no auth UUID, email, password, membership tier, billing, XP, payment or other customer row changes. Profiles.updated_at may be refreshed by existing profiles_touch trigger.
- Public user profile lookup first checks exact current username, then the exact-lookup-only SECURITY DEFINER RPC -> same profile ID, and returns new canonical handle for OG/SEO. The existing old URL stays HTTP200. Admin exact membership lookup accepts legacy hyphens and old handles but retains staff role enforcement and UUID confirmation.
- Positive/negative disposable PGlite PostgreSQL tests pass: existing identity stays same, anon cannot enumerate aliases, can resolve one exact retired handle, retired handle takeover blocked, unchanged original metadata account left alone, migration idempotence, and conflict abort+rollback without half-changes. No production DDL/writes yet.

## Acceptance
- [x] A: 42 exact candidate proof, unique corrected target names, live old field and profile scope verified.
- [x] B: Migration/route/lookup code and real DB tests.
- [ ] C: Full TS/guard, independent review, normal PR/merge and exact Lovable source/live deploy, rollback-only production SQL dry run, transactional migration+receipt.
- [ ] D: Read-only Chrome /u/old and /u/new same canonical player, 320/375/491; admin exact old and new handle lookup (no grants), real database count 42 aliases with no preserved current-handle collisions, unauthorized direct writes blocked. No synthetic payments or automatic messages.
