# 004 Clarify — ILWIR Experience Expansion

**Feature**: `specs/004-ilwir-experience-expansion/`
**Session**: 2026-09-02
**Status**: questions raised; answers marked PROPOSED are the coordinator's
recommendation and are **not** owner-approved until the owner confirms.

Ambiguity scan across the taxonomy. Only categories that are Partial or Missing
appear. Everything else was already Clear in `spec.md` §6b/§6c or in
`scoring-audit.md`.

## Coverage scan

| Category | Status | Note |
|---|---|---|
| Functional scope | Clear | FR-E01…FR-E71 + FR-E72…FR-E75 |
| Domain / data model | **Partial** | Q1, Q2 — the honours ledger's relationship to already-minted Reward Points |
| Interaction / UX flow | **Partial** | Q3 — what a player sees when Honours is corrected |
| Non-functional | Clear | — |
| Integration | Clear | — |
| Edge cases | **Partial** | Q4 — money-path failure surfacing |
| Constraints / tradeoffs | Clear | four-score taxonomy is binding |
| Terminology | Clear | Flex League rename complete and guarded by test |
| Completion signals | **Missing** | Q5 — tasks.md was never used as a ledger |

---

## Q1 — Reward Points already minted from Honours: claw back, or accept?

**Why it matters**: this is real store currency that real players may already
have spent. It is the only question in 004 that touches money, and Phase 4's
CRITICAL trigger fix (T041) is blocked behind it.

**The situation, with evidence.** `award_xp` inserts a row into `xp_events` with
`reason = 'flex_honours'`
(`20260824160000_flex_match_deuce_and_verify.sql:60,153-172`). The trigger
`trg_xp_to_reward_points`
(`20260512203234_...sql:86-105`) fires `AFTER INSERT ON public.xp_events` **with
no reason filter**, and mints `GREATEST(1, (NEW.amount * 10) / 100)` Reward
Points. So every Flex Honours award has also been quietly minting store currency
since that trigger shipped.

Agent 2's trace adds a second path: the boost trigger writes a *companion*
`boost_bonus` row for a `flex_honours` award, and that companion row mints its
own Reward Points on top.

| Option | What happens | Cost |
|---|---|---|
| **A — Accept and stop** (PROPOSED) | Leave every Reward Point already minted. Fix the trigger to exclude `flex_honours` from today forward. Record the historical mint as known and accepted. | No player loses a balance they may have spent. The ledger has a documented discontinuity. |
| B — Claw back | Compute the historical mint and debit it | Debits players for a bug they did not cause; some balances are already spent, so some go negative or need special-casing. |
| C — Freeze and audit first | Stop the mint now, decide later | Defers the decision but unblocks T041 immediately. |

**PROPOSED: A.** Never debit a player for our defect. The taxonomy is restored
going forward, which is what the principle requires; retroactive correction
would create a worse harm than the one it fixes. If the owner wants the
historical figure quantified before deciding, that is option C and needs one
read-only query.

**Owner decision required. T041 stays blocked until this is answered.**

## Q2 — Does the `GREATEST(1, …)` floor stay?

**Why it matters**: it silently converts any XP award under 10 points into at
least 1 Reward Point, so tiny engagement events mint currency at a much higher
effective rate than the intended 10%.

`_pts := GREATEST(1, (NEW.amount * 10) / 100)` — a 1-point XP award mints 1
Reward Point, a rate of 100% rather than 10%.

**PROPOSED**: keep the floor for genuine engagement XP (it is a deliberate
"never award zero" kindness) but it becomes irrelevant for Honours once Q1's fix
excludes `flex_honours`. Confirm rather than change — this is pre-existing
behaviour outside 004's scope, and changing it would alter store economics for
every player.

## Q3 — When a result is corrected, what does the player see?

**Why it matters**: Agent 2 resolved the *mechanism* (T135) — a reversal row and
a correction row in `honours_ledger`, XP never touched. What is unresolved is
whether the player is **told**.

A silent standings change is indistinguishable from a bug from the player's
side, and Principle V is about not presenting things that mislead.

| Option | Behaviour |
|---|---|
| **A — Notify the affected players** (PROPOSED) | Both players in the corrected match get a notification naming the match, the old and new result, and the Honours delta |
| B — Show in history only | The correction is visible if the player opens match history |
| C — Silent | Standings just change |

**PROPOSED: A**, degrading to B if the notification infrastructure is not
reachable from the correction path. Never C.

## Q4 — Should a failed money-path write be visible to the player, the host, or staff?

**Why it matters**: FR-E72 (raised by the flow audit) fixes
`host-ops.functions.ts:755` so a failed refund-status write stops reporting
success. But "stop lying about it" is not the same as "somebody finds out".

Today the append-only `payment_refund_events` row is written *before* the status
transition, so a failure leaves an audit row saying a refund was requested while
the payment never enters the settlement funnel.

**PROPOSED**: the host sees an explicit failure (the operation fails rather than
returning `ok:true`), **and** the mismatch becomes detectable by staff — any
`payment_refund_events` row whose payment is not in `refund_requested` is a
reconciliation exception. A money path needs both the immediate error and the
standing check, because the immediate error can be missed.

## Q5 — How is task completion recorded?

**Why it matters**: `tasks.md` for 001 reports 0 of 122 complete and 004 reports
0 of 104, while substantial work in both has actually shipped. The checkboxes
were never ticked. Progress currently lives only in commit messages and agent
reports, which is why "are all 122 done?" could not be answered from the repo.

**PROPOSED**: the task checkbox is the ledger. Whoever completes a task ticks
its box **in the same commit** that does the work, and the completion report
quotes the resulting count. A task is not done because an agent said so; it is
done when its box is ticked and its verification command was run. This is a
process fix, not a code change, and it costs nothing.

---

## Answers recorded (to be appended to spec.md §Clarifications once confirmed)

- Q1 → *pending owner*
- Q2 → *pending owner*
- Q3 → PROPOSED A
- Q4 → PROPOSED both
- Q5 → PROPOSED checkbox-as-ledger

## Deferred, with reason

- **U6 club verification** and **U7 club history** — deferred in `spec.md` §6;
  neither blocks any unblocked phase.
- **S-Q8** (hide `flex_honours` from XP activity feeds) — depends on Q1. If Q1 is
  A, the feed keeps historical rows and only new awards stop appearing.
