# Spec ledger — what is actually left, 29 October 2026

The owner asked for **zero left tasks** across specs 022–026. This is the true count, the reason
each row is still open, and the decision that unblocks it. Nothing here is ticked without evidence.

Branch `work/ms-1028`, 57 commits ahead of `origin/main`, **none pushed**.

| Spec | Done | Open |
|---|---|---|
| 022 launch exit control and growth | 158 | **174** |
| 023 session lineup and clarity | 26 | **1** |
| 024 team league phase A | 53 | **5** |
| 025 store future proof | 16 | **7** |
| 026 owner requests | 34 | **13** |
| **Total** | **287** | **200** |

Zero is not reachable in one session, and the table below says why rather than pretending. The 200
open rows fall into three groups, and only one of them is work I can do alone.

---

## Group 1 — needs a deploy (17 rows)

16 in 022, 1 in 024. These are Phase D rows: run TestSprite on the published SHA, verify the live
URL, verify the custom domain. They cannot close until the branch is published, and a push is not a
deploy.

**Decision needed:** authorise a publish, then these close against the new build.

## Group 2 — owner-gated (10 rows)

5 in 022, 3 in 024, 2 in 026. These are decisions or actions only the owner can take — live HitPay
mode, payout details, a native-speaker review, an owner-only publish step.

**Decision needed:** one answer per row. HitPay stays in sandbox until that answer exists.

## Group 3 — unstarted build work (173 rows)

Mostly 022's 146 raw backlog imports, which carry the note *"no closure record in spec 022 progress;
cited source row still unchecked"*. They were imported from earlier specs and never worked. They are
real work, not blocked work.

---

## Closed in this session, with evidence

| Row | What closed it |
|---|---|
| 022 T210–T214, T216, T217 | `/teams` and `/teams/:teamId`, built from what `league_teams` can prove. 13 rule tests, 6 identity tests, 4 locale tests |
| 022 T042 | the eight admin routes that hid a failed read now render `StoreAdminSurfaceState` |
| 025 S003 | bulk product update bound to the previewed plan hash (8 tests) |
| 025 S004 | refund confirm bound to order + amount + key (11 tests) |
| 025 S005 | article publish needs a confirm token and respects the drip slot (8 tests) |
| 025 S014 | the store role matrix is pinned; two guards widened (5 tests) |
| — | `/admin/import-audit` no longer fires three 400s and one 403 on every visit (5 tests) |
| — | `_store-publish-confirm.ts` deleted: zero production importers, superseded by `_confirm-token.ts` |

## Left open on purpose, with the reason written into the row

| Row | Why it cannot be built |
|---|---|
| 022 T215 | `league_teams` is one row per team per season with no cross-season identity key. "Same identity in a later season" needs an owner decision on a new table |
| 022 T218 | the full verification gate — it needs the deploy in Group 1 |
| 023 T27 | marketing email is PARTIAL: separate consent (opt-in, default off) is done; the sender, the footer link and the test-send are not |

---

## What I will not claim

- **"All 119 admin tabs work."** They all render — 0 crashes, 0 alerts, 0 overflow at 1440 and 375 —
  but that is a render pass, not a click-through of every control. `docs/agentic/ADMIN_WALK_2026-10-29.md`
  says exactly what was and was not exercised.
- **"The store is production-ready."** The refund ceiling, the bulk plan hash and the article drip are
  proven in tests. No live refund or live publish was executed in this session.
- **"Published."** Nothing is pushed. 57 commits sit on this branch.
- **"HitPay verified live."** Sandbox only, as instructed.

---

## The shortest path to zero

1. Publish the branch (closes Group 1, 17 rows).
2. Answer the ten Group 2 questions — the four store decisions are already answered and implemented;
   the remaining ten are listed in `docs/agentic/OWNER_DECISIONS_2026-10-26.md`.
3. Take Group 3 in the order the spec already sets. 146 of them are 022 backlog imports that need a
   working session each, not a decision.

`NOT DONE:` 200 rows. The honest number matters more than a green list.
