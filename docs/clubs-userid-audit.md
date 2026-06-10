# Clubs / club_members user_id audit

Generated: 2026-06-10. Covers every `from("club_members")` / `from("clubs")` callsite and classifies whether it is **user-scoped** (must filter by `auth.uid()`), **club-scoped** (filtered by `club_id`, RLS still applies), or **public discovery** (no per-user filter expected).

## club_members callsites

| File:line | Scope | Notes |
|---|---|---|
| `src/lib/home.functions.ts:142` | user-scoped ✅ | `count(*) where user_id = userId` — feeds Home Quick Stats "Clubs" tile (fixed this turn). |
| `src/lib/profile.functions.ts:45` | user-scoped ✅ | `.eq("user_id", userId)` — Profile "My Clubs" section. |
| `src/lib/clubs.functions.ts:78,90,156,179,221,313` | user-scoped ✅ | `listMyClubs`, `joinClub`, `leaveClub`, role checks — all `.eq("user_id", userId)` (verified by `src/test/clubs-authorization.test.ts`). |
| `src/lib/chats-search.functions.ts:89,114` | user-scoped ✅ | `.eq("user_id", userId)` — used to discover the caller's club chats. |
| `src/lib/mutual-context.functions.ts:37,61` | user-scoped ✅ | Both queries filter by `user_id` (self and target) to compute mutual clubs. |
| `src/lib/social-extras.functions.ts:104,111` | user-scoped ✅ | `.eq("user_id", userId)` — "clubs you share with X". |
| `src/lib/gallery.ts:434` | club-scoped ✅ | Membership check `where club_id = X and user_id = caller` — guard, not list. |
| `src/lib/player-identity.functions.ts:66,137` | user-scoped ✅ | Filters by `user_id` for the rendered profile. |
| `src/lib/tournaments.functions.ts:118` | club-scoped ✅ | Roster lookup gated by `club_id`. |
| `src/lib/campaigns.functions.ts:109` | club-scoped (admin) ✅ | Admin push targeting; filters by `club_id`. |
| `src/routes/_tabs.chats.tsx:560` | user-scoped ✅ | `.eq("user_id", userId)` for chat list. |
| `src/routes/api.public.push-dispatch.ts:303` | club-scoped (service) ✅ | Service-role expand `club_id → user_ids` for push. |
| `src/routes/settings.sports.tsx:803` | user-scoped ✅ | `.eq("user_id", userId)`. |

## clubs (parent table) callsites

These are intentionally **not** filtered by `user_id` — they power public discovery (Home featured rail, sitemap, sport/city hubs, related-content, admin/SEO tooling). RLS on `public.clubs` enforces visibility; the parent table is meant to be world-readable for non-private rows.

Files: `src/lib/home.functions.ts`, `src/lib/discovery-rails.functions.ts`, `src/lib/related-content.functions.ts`, `src/lib/sports-hub.functions.ts`, `src/lib/seo-public.functions.ts`, `src/lib/admin-*.functions.ts`, `src/lib/deep-link-test.functions.ts`, `src/lib/admin-entity-backfill.functions.ts`, `src/routes/sitemap-clubs[.]xml.ts`, `src/routes/admin.seo-insights.tsx`, `src/routes/api/public/seo-coverage.ts`.

## Verdict

The only place where a `clubs.*`-derived value was being rendered **as if it were a per-user stat** was the Home Quick Stats "Clubs" tile, which used `clubs.length` (top-8 discovery rail). That is fixed: it now reads `stats.clubs`, populated by `count(club_members) where user_id = auth.uid()`.

All other `club_members` callsites are correctly scoped (either by `user_id` for user-stat queries, or by `club_id` for membership/roster lookups under RLS).
