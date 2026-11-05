# Spec Kit analysis — Spec 030

**Run:** 2026-11-05, after `/speckit-specify → .clarify → .plan → .checklist → .tasks`.
**Result:** 0 CRITICAL, 0 HIGH, 2 MEDIUM (both accepted with mitigations), 3 LOW.
**Verdict:** READY FOR SPEC IMPLEMENT.

## Traceability (spec ↔ tasks ↔ tests)

| FR | Severity | User story | Task(s) | Focused test | Status |
|---|---|---|---|---|---|
| FR-030-001 | P0 | US1 | T001 | `030-feed-never-undefined.test.ts` | DONE (Release A) |
| FR-030-002 | P0 | US2 | T010 | `030-position-removed.test.tsx` | DONE (Release A) |
| FR-030-003 | P1 | US2 | T020, T021, T022 | `030-venue-unified`, `030-r028-57-*`, `030-r028-59-*` | OPEN |
| FR-030-004 | P1 | US3 | T030, T031 | `030-compass-luxury`, `030-nearest-mosque` | OPEN |
| FR-030-005 | P2 | US4 | T040 | `030-create-map-pin` | OPEN |
| FR-030-006 | P1 | US5 | T050 | `030-session-perf` | OPEN |
| FR-030-007 | P0 | US6 | T000, T060, T061, T070, T071, T080 | `030-r0-audit` + bus ledger | PARTIAL |

Every FR maps to ≥1 task; every task names exactly ONE focused test.

## Findings

### MEDIUM (accepted)

- **M1 — "automatic" compass vs iOS gesture.** `spec.md` US3.1/3.2 and
  `plan.md` §1 resolve it by splitting automatic *bearing* (coordinate-only, no
  sensor) from the explicit one-tap *live dial*. `checklists/session-compass.md`
  asserts both. No spec contradiction remains; no false claim of an automatic
  sensor.
- **M2 — six mounts consolidated into one.** Risk of losing `isHost` /
  `isJoinedPlayer` gates. Mitigated by T020's Keep clause, the coordinator
  single-writer token, and re-running `029-session-prayer-mount.test.tsx`,
  `028-session-prayer-window-pills.test.tsx` and the 028 privacy suites.

### LOW (accepted)

- **L1** — `data-model.md` cache shape is a client-side contract, not a schema
  change; no migration. Consistent with `plan.md` §3 and `PIP.md` §4.
- **L2** — `022-se-sessions-filter-perf.test.tsx` is red on the pristine tree;
  T050 explicitly repairs it rather than excluding it.
- **L3** — Phase D cannot prove a deployed SHA through `/version.json`;
  `NFR-7` and `quickstart.md` bind on GitHub + editor + deployment_id.

### Consistency checks

| Check | Result |
|---|---|
| Spec FR count = 7, all with source + severity | PASS |
| PRD goals G1–G8 ↔ spec FRs ↔ tasks | PASS |
| Out-of-scope explicit in spec + PRD + PIP | PASS |
| Lane file sets disjoint; shared routes have token order | PASS |
| Task contract complete (Purpose/Surface/Keep/Wrong/UI/Test/Skill/Done) | PASS |
| Checklists: `requirements.md` 18/18, `session-compass.md` 30/30 | PASS |
| No new dependency; all libs already installed | PASS |
| No migration planned; migration policy documented | PASS |
| Security/privacy/money invariants preserved | PASS |
| 375px, reduced motion, a11y, SSR named | PASS |
| Deploy proof class honest | PASS |

## Clarifications resolved from repo (no owner question needed)

- Blue rectangle = Lovable editor overlay (`research.md` R2).
- `pk.*` Mapbox token exists in `.env`; CARTO fallback already built (R5).
- Duplicate cards are six distinct mounts, not a double render (R4).
- Detail route has 8 `useQuery` calls, not 6 (R6).
- `readForSessionActor` must keep its generic signature (R1).

## Owner questions already answered in this session

Position panel removal; compass option 1+2 with 24/7 auto bearing; premium
creation map; instant sessions; new spec 030 + R0 audit; hotfix-first release;
pre-authorised push + Publish.

## Still open (recorded, not blocking Phase B)

- QA inbox / Google+Apple interactive consent for `T014` (Phase D BLOCKED).
- Real iOS DeviceOrientation device proof (Phase D BLOCKED).
- Deployed Overpass/mosque provider behaviour (Phase D BLOCKED).
- Cancelled-Elite vs active-Pro profile ranking (owner product decision).

READY FOR SPEC IMPLEMENT — SWITCH MODEL NOW.
