# Spec 030 STATE — session compass, venue & feed release

phase: C
agent: hy-20261105-2130-030
base: origin/main 0188d3dfe (Release A hotfix, published)
release_worktree: w-030-release / branch codex/030-session-compass-venue
pushed_sha: 0188d3dfe
published_sha: 0188d3dfe (GitHub main + Lovable latest_commit_sha)
deployment_id: d8abc103-e137-4580-b230-08614b08652c

## Phase status
- 0 Discovery: COMPLETE — phase-0/OWNER_INPUT.md, PRD.md, PIP.md
- A Plan: COMPLETE — spec/plan/research/data-model/quickstart/contracts/checklists/tasks/analyze; 0 CRITICAL/HIGH
- B Build: COMPLETE — all lanes done; T070/T071/T080 (Phase C/D) open
- C Converge: pending
- D Verify: pending

## Lane truth
| Lane | Status | Tasks |
|---|---|---|
| FEED | done | 1/1 |
| POSITION | done | 1/1 |
| COMPASS | done | 2/2 |
| VENUE-MAP | done | 3/3 |
| CREATE-MAP | done | 1/1 |
| PERF | done | 1/1 |
| DOCS/AUDIT | done | 2/2 |

## Shared-file token (sessions.$sessionId.tsx)
POSITION -> VENUE-MAP -> COMPASS -> PERF -> FEED. Coordinator holds the token;
lanes submit exact file:line hunks in REQUESTS.md. sessions.new.tsx is owned
solely by CREATE-MAP. One writer, tests serial.

## Blockers / honest gaps
- 022-se-sessions-filter-perf.test.tsx fails on the pristine tree (deriveMapMarkers); T050 repairs it.
- T014 provider QA, real iOS DeviceOrientation, live payments, deployed Overpass proof = Phase D BLOCKED.
- /version.json returns build:unknown by design; never SHA proof.

NEXT: Phase C — converge, full gate once, guarded push, verify SHAs, Publish.
