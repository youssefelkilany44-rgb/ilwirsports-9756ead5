# Section contracts: six club sections requiring wiring

Feature: `001-connected-competition-platform`
Scope: six sections with an existing data source but no complete club-page wiring.
This document does not design verification, club history/achievements, or club chat.

Evidence source: `src/integrations/supabase/types.ts` in this worktree, plus the
existing server function and policy definitions cited below. The generated types
are a schema snapshot: the M2 disclosure columns are intentionally absent until
the owner applies that migration and regenerates types.

## Shared server boundary and state rule

The authenticated club-detail boundary already exists:

```ts
export const getClubDetail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().min(1).max(64) }).parse(d))
  .handler(async ({ data, context }) => { /* ... */ });
```

Source: `src/lib/clubs.functions.ts:502-508`.

It currently reads the six section payloads in one `Promise.all`:

- summary/rankings: `clubs` and `club_rankings`
- league connections: `leagues`
- tournaments/playoffs: `tournaments`
- upcoming sessions: `sessions`
- crew: `club_members` with a `profiles` embed
- about/membership: `clubs` and `club_membership_plans`

Source: `src/lib/clubs.functions.ts:526-594`; the returned envelope is assembled at
`:653-698`.

Anonymous public preview is a separate, deliberately smaller boundary:

```ts
export const getClubPublicPreview = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ id: z.string().min(1).max(64) }).parse(d))
  .handler(async ({ data }) => { /* ... */ });
```

Source: `src/lib/clubs.functions.ts:26-32`. Its current projection is quoted at
`:39-43` and returns `id, name, slug, description, logo_url, banner_url, region,
member_count, sport:sports(slug, name)`; it does not serve crew, rankings, leagues,
tournaments, sessions, or membership plans.

Every section adapter MUST pass the complete `{ data, error }` result to
`toSection()` and choose `trustEmpty: false` whenever the viewer may be silently
filtered by RLS. `club-sections.ts:35-46` documents the option, and
`:63-91` defines the result: an empty result with `trustEmpty: false` becomes
`unavailable / restricted`, not `empty`. A data-dependent section MUST preserve
its query error; `getClubDetail` explicitly documents this at
`src/lib/clubs.functions.ts:523-525`.

Existing helper definitions:

```sql
-- supabase/migrations/20260510100008_38c3c6cc-1060-4223-9939-275b12961428.sql:135-145
create or replace function public.is_club_member(_club_id uuid, _user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.club_members where club_id = _club_id and user_id = _user_id)
$$;

create or replace function public.is_club_admin(_club_id uuid, _user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.club_members
    where club_id = _club_id and user_id = _user_id and role in ('owner','admin')
  )
```

The later membership-plan definition additionally includes `clubs.owner_id` in
its admin check (`supabase/migrations/20260616212848_10f2d18e-e7d8-480f-ae64-d87f683b1c0a.sql:27-41`). A caller MUST use the existing helper/RLS rather than
deriving authority from a directory or profile row.

## 1. Summary and key stats

### Exact schema fields

The owning club fields are quoted from `types.ts:1236-1259`:

```ts
clubs: {
  Row: {
    description: string | null
    id: string
    is_public: boolean
    logo_url: string | null
    member_count: number
    name: string
    owner_id: string
    reliability_pct: number | null
    slug: string
    sport_id: string | null
    suspended: boolean
  }
}
```

The player-ranking aggregate source is quoted from `types.ts:1170-1180`:

```ts
club_rankings: {
  Row: {
    club_id: string
    current_division: string | null
    losses: number
    mvp_count: number
    points: number
    updated_at: string
    user_id: string
    wins: number
  }
}
```

The current detail read selects the ranking fields
`user_id, points, wins, losses, mvp_count, current_division` at
`src/lib/clubs.functions.ts:558-565`. `member_count` and `reliability_pct` are
real generated fields; neither may be fabricated or replaced with `featured`.

### Server function

- Authenticated club page: existing `getClubDetail` signature above; use its
  `club` envelope plus an aggregate derived from its `rankings` result.
- Anonymous public preview: `getClubPublicPreview` above currently provides
  `member_count` only (`src/lib/clubs.functions.ts:39-62`). Reliability and
  ranking aggregates require an explicit public projection decision; do not
  widen this preview by assumption.

### Visibility and enforcement

| Viewer | Contract | Existing enforcement |
|---|---|---|
| Public anonymous | `member_count` and public club identity through `getClubPublicPreview`; no rankings aggregate | `clubs public read when listed`: `anon USING (is_public = true)` at `supabase/migrations/20260526194109_16c0ccf1-1ac8-49b5-8096-cf48a6aaf498.sql:32-35`; the preview uses `service_role` (`clubs.functions.ts:39-43`) but intentionally returns a reduced projection |
| Public authenticated | Public club fields; rankings are not an anonymous contract | Authenticated `clubs read` is existing table RLS; `club_rankings` has authenticated `rank read USING (true)` at `supabase/migrations/20260510145948_31a38349-356e-46e9-b5cc-d50194f11d98.sql:170-174` |
| Member | Club fields plus the same permitted stats; membership does not grant a different ranking query | Existing authenticated table policies; authority enrichment uses `clubAuthority` in `src/lib/clubs.functions.ts:664-677`, not a profile lookup |
| Admin / owner | Same public stats, plus management context | `is_club_admin` for club-scoped management; platform admin uses `has_role` in the existing policies. The owner must still be identified from `clubs.owner_id` under Principle VIII. |

### Silent RLS and `trustEmpty`

Yes, the composite read requires `trustEmpty: false` until the adapter has proven
that the viewer was authorized to see the relevant rows. `club_rankings` itself
currently has an authenticated `USING (true)` read policy, but the club-detail
fan-out still has authority, column-grant, and embed failure states. A zero ranking
array is therefore not sufficient evidence that no ranking exists. Preserve the
ranking result error and use `trustEmpty: false` for the section's aggregate.

## 2. League connections

### Exact schema fields

The owning table is quoted from `types.ts:3312-3334`:

```ts
leagues: {
  Row: {
    city: string | null
    club_id: string | null
    description: string | null
    format: string
    id: string
    name: string
    organizer_id: string
    organizer_user_id: string | null
    region: string | null
    review_status: Database["public"]["Enums"]["competition_review_status"]
    slug: string
    sport: string
    sport_config: Json
    status: Database["public"]["Enums"]["league_status"]
  }
}
```

The generated relationship confirms `leagues.club_id` references `clubs.id`:
`types.ts:3382-3389` quotes `columns: ["club_id"]`,
`referencedRelation: "clubs"`, and `referencedColumns: ["id"]`.

The current detail query reads exactly `id, name, slug, status, format, sport`
at `src/lib/clubs.functions.ts:577-582`, filtered by `club_id`.

### Server function

Use the existing authenticated `getClubDetail({ id: string })` boundary. Its
`leagues` envelope is assembled at `src/lib/clubs.functions.ts:653-687`.
The adapter must not introduce a direct client query that bypasses the detail
boundary. A separate public list function is not present in the inspected source.

### Visibility and enforcement

| Viewer | Contract | Existing enforcement |
|---|---|---|
| Public anonymous | Only approved, non-draft league rows through a future public-safe boundary; `getClubDetail` itself requires auth | `leagues public read approved`: `USING (review_status = 'approved' AND status <> 'draft'::league_status)` at `supabase/migrations/20260620224824_2a05c582-e6fe-407c-a19c-763808ec8c5d.sql:35-37` |
| Public authenticated | Approved, non-draft rows | Same public-approved policy |
| Member | Approved, non-draft rows; club membership alone does not bypass league review RLS | `leagues public read approved`; `is_club_member` is not used by this policy |
| Admin | All league rows | `leagues admin read all` calls `public.has_role(auth.uid(), 'admin'::app_role)` at `...20260620224824...sql:44-47` |
| Owner / organizer | Own rows, including rows not visible to the public | `leagues organizer read own` allows `organizer_user_id = auth.uid() OR organizer_id = auth.uid()` at `...20260620224824...sql:39-42`; club admin is not a substitute for league ownership |

### Silent RLS and `trustEmpty`

Yes. An empty result can mean no connected league, an unapproved/draft league, or
an RLS-filtered row. Use `trustEmpty: false` for public/member viewers unless
the server response explicitly carries an authorization result. Admin and owner
responses still need error preservation, but may use a trusted empty state only
after their authorized query succeeds.

## 3. Tournaments and playoffs

### Exact schema fields

The tournament source is quoted from `types.ts:9389-9419`:

```ts
tournaments: {
  Row: {
    banner_url: string | null
    city: string | null
    club_id: string | null
    created_by: string
    ends_at: string | null
    fee_cents: number | null
    format: Database["public"]["Enums"]["tournament_format"]
    id: string
    is_public: boolean
    league_season_id: string | null
    max_teams: number
    name: string
    organizer_user_id: string | null
    registration_closes_at: string | null
    review_status: Database["public"]["Enums"]["competition_review_status"]
    starts_at: string | null
    status: Database["public"]["Enums"]["tournament_status"]
    teams_joined: number
  }
}
```

The current club-detail query reads `id, name, status, starts_at, ends_at` at
`src/lib/clubs.functions.ts:571-576`, filtered by `club_id`.
`league_season_id` exists in the generated schema and is the source field that
links a playoff tournament back to its season; the current club query does not
select it, so playoff provenance is not yet displayed by this section.

For a bracket detail extension, the exact supporting fields already exist in
`types.ts:9134-9152`:

```ts
tournament_matches: {
  Row: {
    away_club: string | null
    away_score: number | null
    away_team_id: string | null
    bracket_slot: number | null
    completed_at: string | null
    home_club: string | null
    home_score: number | null
    home_team_id: string | null
    id: string
    next_match_id: string | null
    round: number
    session_id: string | null
    tournament_id: string
  }
}
```

`types.ts:9359-9368` provides the team fields needed to label a bracket:
`captain_id`, `club_id`, `id`, `name`, `seed`, and `tournament_id`.
`types.ts:9265-9287` provides registration state, including `status`,
`team_id`, `tournament_id`, `user_id`, `amount_cents`, and payment/refund fields.
Those supporting tables are schema sources for a tournament detail surface; the
current `getClubDetail` section only reads the `tournaments` query above.

### Server function

- Club section list: existing `getClubDetail({ id: string })`, returning its
  `tournaments` envelope at `src/lib/clubs.functions.ts:653-687`.
- Tournament/bracket detail: no existing `getTournamentDetail` function was
  found in the inspected `src/lib` search. The implementation must either
  extend an identified existing boundary after reading its route or add a
  separately authorized server function; it must not pretend the current list
  query supplies matches.

### Visibility and enforcement

| Viewer | Contract | Existing enforcement |
|---|---|---|
| Public anonymous | Approved, non-draft, publicly listed tournaments only | `tournaments public read when listed`: anon `USING (is_public = true)` at `supabase/migrations/20260526194109_16c0ccf1-1ac8-49b5-8096-cf48a6aaf498.sql:37-40`; later review-aware policy is `...20260620224824...sql:62-64` |
| Public authenticated | Approved, non-draft tournament rows | `tournaments public read approved` at `...20260620224824...sql:62-64` |
| Member | Same approved/public rows; club membership does not itself expose draft/private tournaments | Existing public-approved policy; `is_club_member` is used for club admin checks, not a tournament SELECT grant |
| Admin | All tournament rows and bracket records | `tournaments admin read all` calls `has_role` at `...20260620224824...sql:71-74`; `matches admin manage` permits tournament creator/club admin/platform admin at `...20260510100008...sql:557-570` |
| Owner / organizer | Own tournament rows and its bracket | `tournaments organizer read own` allows `organizer_user_id = auth.uid() OR created_by = auth.uid()` at `...20260620224824...sql:66-69`; club `is_club_admin` governs club-owned mutations at `...20260510100008...sql:547-555` |

### Silent RLS and `trustEmpty`

Yes. A member's empty list can be a genuine absence or a filtered draft/private
row; anonymous users can also be filtered by `is_public`. Use `trustEmpty: false`
for the section unless the server has established that the relevant public or
owner/admin projection was authorized. Bracket supporting reads must preserve
errors and must not render a zero-match bracket as a genuine empty tournament.

## 4. Upcoming sessions

### Exact schema fields

The source is quoted from `types.ts:7984-8043`:

```ts
sessions: {
  Row: {
    capacity: number
    city: string | null
    club_id: string | null
    currency: string
    description: string | null
    end_at: string | null
    fee_cents: number
    host_id: string
    id: string
    start_at: string
    status: Database["public"]["Enums"]["session_status"]
    title: string
    venue_address: string | null
    venue_id: string | null
    venue_name: string | null
    visibility: Database["public"]["Enums"]["session_visibility"]
  }
}
```

The current club-detail query reads exactly `id, title, start_at, venue_name,
capacity`, filters `.eq("club_id", clubUuid)` and `.gte("start_at", now)` at
`src/lib/clubs.functions.ts:551-557`. The adapter must retain the session's
explicit time and visibility fields when adding the session card contract.

### Server function

Use `getClubDetail({ id: string })`; its `sessions` envelope is returned at
`src/lib/clubs.functions.ts:653-684`. Do not create a second session-discovery
query for the club section. The current query is already the upcoming window.

### Visibility and enforcement

| Viewer | Contract | Existing enforcement |
|---|---|---|
| Public anonymous | Public sessions only | `sessions public read when public`: anon `USING (visibility = 'public')` at `supabase/migrations/20260526194109_16c0ccf1-1ac8-49b5-8096-cf48a6aaf498.sql:42-45` |
| Public authenticated | Public sessions | Authenticated policy permits `visibility = 'public'` at `supabase/migrations/20260510100008_38c3c6cc-1060-4223-9939-275b12961428.sql:514-521` |
| Member | Public sessions plus club sessions where `is_club_member(club_id, auth.uid())` is true; participant/host exceptions also apply | Same policy at `...20260510100008...sql:515-520`, including `is_session_participant`, `host_id`, `is_club_member`, and admin role |
| Admin | All sessions covered by the admin branch | `has_role(auth.uid(),'admin')` in the same SELECT policy |
| Owner / host | Sessions hosted by the viewer | `host_id = auth.uid()` in the same SELECT policy; mutation policies also use host/admin at `...20260510100008...sql:522-524` |

### Silent RLS and `trustEmpty`

Yes. A non-member can receive an empty result with no error for a private club
session. Use `trustEmpty: false` for public/member section composition until the
server knows the session projection was authorized. A genuine empty upcoming
window must only be rendered after the authorized read succeeds.

## 5. Crew and leadership

### Exact schema fields

The crew membership source is quoted from `types.ts:995-1002`:

```ts
club_members: {
  Row: {
    club_id: string
    id: string
    joined_at: string
    role: Database["public"]["Enums"]["club_role"]
    user_id: string
  }
}
```

The current detail query reads `user_id, role, joined_at` and embeds
`profiles:profiles(display_name, avatar_url, display_tier)` at
`src/lib/clubs.functions.ts:538-543`. The generated profile fields are present
at `types.ts:5459-5475`:

```ts
profiles: {
  Row: {
    avatar_url: string | null
    display_name: string | null
    display_tier: string
    id: string
    is_public: boolean
    is_verified: boolean
  }
}
```

`is_verified` exists on profiles; it is not a club verification field and must
not be used to satisfy the deferred club-verification section.

### Server function

Use `getClubDetail({ id: string })`; its members envelope and authority handling
are at `src/lib/clubs.functions.ts:653-677`. The M1 conditional FK migration is
required before the `profiles:profiles(...)` embed can be reported healthy. The
confirmed Rankings FK and the conditional Crew FK remain separate migrations.

### Visibility and enforcement

| Viewer | Contract | Existing enforcement |
|---|---|---|
| Public anonymous | No crew/profile roster through the current public preview | `club_members read` is `TO authenticated`, not anon, at `supabase/migrations/20260510100008_38c3c6cc-1060-4223-9939-275b12961428.sql:508-510`; `getClubPublicPreview` does not select members |
| Public authenticated | Current policy exposes membership rows to any authenticated viewer; the product may choose a narrower presentation, but it must not claim RLS is member-only | `club_members read ... FOR SELECT TO authenticated USING (true)` at `...20260510100008...sql:508-510` |
| Member | Same authenticated read, with member identity determined through `is_club_member` where an authority check is needed | `is_club_member` definition at `...20260510100008...sql:135-138`; it is a SECURITY DEFINER helper, not the current SELECT policy |
| Admin / owner | Full crew data subject to profile column grants; admin/owner management uses `is_club_admin` | `club_members admins manage` uses `is_club_admin(...) OR has_role(...,'admin')` at `...20260510100008...sql:510-512`; the owner-aware helper definition is at `20260616212848...sql:27-41` |

### Silent RLS and `trustEmpty`

Yes for the composite result, even though the current authenticated
`club_members` SELECT policy is `USING (true)`: anonymous access is excluded,
profile embeds have their own RLS/column-grant boundary, and the pending
`profiles` FK can return `PGRST200`. Use `trustEmpty: false` until the authenticated
viewer and profile projection have both been established. Never turn an embed
failure into an empty crew list.

## 6. About, rules, privacy, membership

### Exact schema fields

The club content fields are quoted from `types.ts:1236-1260`:

```ts
clubs: {
  Row: {
    description: string | null
    id: string
    is_public: boolean
    is_recruiting: boolean
    member_count: number
    name: string
    owner_id: string
    region: string | null
    slug: string
    suspended: boolean
    tags: string[]
  }
}
```

The current membership-plan fields are quoted from `types.ts:1027-1040`:

```ts
club_membership_plans: {
  Row: {
    active: boolean
    club_id: string
    created_at: string
    created_by: string | null
    currency: string
    description: string | null
    fee_cents: number
    id: string
    name: string
    period: string
    updated_at: string
  }
}
```

`recipient`, `refund_policy`, `cancellation_policy`, and `expiry_rule` are not
in this generated snapshot. They become readable contract fields only after the
owner applies M2 and regenerates `types.ts`; until then no UI may render those
claims (FR-027 / Principle X).

The current detail query reads `id, name, fee_cents, currency, period, active`,
filters `club_id` and `active = true`, at `src/lib/clubs.functions.ts:589-594`.
It does not yet read disclosure columns, because they are not present in the
snapshot.

### Server function

Use `getClubDetail({ id: string })` for authenticated club pages; its `club` and
`plans` envelope is returned at `src/lib/clubs.functions.ts:679-689`.
`getClubPublicPreview({ id: string })` serves the public `description` and
`member_count` subset at `src/lib/clubs.functions.ts:39-62`.

### Visibility and enforcement

| Viewer | Contract | Existing enforcement |
|---|---|---|
| Public anonymous | Public club description and identity; active membership plans only after M2 fields exist and the product confirms a paid door is configured | `clubs public read when listed` at `supabase/migrations/20260526194109_16c0ccf1-1ac8-49b5-8096-cf48a6aaf498.sql:32-35`; `plans_read_active_or_admin` permits active plans to anon at `supabase/migrations/20260616212848_10f2d18e-e7d8-480f-ae64-d87f683b1c0a.sql:44-47` |
| Public authenticated | Public club content and active plans | Same active-plan policy; the authenticated club read requires `getClubDetail` |
| Member | Same active plan disclosure; membership itself does not turn inactive plans into public claims | `plans_read_active_or_admin` allows `active`; `is_club_admin` is required for inactive/admin visibility |
| Admin / owner | Active and inactive plan management data, including stored M2 disclosure values after migration | `plans_read_active_or_admin` uses `active OR public.is_club_admin(club_id, auth.uid())` at `...20260616212848...sql:44-47`; the helper includes owner/admin membership at `:27-41` |

The recipient must be rendered with the stored vocabulary and policy text only:
`club`, `organizer`, or `ILWIR`. A missing nullable policy value is an honest
unavailable disclosure, not permission to invent a refund or cancellation claim.

### Silent RLS and `trustEmpty`

For the current active-plan query, active rows are intentionally readable by anon
and authenticated viewers under `plans_read_active_or_admin`, so an empty active
result can be a genuine absence of an active plan. However the composite club
read can still fail, and inactive/admin-only plan rows are RLS-filtered. The
section adapter MUST preserve errors and use `trustEmpty: false` whenever it is
rendering an authority-sensitive admin/owner view or any mixed result. Public
active-plan rendering may use `trustEmpty: true` only after the active-plan query
itself succeeds and the club is confirmed public. It MUST render no paid door when
no configured, payable plan exists.

## Explicit deferrals

- Verification: no `clubs.verified` field exists in the inspected generated schema;
  `profiles.is_verified` is a different fact. U6 remains deferred and no section
  contract is created for it.
- Club history and achievements: No club-level honours record was found. The
  inspected `achievements`/`user_achievements` sources are user-level, so U7 is
  deferred and no section contract is created for it.
- Club chat: session chat and club chat are separate products. Club chat remains
  in `specs/002-club-chat/`; no contract is added here.

## NOT DONE

This file documents contracts only. No client wiring, generated-type refresh,
live RLS probe, PostgREST embed probe, browser verification, or M2 application was
performed. Those claims remain owner- or implementation-gated.
