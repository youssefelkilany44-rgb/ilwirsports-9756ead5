# Research: Club Page Rebuild

Phase 0. Resolves every unknown carried by `spec.md` §12 and the two architecture choices the
plan had to make. Each entry is grounded in code that exists in `main` at `09a65b33b`.

---

## R1 — Error taxonomy: reuse, don't invent

**Decision:** reuse `isMissingRelation` (`src/lib/clubs.functions.ts:26`) as the sole splitter
between "this migration has not shipped yet" and "this read was rejected".

**Rationale:** it already draws exactly the line FR-018/FR-019 and §2.1 need, and it is already
tested by `src/test/club-unshipped-migration-reads.test.ts`:

| Postgres code | Meaning | `isMissingRelation` | Section state |
|---|---|---|---|
| `42P01` | relation does not exist | `true` | not available yet |
| `42703` | column does not exist | `true` | not available yet |
| `42501` | permission denied | **`false`** | couldn't load |
| `23505`, network, unknown | something else | `false` | couldn't load |

The helper's own test file states the principle this feature generalises: *"To a visitor, a club
with no sponsors and a club whose sponsor table has not shipped are the same thing. Reads
degrade; writes must still fail loudly."* The rebuild extends the same treatment from two reads
(`listClubSocialLinks`, `listClubSponsorBoard`) to all nine.

**Alternatives considered:** a new error-classification module (rejected — duplicates a tested
helper, and two taxonomies drift); treating every error as "couldn't load" (rejected — a
brand-new club before a migration would look broken, and the `league_teams.club_id` window in
§2.1 is precisely this case).

---

## R2 — Where authority is computed

**Decision:** a pure `clubAuthority()` helper in a new `src/lib/club-authority.ts`, called
once, with the route deriving every gate from its single result.

**Rationale:** the current code computes authority inline at three places —
`clubs.functions.ts:608` (`meRole: myMember?.role ?? null`) and `clubs.$clubId.tsx:261` and
`:335`, each re-deriving `role === "owner" || role === "admin"`. That is the shape Principle II
already forbids for pricing, for the same reason: three code paths, three chances to diverge.
One helper also makes the "indeterminate" state of FR-003 expressible at all — it has nowhere
to live in a boolean `isAdmin`.

**Alternatives considered:** adding an `owner_id` check inline at each site (rejected —
multiplies the paths this feature is meant to collapse); resolving authority in a route loader
guard (rejected — the indeterminate case must still render a page, not redirect).

---

## R3 — Reduced roster: read less, don't hide more

**Decision:** the non-member roster is a narrower query, not a filtered result.

**Rationale:** Principle III — the roster joins `profiles`, and a select naming a revoked
column makes Postgres reject the entire query, taking the section down rather than trimming
it. Fetching the full list and hiding it client-side would also ship member identities to a
viewer who must not have them, over the wire, where anyone can read them. FR-011b encodes
this. `src/test/profiles-column-grants.test.ts` is the existing guard.

**Alternatives considered:** client-side filtering (rejected — leaks identities and fails the
principle); a dedicated RPC (rejected for now — no schema change is needed, and this feature
already carries one owner-gated migration).

---

## R4 — Route decomposition is in scope

**Decision:** split `ClubDetailPage` into one component per section as part of Phase 3.

**Rationale:** `src/routes/clubs.$clubId.tsx` is 1026 lines with a single 840-line component
(166–1006), already past the house limits (files <800, functions <50). FR-020 requires one
failed section to leave the others rendered; in a single function that is a discipline every
future edit must remember, and in per-section components it is structural. The screen being
hard to read is the same problem as the screen being hard to change.

**Alternatives considered:** extend the existing function and defer the split (rejected — the
spec adds a dashboard, a Teams group, three roster states and a failure state; deferring
guarantees the file crosses 1300 lines with the exact confusion the feature exists to remove).

---

## R5 — `league_teams.club_id` mirrors `flex_players.club_id`

**Decision:** copy the Flex precedent wholesale — nullable column, claimed at registration,
constrained to a community club the actor belongs to.

**Rationale:** `listRepresentableClubs` (`src/lib/flex-leagues.functions.ts:252`) already
implements the membership rule this feature needs, including the directory-hub exclusion, and
carries the user-facing message for the failure case (`FLEX_CLUB_NOT_MEMBER_MESSAGE`). A team
claim that behaved differently from a player claim would be a second model of the same idea.

**Alternatives considered:** deriving club from the captain's current memberships at read time
(rejected — a captain leaving a club would silently rewrite history for a completed season).

---

## R6–R10 — the five defaults from spec §12

Each is confirmed rather than assumed. None blocks Phases 1–2.

| # | Question | Default confirmed | Why |
|---|---|---|---|
| R6 | Private clubs (`is_public = false`) | No restriction beyond RLS | RLS is already the boundary (Principle III). Adding a second, UI-level rule creates a place for the two to disagree. |
| R7 | Which `league_teams.status` values surface | Show `confirmed`; label others with their status | Hiding a pending team is the FR-019 failure in miniature — absence that means something. |
| R8 | Team club-claim mutability | Set at registration, immutable for that season; a club may field several teams | Matches R5. A mutable claim would retroactively change a finished season's records. |
| R9 | List lengths | Mirror existing limits — 20 rows, 10 sessions | Already the shape of `getClubDetail`; a new limit would be an invention. |
| R10 | Loading state | Per-section | Follows from FR-020: if failure is per-section, loading must be too, or the page flickers as one block. |

---

## Out of scope, confirmed

The three routes rendering a club were checked. `/club/{slug}` and `/{locale}/club/{slug}` are
public SEO pages built on `getPublicClub` (`src/lib/seo-public.functions.ts`) with
`PublicClubPage`, and they redirect into `/clubs/{id}` when a club is not public. They share no
read path with this feature and are untouched.
