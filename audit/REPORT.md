# ILWIR Reliability Audit — Phase 1 Findings

Snapshot date: 2026-06-08. Read-only. Severities: **P0 crash/security**, **P1 race/data**, **P2 hygiene**.

## 1. Undefined / null access (P0)

15 unsafe non-null assertions on query data that crash when the query is `undefined` (logout, error, empty cache):

| File | Line | Pattern |
|---|---|---|
| `src/routes/settings.sports.tsx` | 868, 1050 | `q.data!.map(...)` |
| `src/routes/_tabs.profile.tsx` | 466, 2120 | `data!.clubs.map`, `timelineQ.data!.items` |
| `src/routes/rewards.tsx` | 256 | `data!.history` |
| `src/routes/reset-password.tsx` | 157 | `data.user!.id` (no session check) |
| `src/routes/admin.venue-coverage.tsx` | 193, 211 | `data!.empty_*` |
| `src/routes/admin.venue-coverage-reports.tsx` | 125, 185 | `*Q.data!.*` |
| `src/routes/admin.permissions-test.tsx` | 178 | `data!.length` |
| `src/routes/cart.tsx` | 167 | `data!.shipping` |
| `src/components/profile/PlayerCard.tsx` | 314 | `data!.insights.map` |
| `src/routes/gallery_.$albumId.tsx` | 505 | `links.session!.id` |
| `src/lib/store-admin.functions.ts` | 331 | `data!.search!.toLowerCase()` |

Fix in Phase 2 by replacing with `data?.x ?? []` + render guard.

## 2. Auth inconsistencies (P0/P1)

**P0 — duplicate `supabase.auth.getSession()` / `getUser()` sites: 90+ call sites outside `auth-boot` / `auth-middleware`.** They each repeat the same race-prone pattern. Hotspots:

- `src/lib/gallery.ts` — 12 separate `getUser()` calls in one file. All should accept `userId` as param or use `requireSupabaseAuth` server fns.
- `src/routes/settings.*` (≈18 files) — every settings page re-fetches session in a `useEffect`. Replace with `useAuth()`.
- `src/hooks/use-pwa-install.ts`, `use-presence-heartbeat.ts`, `use-personal-motivation.ts`, `use-realtime-notifications.ts` — should subscribe to `authBoot`, not re-call.
- `src/routes/tournaments.$tournamentId*.tsx` (uses uncontrolled `useState(uid)` race).
- `src/routes/_tabs.chats.tsx:65,539`, `_tabs.sessions.tsx:394,994`, `_tabs.profile.tsx:1828` — tabs re-query session per mount.

**P1 — `onAuthStateChange` subscribers** (must collapse to a single root listener per `tanstack-supabase-integration`):
- `src/lib/auth.tsx` adds a 2nd subscriber for lapse + deeplink replay.
- Verify only `__root.tsx` (or `auth-boot`) subscribes; collapse the rest.

**OK — `attachSupabaseAuth` is registered in `src/start.ts`.**

## 3. RLS / DB linter (P1, mostly informational)

Supabase linter reports **151 issues, all `INFO`/`WARN`** (no ERROR):

- **~135 × INFO `RLS Enabled No Policy`** — these are intentionally locked-down tables (admin-only or service-role only). Re-classify in Phase 2 by either: adding an explicit `-- locked: service_role only` comment, or adding a no-op `false` policy to silence.
- **~14 × WARN `Signed-In Users Can Execute SECURITY DEFINER Function`** — audit each against `docs/db-dump/supabase/migrations/20260510164*` (we already REVOKE many). Likely candidates needing REVOKE: any `admin_*`, `*_broadcast`, scheduled-job helpers.

No missing-policy ERRORs. DM reactions / threads / messages already covered by `tests/security/dm-*-rls-regression.sql`.

## 4. Storage (P2)

- `dm-media` path layout `{threadId}/{senderId}/{uuid}.{ext}` is locked by memory + RLS — verify each `.upload(` call site matches.
- Confirm `chat-media` SELECT is participant-scoped (regression test exists in `src/test/rls-regression.test.ts`).
- Public buckets (`club-media`, `gallery-media`, `store-assets`) already have broad-read policies dropped.

No issues blocking; just add an AST test that every `supabase.storage.from('dm-media').upload(path, ...)` matches the regex `^[\w-]+/[\w-]+/[\w-]+\.\w+$`.

## 5. Migrations (P1)

- `supabase/migrations/` = **214** files.
- `docs/db-dump/supabase/migrations/` = **154** files (dump lags 60 files behind).
- Drift means the dump is no longer a faithful baseline. Either regenerate the dump from prod or stop shipping it. CI workflow `audit-hardcoded-refs.yml` does not catch this; wire `scripts/db-dump-diff.mjs` into a required check.

## 6. Dead code (P2)

Candidates (require confirmation with `knip` in Phase 2):
- `src/routes/_app/` — legacy layout dir; remove if no `Link to="/_app/..."`.
- `as any` casts at the top of files (40+ files have ≥6) suggest unused types — likely stale shims after Supabase type regen.

## 7. Test coverage gaps (P1)

| Area | Existing | Missing |
|---|---|---|
| DM reactions | `tests/security/dm-reactions-rls-regression.sql`, `src/test/share-poster-link-host.test.ts` | UI integration test (create → render → delete) |
| Session join/leave | `e2e/match-lifecycle.spec.ts` | RLS regression for `session_participants` |
| Venue picker buckets | none | Smoke test asserting each bucket preloads non-empty |
| Auth race (cold load) | none | Vitest covering "cold mount of `_tabs.sessions` waits for `authBoot.ready()`" |
| Storage path contract | none | AST test for `dm-media` upload path regex |

## Severity summary

| Severity | Count | Phase |
|---|---|---|
| P0 (crash / security) | 15 null-assertions + 90 raw `getSession/getUser` call sites | Phase 2 |
| P1 (race / drift) | Migration drift, dup auth subscriber, 14 SECURITY DEFINER warns, 4 missing test suites | Phase 2/3 |
| P2 (hygiene) | Linter INFOs, dead code, `as any` cleanup | Phase 4 |

## Phase 2 entry checklist

1. Codemod: replace `data!.X` → `data?.X` with conditional render. (15 sites)
2. Introduce `useUserId()` hook that wraps `useAuth().user?.id`; replace the 90+ direct `supabase.auth.get*` calls in client code.
3. Remove the secondary `onAuthStateChange` subscriber in `src/lib/auth.tsx`; move lapse/deeplink logic into the root subscriber.
4. Regenerate `docs/db-dump/supabase/migrations/` or delete it and update `audit-hardcoded-refs.yml`.
5. Triage 14 SECURITY DEFINER warns into a single REVOKE migration.

No code edits in Phase 1. Proceed to Phase 2 in the next session, one PR per item.
