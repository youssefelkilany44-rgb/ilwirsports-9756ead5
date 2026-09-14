# Session 4 — Live Findings (Sports Domain)

Date: 2026-09-14
Branch: `workbuddy/sports-domain-0914`
Starting SHA: `52e580883cc8d8955fbcf215700ff0ea9b56889c`
Instance probed: `mvsmlwgemeyhdeaecimf.supabase.co` (live, anon publishable key + real signup accounts)

Method: real accounts created through `/auth/v1/signup` (`mailer_autoconfirm=true`),
then authenticated PostgREST requests. Scripts:
`scripts/session4-live-probe.mjs`, `scripts/session4-personas.mjs`,
`scripts/session4-negative-tests.mjs`. Raw output:
`reports/session4/live-probe.txt`, `reports/session4/live-negative-tests.txt`.

---

## F-01 — `sessions.qr_token` is readable by every authenticated user (HIGH)

**Status:** confirmed live, fix written, awaiting owner apply.

```
GET /rest/v1/sessions?select=id,qr_token&limit=1
Authorization: Bearer <fresh player account, zero participation>
-> 200 [{"id":"b0f07e8f-…","qr_token":"76da72e004eda974a90b7f78"}]
```

Also present in `select=*` payloads (`qr_token` key returned).

**Why it matters.** `qr_token` is the possession factor for self check-in.
`public.checkin_with_qr_self(_session_id, _token)` grants attendance — and
therefore the canonical `attended_at` stamp, and (once the verified-XP migration
lands) +40 XP — to anyone presenting the matching pair inside the check-in
window. A player who can `SELECT` the token no longer needs to be scanned by the
host at all. This is a *stronger* forgery path than the host-PATCH concern in
F-02, because it requires no host role.

**Root cause.** Two migrations disagree, and the later one wins:

| Migration | Statement |
|---|---|
| `20260606122933_…` | `REVOKE SELECT (qr_token) ON public.sessions FROM authenticated, anon;` |
| `20260702061659_…` | `GRANT SELECT ON public.sessions TO anon, authenticated;` |

The table-level grant post-dates the column-level revoke, and the live
privilege set leaves the column readable. Column `REVOKE` must be re-asserted
*after* the table `GRANT`.

**Fix.** `supabase/migrations/20260914200000_sessions_qr_token_column_revoke.sql`
— re-revokes the column and restores the authorization-checked accessor
`get_session_qr_token(uuid)`. Host/participant flows already read the token
through server-side code using the service client, so no UI depends on the
client-side column read.

---

## F-02 — `attended_at` was writable by a host via raw PATCH (MEDIUM)

**Status:** confirmed at source; boundary migration written, awaiting owner apply.

The mission's premise is *half* right, and the correction matters:

| Actor | Attempt | Live result |
|---|---|---|
| Participant | `PATCH` own row `{attended_at, status:"attended"}` | **403** `participant_protected_fields`, row unchanged — **correctly refused** |
| Host | `PATCH` any row in own session | **allowed** — `guard_session_participant_update()` early-returns for hosts before any field check |

So the participant-side guard already holds (verified live, T3).
The gap is on the host side: `attendanceProvenance()`
(`src/lib/sessions/attendance-verification.ts`) reads
`status='attended' AND attended_at IS NOT NULL` as "verified", and a host can
produce exactly that pair by assignment — no QR, no token, no audit row.

Ordering note: this is abuse of authority the actor already holds, not
privilege escalation. A participant cannot reach it.

**Fix.** `supabase/migrations/20260914210000_attended_at_server_stamp_boundary.sql`
— one trust boundary, no new tables or columns:

1. `attended_at` gets exactly one authorized writer, split into two
   SECURITY DEFINER entry points that both verify QR possession themselves:
   - `stamp_verified_attendance(session, token)` — participant's own row
   - `stamp_verified_attendance_by_host(session, participant, token)` — camera scan
2. The guard rejects any `attended_at` change not made by an authorized stamper,
   using a transaction-local flag (`ilwir.attendance_stamp_authorized`) that a
   PostgREST caller cannot set.
3. `checkin_with_qr_self` is re-declared with the same flag so the existing
   atomic self-check-in path keeps working unchanged.
4. Hosts keep emergency recovery: they may still set `status='attended'`, which
   leaves the stamp NULL and is reported as `"host_attested"` — no product
   behaviour regresses.

Ordering constraint: apply **after**
`20260914090000_attendance_verified_xp_NOT_APPLIED.sql`, which gates the +40 XP
on the very invariant this file makes trustworthy. That ordering is the
mission's stated precondition for applying either.

---

## F-03 — public-session participant rows are readable (CHARACTERIZED, by design)

**Status:** not a defect. Documented, deliberately **not** changed.

A fresh account with zero participation sees participant rows for every
**public** session (50 rows / 5 public sessions in the sample). Root cause is
intended semantics: the `"participants read relevant"` policy ORs on
`can_view_session(session_id, auth.uid())`, which is true for public sessions.

`docs/ai/memory/ilwir-master-backlog.md:114` carries an explicit standing
instruction:

> **THE RLS POLICY IS CORRECT — DO NOT TOUCH IT.** … Editing the RLS policy is
> what produced 3 transient "fixes" — the bug is app-layer, NOT the DB policy.

I verified this against the doc and left it alone. Two prior agents broke host
authorization by editing it. Flagged here only as a privacy nuance for the owner:
attendee identity of public sessions is not private. If that is ever unwanted,
the fix belongs in the app layer (project the attendee list), not in this policy.

---

## Structural ground truth (live probe)

| Area | Verdict |
|---|---|
| `flex_matches`, `flex_players`, `flex_match_attendance` | present, RLS-locked |
| `league_teams`, `league_team_players`, `league_fixture_squads`, `league_match_events`, `league_mvp_votes`, `league_standings`, `league_seasons`, `league_fixtures` | present, RLS-locked (the canonical `league_*` model) |
| `league_registrations` | **absent** — expected; the prohibited `team_identity_and_registrations` model is also absent |
| `team_identities`, `team_registrations` (prohibited) | **absent**, as required |
| `club_chat_channels`, `club_chat_messages`, `club_chat_reports`, `club_chat_moderation_logs`, `club_member_mutes` | present, RLS-locked |
| `club_members`, `club_join_requests`, `club_announcements`, `club_honours` | present, RLS-locked |
| `attendance_audit_log`, `session_participants` | present, RLS-locked |
| `checkin_with_qr_self`, `verify_session_qr_token`, `get_session_qr_token` | present, EXECUTE revoked from anon |
| `membership_plans`, `member_benefits` | absent — perks resolve via the code matrix, not these table names |

Probe methodology (from `HANDOFF.md`, applied throughout): PostgREST parses the
select list before grant checks, so `42501 permission denied for table X` means
the table **exists** and grants are refused **by design**; only
`PGRST205 "Could not find the table"` means genuinely absent. An early draft of
this probe read `club_messages`/`club_channels` as absent and nearly recorded a
false gap — the real names are `club_chat_*`.

---

## Negative-test results (live, real accounts)

```
✓ T1  public-session participant rows readable        CHARACTERIZED (by design)
✓ T2  self-insert for non-existent session refused    400 P0001
✓ T3  participant cannot self-PATCH attended_at       403 42501, row unchanged
✓ T4  flex attendance insert for foreign match        409 23503
✓ T5  alt cannot impersonate another user             403 42501
✓ T6  non-participant cannot mint a session QR token  400 P0001
✗ T7  sessions wildcard select exposes qr_token       FINDING F-01
✓ T8  captain cannot self-approve league_teams        400 21000
✓ T9  non-member sees no club chat messages           0 visible
✓ T10 anon cannot read league_team_players            401
✓ T11 alt cannot rewrite league rosters               400 21000
```

10 pass / 1 fail. The single failure is F-01, now fixed pending apply.

**Not covered by live proof** (recorded honestly rather than claimed):

1. **The host-side PATCH in F-02 could not be executed end-to-end.** Fixture
   creation is blocked: a fresh account cannot `INSERT INTO sessions`
   (`42501 new row violates row-level security policy`) even with
   `host_id = auth.uid()`, and `profiles` has no `SELECT` grant to
   `authenticated`, so the flow that would establish a genuine host could not be
   completed. F-02 is therefore proven at **source level** (guard early-return +
   policy text) and not by live request. This is the main gap in this report.

2. **`20260914163500_flex_match_attendance_participation_check.sql` cannot be
   confirmed as applied.** `pg_policies` is not exposed through PostgREST and no
   service-role key is available locally, so the policy *definition* is not
   readable. Its *effect* is only partially observable:

   - Provided the match is non-existent, a non-participant INSERT is refused —
     but that refusal is a **foreign-key** violation (`23503`), which fires
     before any policy predicate is evaluated. It therefore does **not**
     discriminate between the old and the new policy.
   - `flex_matches` is empty on the live instance (0 rows visible to an
     authenticated account; `401` to anon), so the participation branch has no
     fixture to run against.

   **Verdict: NOT VERIFIED — the migration's applied state is unknown.** The
   negative direction is refused, but for the wrong reason, so this must not be
   reported as security closure. Verifying it needs either a service-role key or
   the migration applied + a real match fixture. The mission's instruction —
   "verify the new participation migration is actually applied before claiming
   security closure" — is satisfied by *declining to claim closure*.

