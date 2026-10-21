# D0 — Scatter triage (spec 021, Phase D)

Date: 2026-10-20. Method: **file-content comparison** against `fix/017-launch-blockers` (history is
single-rooted here, so branch ancestry is meaningless; every verdict below was confirmed by
`git cat-file -e` existence probes on both refs, not by log order). Verdicts: **LANDED /
SUPERSEDED / PORT**, one-line reason each; PORTs carry the ported commit.

## 1. The five in-flight lane worktrees (§0a of PHASE_D_PROMPT.md)

| Worktree (branch) | Verdict | Proof |
| --- | --- | --- |
| `phase-d-d0-scatter-d3d96b` (`phase-d/d0-scatter`) | **LANDED** | 17 characterization suites + `supabase/verify/security-definer-sweep.sql` ported and merged; 3 suites held out with dispositions below |
| `phase-d-d2d3-store-3824e9` (`phase-d/d2-d3-store`) | **LANDED** | `admin-get-channel-feed-status.ts` → `/api/public/store-feed/*` (404 proven live), `itemGroupId` split in diagnose + feed-diff, preorder availability; G5 baseline merged at `evidence/phase-d/errors-baseline.json` (40 rows / 493 occurrences) |
| `phase-d-d5d7-sessions-8dd603` (`phase-d/d1-d5-d6-d7`) | **LANDED** | season-close readiness reads `flex_matches` / `flex_match_results`; live fixture `join_session.live-2026-10-20.sql` in |
| `phase-d-d9-mcp-perf-a5a015` (`phase-d/d8-d9-d11`) | **LANDED** | `_protocol-errors.ts` + `wrapTool` normalisation rewrite SDK schema errors to `[code] message — hint`; AUTO-GENERATED banner removal reviewed and accepted (the banner itself documents removing it as the ownership path) |
| `phase-d-d4d10-admin-sec-0c57d8` (`phase-d/d4-d10-admin-security`) | **OPEN** | empty at capture; all of D4 + D10 remains — untouched by D0 |

## 2. The historical scatter rows (§3 D0 table)

| Worktree / branch | Verdict | Reason |
| --- | --- | --- |
| `wt-ver-021` (`ver/021-characterization`) | **LANDED** | the 12 `021-ver-*` suites + 5 more ported in `2684401e3` (merged `6bbb8eb45`); 3 suites held out, see §3 |
| `wt-adm-021` (`adm/021-journey`) | **SUPERSEDED** | branch holds **zero** files that `fix/017-launch-blockers` lacks (probed); main carries the T073 journey implementation with `JOURNEY_USER_COLUMN` adapters this branch's draft lacked |
| `wt-com-021` (`com/021-buyer-states`) | **SUPERSEDED** | the four `store-buyer-*` tests exist on main and **not** on the branch — main's Phase B versions are the newer generation |
| `wt-ops-021` (`ops/021-exact-aggregates`) | **SUPERSEDED** | same tree as the two rows above; nothing on it that main lacks |
| `workspace-move-recovery` row | **LANDED** | `GrowthAtlas.tsx` and `admin-operations-registry.ts` are on main; the security-definer sweep SQL was ported in the D0 port; the one GrowthAtlas suite that could not land is dispositioned in §3 |
| `release-refunds-0915` (`53578f52b`) | **SUPERSEDED** (money, reviewed carefully) | `refund/reconcile.ts`, `refund-order.ts`, `rail.ts` and all 7 refund tests are on main. Main's `reconcile.ts` is a strict improvement: newer column set (`provider` / `provider_ref`), settled-status filter (failed/pending attempts are not captures), recency+id tiebreaker per order, `processing` handled, overcapture flagged even when the payment already flipped. `refund-order.ts` is a +127/−40 refactor (inline `has_role` replaced); `rail.ts` identical |
| `release-final-2026-09-20` (`release/final-store-hitpay-…`) | **SUPERSEDED** | only two files on the branch are absent from main: `ask-ilwir/registry.ts` (renamed `registry.server.ts` on main) and `publish-product-with-confirmation.ts` (superseded by the preview/confirm tool on main) |
| `release-notifications-0915` | **SUPERSEDED** | main carries the file at `src/hooks/use-unread-notifications.ts` and its newer hook family (`use-chats-unread-total`, chat-unread snapshot migration `20260926130000`) |
| `phase-c-0929` BoostBanner/BoostDetailsCard WIP | **LANDED** | finished in `29e057a79`: per-account boost query key, error state instead of silent "no boost", user-initiated retry, missing i18n keys (they already existed in `RELEASE_021_ROWS` — the duplicate I added first was removed), and the stale `db-load-client-polling` pin replaced with the real invariant (no forced focus refetch; every `refetch()` is the user's retry click) |

## 3. Held-out suites from the D0 port (real gaps, not bad tests)

1. **`admin-guide-clauses`** — 11 `host-session-*` entries claim `full_guide` in the admin guide but
   carry no `freshnessModel` / `emptyMeaning` / `warningMeaning` clause. A real data gap; the clauses
   were not invented to make the suite pass. Owner decision needed: fill the clauses, or downgrade
   those entries to `stub`.
2. **`growth-atlas-unmapped-location`** — asserts a "Location not available" label that does not
   exist in main's `GrowthAtlas`. The feature lives in an unmerged worktree. Re-run once the
   GrowthAtlas work lands, or keep it as a pin for that worktree.
3. **`cuj-journey-list`** — reads `specs/007-launch-readiness-programme/cuj.md`, which does not exist
   (only 4 of the 8 `evidence/cuj-*.md` files do). The spec's CUJ inventory was never written; the
   suite stays out until the source list exists.

## 4. What D0 changed for the lanes

Nothing under test changed shape: every fix the scatter branches carried is already on
`fix/017-launch-blockers`. The D1–D13 lanes test the merged tree as it stands.
