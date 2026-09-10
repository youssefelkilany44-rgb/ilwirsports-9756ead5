# Wave 5 — Canonical convergence, recovery, and release candidate

## Phase 0 state (verified now, not assumed)

- Local HEAD = `f2daf2982a21b3748af2a084f6a33a6669076d7c`
- `origin/main` = the same SHA — in sync
- Working tree clean; single worktree at `/dev-server`; no stashes (stash is blocked in this environment)
- Recent history contains the Wave 3/4 work (`7088ce5` refund race, `f5794c8` double-refund & kick gaps, `43c0e51` four security findings, `f2daf29` chat auth & UI)
- 100+ `lovable-backup-main-*` remote branches exist — these are the archaeology surface
- `docs/ai/FINAL_CONVERGENCE_LEDGER.md` exists with waves 1–3 logged

Nothing is at risk. No force-push, no rebase, no history rewrite in this run.

## Honest scoping

The request covers 26 sections spanning every domain of the product. A single run cannot truthfully prove all of them, and claiming otherwise would be the exact failure mode the project rules forbid. This wave therefore does the work in a strict order, and whatever is not reached is reported as untouched rather than green.

Order: **recover before building → fix what the user can see today → close the release gate**.

## Phase 1 — Git archaeology (P0, read-only first)

Compare HEAD against every remote backup branch and every unmerged commit, using `git cherry` and patch-id equivalence rather than commit messages, so a fix that landed under a different message is not counted as missing.

For each candidate change, classify: PRESENT_IN_HEAD / SUPERSEDED_BY_BETTER_FIX / VALID_AND_MISSING / STALE_OR_UNSAFE / DUPLICATE / UNKNOWN.

Behaviour probes (search by code shape, not message) for the named historical areas: unread badge duplication and single unread source, bottom navigation, floating Ask ILWIR safe area, session create sheet overlap, onboarding 42501, admin sign-out, LegalConsentGate, club-chat route and RLS, kicked rejoin, waitlist promotion, PDP mobile CTA, Home compete overflow, `/signup`, realtime channel proliferation, FCM, HitPay, membership idempotency, refund concurrency.

Only VALID_AND_MISSING items get integrated, by the smallest mechanism available (cherry-pick if clean, hand-applied equivalent if the surrounding code has moved on). Older logic never overwrites newer correct logic.

Output: a recovery table written into the ledger, with proof per row.

## Phase 2 — Visible defects in the current Preview

1. **Homepage empty/skeleton blocks.** Reproduce in the running preview, capture console and network, and determine which of the six causes applies (loading skeleton, failed fetch, CSS, colour, failed component, stale preview). Fix the root cause. A finished homepage must never look half-loaded.
2. **Map / discovery experience.** Measure at 320 / 360 / 375 / 390 / 430: control clipping over the map, horizontal overflow, safe areas, drawer height, gesture access, and the location-denied / no-results / key-failure fallbacks. Fix layout defects only — no map provider swap in this wave.
3. **Chat unread truth.** Prove, with runtime evidence, whether more than one unread source or more than one realtime subscription exists today. Converge to one source and one subscription only if the evidence shows duplication.

## Phase 3 — Regression wall around already-verified fixes

Before and after every batch, re-run the focused suites protecting: refund compare-and-set plus actor audit, kicked participant cannot clear their own kick, atomic waitlist promotion, signed-action consumption store, club chat as an authenticated member DB actor with no email/phone exposure, the six branded auth emails, and the `/chats` 44px targets at 320/390. Any regression here stops the wave.

## Phase 4 — Release gate and candidate

Typecheck, build, focused tests, security linter delta, and browser verification of the primary routes at mobile widths. Then commit in coherent batches and push to canonical main after a fetch and an ancestry check. Report both the commit SHA and the verified remote SHA — never "changes are saved".

Publishing stays your click. I will prepare the candidate and report the gate.

## Explicitly not attempted this wave, and why

- **HitPay sandbox proof** — needs sandbox credentials this environment does not hold. Code status and the exact owner action will be reported separately from any "proven" claim.
- **Email delivery proof** — blocked on DNS verification for `updates.ilwirsports.app`. Templates can be proven; delivery cannot.
- **Device push behaviour** — needs a physical device.
- **Full screen-by-screen passes of Flex, Team League, Tournaments, Store, Membership, Admin** — these are five separate product passes. This wave audits them read-only through subagents and records classified findings in the ledger; implementation for anything found is queued for the next wave rather than half-done here.
- **Specs 001–011 reconciliation of 292 unchecked rows** — classification only, driven by evidence; no checkbox is ticked without proof.

## Technical notes

- Subagents A–E run read-only in parallel (archaeology; money/store/HitPay/membership; sessions/clubs/chat/realtime; competition/admin/FCM/email; specs/mobile/performance/security). The root agent makes every edit.
- No production SQL is applied without disclosing it explicitly; owner-gated migrations stay staged.
- The stale `20260905020150_tighten_league_roster_rls.sql` and the superseded kicked-rejoin migration are not replayed — already proven live.
- Design identity stays obsidian / emerald / restrained metallic gold; no redesigns, no new component systems.
