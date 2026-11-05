# Spec 030 STATE — session compass, venue & feed release

phase: B
agent: hy-20261105-2130-030
base: origin/main 0188d3dfe (Release A hotfix, published)
release_worktree: w-030-release / branch codex/030-session-compass-venue
pushed_sha: 0188d3dfe
published_sha: 0188d3dfe (GitHub main + Lovable latest_commit_sha)
deployment_id: d8abc103-e137-4580-b230-08614b08652c

## Phase status
- 0 Discovery: COMPLETE — phase-0/OWNER_INPUT.md, PRD.md, PIP.md
- A Plan: COMPLETE — spec/plan/research/data-model/quickstart/contracts/checklists/tasks/analyze; 0 CRITICAL/HIGH
- B Build: IN PROGRESS — T000/T001/T010/T060 done; T020/021/022/030/031/040/050/061/070/071/080 open
- C Converge: pending
- D Verify: pending

## Lane truth
| Lane | Status | Tasks |
|---|---|---|
| FEED | done | 1/1 |
| POSITION | done | 1/1 |
| COMPASS | open | 0/2 |
| VENUE-MAP | open | 0/3 |
| CREATE-MAP | open | 0/1 |
| PERF | open | 0/1 |
| DOCS/AUDIT | in-progress | 1/2 |

## Shared-file token (sessions.$sessionId.tsx)
POSITION -> VENUE-MAP -> COMPASS -> PERF -> FEED. Coordinator holds the token;
lanes submit exact file:line hunks in REQUESTS.md. sessions.new.tsx is owned
solely by CREATE-MAP. One writer, tests serial.

## Blockers / honest gaps
- 022-se-sessions-filter-perf.test.tsx fails on the pristine tree (deriveMapMarkers); T050 repairs it.
- T014 provider QA, real iOS DeviceOrientation, live payments, deployed Overpass proof = Phase D BLOCKED.
- /version.json returns build:unknown by design; never SHA proof.

NEXT: claim COMPASS T030 and run its focused test RED. R0 audit complete: 402 generated rows, 396 strict rows, 3 closed this session, all others left open with reasons.
