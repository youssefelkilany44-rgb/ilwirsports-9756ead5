# Flow audit — 004 Phase 10 (US8)

**Run**: 2026-09-01 · **Method**: read-only source audit + live read-only PostgREST
probes using the anon key. No writes, no migrations, no service-role key.

**Classification**: VERIFIED / PARTIAL / BROKEN / MISSING / UNVERIFIED.
Per T130-T141: *a defect found becomes its own new requirement — it is not fixed
inline.* Nothing in this file was changed in `src/`.

## Scorecard

| Task | Area | Verdict |
|---|---|---|
| T130 | Waitlists | **VERIFIED** |
| T133 | Session payment, receipt, refund | **PARTIAL** — one unchecked write on the money path |
| T135 | Score correction and disputes | **PARTIAL** — admin surface exists, player-side unaudited |
| T137 | Referral and invite | **VERIFIED** |
| T139 | Privacy, blocking, reporting, export | **VERIFIED** (surface reachability) |
| T140 | Notification preferences and quiet hours | **VERIFIED CORRECT** — KL, not UTC |
| T131, T132, T134, T136, T138, T141 | — | **NOT RUN** |

**Six of twelve run.** The remaining six are not classified here rather than
being given a guessed verdict.

---

## T140 — Quiet hours: VERIFIED CORRECT (and two near-misses recorded)

`src/lib/quiet-hours.ts` is timezone-correct. `QUIET_HOURS_TZ =
"Asia/Kuala_Lumpur"`; `minutesOfDayInTz()` (`:16`) resolves wall-clock minutes
through `Intl.DateTimeFormat` with an explicit `timeZone`; `isInQuietHours()`
(`:40`) handles windows that wrap midnight. Its header documents the exact bug
that was fixed: comparing a UTC "now" to a KL-local window inverted the feature,
letting night emails through and suppressing daytime ones.

**Two things that look like defects and are not.** Both were checked rather than
reported:

1. **A second `isInQuietHours` exists** — `src/lib/eta-math.ts:81`, taking a bare
   `hour` number and reading `new Date().getHours()` at `:126`. That is
   host-local time, which would be a defect server-side. It is not: it governs a
   client-rendered toast, where host time *is* the user's local time. Its only
   server-side importer, `src/lib/locked-motivation.functions.ts:4`, imports
   `estimateEta` alone — not the quiet-hours path.
2. **`getUTCDay()` in `profile.functions.ts:33,303`,
   `profile-full.functions.ts:41,151`, `leaderboards.functions.ts:318`** — these
   are internally consistent week-boundary math, deliberately UTC on both write
   and read. Do not "fix" them.

> **New requirement candidate (low)**: two exported functions named
> `isInQuietHours` with different signatures and different correctness domains is
> a naming hazard. Rename the `eta-math` one to `isInClientQuietHours`, or move
> it behind `evaluateToast`. No behaviour change.

**UNVERIFIED, carried forward**: `getTimeBand()`
(`src/lib/recommendation-text.ts:14-19`) buckets morning/afternoon/evening from
`d.getHours()`. It is imported by `src/routes/_tabs.index.tsx:54`, a route that
server-renders. If it evaluates during SSR, the server (UTC) and the browser
(UTC+8) disagree for most of the day, producing a wrong first paint and a
hydration mismatch. The route returns `HomeSkeleton` while auth is resolving
(`:587`), which *may* mean the band never renders server-side. **Deciding this
needs a runtime check, not a reading** — it is recorded, not claimed.

## T133 — Payment, receipt, refund: PARTIAL

The manual host refund in `src/lib/host-ops.functions.ts:695-758` is well
designed. It separates *requesting* a refund from *settling* one — the host can
only request; the admin funnel is "the only settlement authority" and the code
explicitly refuses to self-settle (`:755`). It guards state (`:732` — only
`approved` payments), it is idempotent (`:737-743` — a second call returns
`alreadyIssued: true` rather than double-writing), and it records an append-only
`payment_refund_events` row before mutating anything.

**The defect**: the status transition that actually routes the refund into the
settlement funnel discards its error.

```
// src/lib/host-ops.functions.ts:755-759
await supabase
  .from("participant_payments")
  .update({ status: "refund_requested", refund_reason: data.reason })
  .eq("id", pay.id);
```

Every other database call in this same function captures and throws on its error
— `payErr` at `:730`, `evErr` at `:753`. This one does not. If it fails for any
reason (an RLS denial, a constraint, a transient error), the function still
returns `{ok: true}`. The audit trail then says a refund was requested while the
payment never entered the funnel: **the player is not refunded, the host is told
it worked, and nothing surfaces the failure.** Principle V.

Two things checked before filing this, both of which came back clean, so the
finding is *latent risk*, not an active outage:

- `status` and `refund_reason` both exist on `participant_payments`
  (`types.ts:4746,4750`; live probe returns `42501` = exists, RLS denies — not
  `42703`).
- `status` is `payment_review_status`, **not** `payment_status`. That enum does
  contain `refund_requested` (`types.ts:12130-12136`), so the write is valid
  today. *(The similarly-named `payment_status` enum does **not** contain it —
  writing against the wrong one would fail.)*

> **New requirement (HIGH) — FR-E72**: the `participant_payments` status
> transition in `issueManualRefund` must capture its error and fail the operation
> when the update does not land, so a refund request cannot be reported as
> successful while the payment stays outside the settlement funnel. A money-path
> write must never be fire-and-forget.

## T130 — Waitlists: VERIFIED

Promotion is atomic and server-side. `cancelParticipation`
(`src/lib/sessions.functions.ts:429-500`) documents that it replaces an earlier
client-side pattern which could block the waitlist when capacity opened, and
promotes through the `promote_next_waitlist_player` RPC (`:475`) so two
concurrent cancellations cannot promote the same waitlister twice. Promotion is
attempted only when a real seat was vacated (`:463`), a failure is logged rather
than swallowed silently (`:485`), and a `waitlist_promoted` notification is
raised (`:496`). Capacity counting includes `joined`, `attended`, and `waitlist`
(`:390`).

The same RPC is reused by the refund path (`host-ops.functions.ts:770`), which
tolerates a missing RPC by code (`PGRST202`, `42883`, `42704`) rather than
failing the refund — a deliberate and correct degradation.

## T137 — Referral and invite: VERIFIED

All three routes exist and are reachable, satisfying Principle IX:
`src/routes/invite.$code.tsx`, `join.$slug.tsx`, `ref.$handle.tsx`. Each is
referenced from application code by its typed path (`/invite/$code`,
`/join/$slug`, `/ref/$handle`), and OG/preview metadata points at the canonical
`/invite/` form. No orphaned or unrouted link surface found.

## T139 — Privacy, blocking, reporting, export: VERIFIED (reachability)

The surface is genuinely present, not stubbed: `settings.privacy.tsx` plus
dedicated `blocked`, `invites`, `online`, `reputation`, and `visibility`
sub-routes; `settings.data.export.tsx` and `settings.data.delete.tsx`;
`my-reports.tsx` for the player side and `admin.reports.tsx` for triage. The
schema backs it — `report_status` (`open | reviewing | resolved | dismissed`) and
`report_target_type` are real enums.

**Scope limit**: this verifies the surfaces exist and route. It does **not**
verify that blocking is enforced in queries, that export returns complete data,
or that deletion actually purges. Those need signed-in runtime checks and are
**UNVERIFIED**.

## T135 — Score correction and disputes: PARTIAL

An admin adjudication surface exists (`src/routes/admin.flex-disputes.$matchId.tsx`)
with server support in `flex-leagues.functions.ts` and
`admin-competitions-hub.functions.ts`. The player-side raise-a-dispute journey,
the notification to the counterparty, and what happens to Honours Points when a
result is corrected were **not audited** — the last of these matters most,
because a corrected result must adjust Honours without touching XP (spec §3
taxonomy).

> **Follow-up required**: audit result-correction against the four-score
> taxonomy before 004 Phase 6 (season close) is implemented.

---

## Not run

T131 no-show handling · T132 recurring sessions · T134 tournament seeding and
brackets · T136 withdrawals and replacements · T138 trending and recommendations
· T141 (per tasks.md).

## UNVERIFIED count

**3** carried forward: the SSR time-band question (T140), privacy *enforcement*
as opposed to reachability (T139), and the player-side dispute journey (T135).
