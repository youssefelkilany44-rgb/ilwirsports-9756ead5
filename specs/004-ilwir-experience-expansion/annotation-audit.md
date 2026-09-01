# Annotation Audit — 18 browser annotations mapped to spec and requirement

**Contract**: ILWIR-A3-20260904 · **Author**: Luna (audit, not code)

## Derivation rule (read this first)

This worktree has no single literal file named "18 browser annotations". The number 18 is
the union of every browser-evidence finding recorded across the three sources that carry
browser-derived state for these features. Each is listed below with its source, so the
mapping is auditable and renumberable if your list differs:

- **S1** `specs/001-connected-competition-platform/baseline-observed.md` — "Browser-verification
  debt" section + per-task UNVERIFIED rows (T032, T033, T067, T072, T073, T075, T097, T150).
- **S2** `specs/001-connected-competition-platform/tasks-fix-pass.md` — findings from live
  browser verification at localhost:8082 (STEP NaN, client-only roster, 360px measurement, RTL).
- **S3** `specs/004-ilwir-experience-expansion/flow-audit.md` — the T130–T142 read-through whose
  rule is "a defect found becomes its own requirement", plus its UNVERIFIED carry-forward.

Every row maps to an **existing** spec and requirement id. No new cross-cutting spec is
created: after mapping all 18, every item has an honest home (see §Verdict).

## The 18 annotations

| # | Annotation (what the browser showed / was asked to show) | Source | Spec | Requirement id | State |
|---|---|---|---|---|---|
| A01 | T032 — 360 px must render with no horizontal scroll; claimed UNVERIFIED at baseline | S1 | 001 | FR-064, FR-152 | **CLOSED by A11** |
| A02 | T033 — WCAG AA contrast on obsidian; 15 failing nodes, worst 2.13:1, all alpha-faded text | S1 | 001 | FR-155 (+ `T033-contrast-proposal.md`) | **OPEN — owner brand decision** |
| A03 | T067 — weather °C/°F toggle works on a rendered page (click-path evidence) | S1 | 001 | FR-075, FR-076 | OPEN — test/build verified, click UNVERIFIED |
| A04 | T076 — map/list toggle preserves filters and scroll/viewport position | S1 | 001 | FR-079v | OPEN — rendered behavior unverified |
| A05 | T073 — Copy address and Report-incorrect-location visible and working on session info | S1 | 001 | FR-079c, FR-079d | OPEN — test-pinned, browser UNVERIFIED |
| A06 | T075 — Navigate never fails silently: visible alert + address + copy on handoff failure | S1 | 001 | FR-079e, FR-079f | OPEN — test-pinned, browser UNVERIFIED |
| A07 | T097 — all eight motion presets honour `prefers-reduced-motion` in the rendered app | S1 | 001 | FR-163, FR-164 | OPEN — presets tested, render UNVERIFIED |
| A08 | T150 — RTL (ar/ur) on Compete renders translated, punctuation in place | S1 | 001 | FR-141, FR-061 | **CLOSED by A12** |
| A09 | `/clubs/new` rendered literal `STEP NAN OF 11` for a first-time visitor | S2 | 001 | FR-110 (step display); guard pinned in ui-contract §6.3 | **FIXED** (T202–T207, browser-verified header `STEP 1 OF 11`) |
| A10 | Roster limits (football 11v11, futsal 5v5) enforced only in the browser — a direct POST bypassed them | S2 | 001 | FR-050, FR-118 | **FIXED** (T208–T210: server-side via `validateRosterSize` in the registration path) |
| A11 | 360×780 measured pass: bottom nav pinned y=692 h=88, zero collisions, no horizontal overflow | S2 | 001 | FR-064, FR-152 | **VERIFIED** (measurement standard: `getBoundingClientRect()`, not screenshots) |
| A12 | Arabic rendered `.Climb divisions. Win cups. Earn your ring` — displaced full stops from untranslated strings | S2 | 001 | FR-061, FR-141 | **FIXED** (T212–T213: ar/ur entries added; key-parity test) |
| A13 | One unchecked write on the session money path — a failed refund write did not fail the operation | S3 | 004 | FR-E72 | **FIXED** (host-ops.functions.ts:755 captures `upErr`; coordinator-verified) |
| A14 | Public profile no-show count always zero — `attendance_audit_log` SELECT is RLS-restricted to hosts/admins | S3 | 004 | FR-E73 | **OPEN — REOPENED**: the fix does not close the named defect (agent2-verification: derivation unreadable to the public viewer; severity HIGH) |
| A15 | Recurring sessions badge is descriptive only — background occurrence generator missing | S3 | 004 | FR-E74 | OPEN (MEDIUM) |
| A16 | Team withdrawal used a raw delete — orphaned bracket matches, no bye progression | S3 | 004 | FR-E75 | **FIXED** (withdrawal repair asserted; coordinator-verified) |
| A17 | Triggers leaked points & boosts without a double guard — Honours could mint Reward Points | S3 | 004 | FR-E76, FR-E77 | **FIXED** (`20260904000000_exclude_flex_honours_from_rewards_and_boosts.sql` — both guards, non-retroactive; owner applies) |
| A18 | Three carried-forward UNVERIFIED: SSR time-band (T140), privacy *enforcement* vs reachability (T139), player-side dispute journey (T135) | S3 | 004 → routed | FR-E70 / FR-E69 / FR-E65; live-notification leg routed to 003 FR-003-030/033 | OPEN — unverified, must not be assumed |

## Why no new cross-cutting spec

- A01–A12 are the club page, wizard, and Compete hub — the 001 surfaces, already carrying
  FR-050/061/064/110/141/152/155/163/079*. The two fixed defects were also folded into
  `001`'s fix-pass ledger; duplicating them in a cross-cutting spec would create the exact
  "two sources of truth" defect FR-151 exists to prevent.
- A13–A18 are 004's audit lane by construction: 004's own rule is that a defect found
  becomes its own requirement (FR-E72…E77), and its §4 table already routes each audited
  area to a route. The notification-live leg of A18 has an honest home in 003
  (FR-003-030/031/033), which owns delivery evidence boundaries.
- 005 needs no additions: its lane is MCP/staff authority (FR-M01–M06), and nothing in the
  18 is an operator-surface finding.
- The only item with no prior home was the STEP-NaN guard's *contract-level* statement; it
  is pinned in `ui-contract.md` §6.3 rather than given a new spec, because it is a
  rendering rule of the existing FR-110 step display.

## Standing rule for whoever re-runs browser verification

An annotation marked CLOSED/FIXED/VERIFIED above cites the exact evidence (task ids,
measurement values, commit `2dac3e8ca`/`8b5d2bd73` lineage or coordinator re-run). An item
marked OPEN names the missing evidence type (rendered click-path, live DB, device). Do not
upgrade an OPEN row on the strength of a green test suite — two of these defects (A09, A10)
passed 4,826 tests, `tsc` 0 and a green build before a human-adjacent browser check found them.
