# Console & Failed-Network Capture — T045 evidence (spec 007 Phase 6)

Measured SHA: `unknown` · capture wired via page.on(console/pageerror/response) in `e2e/seven-tab-sweep.spec.ts`.

| Tab | Condition | Console errors | Failed requests (>=400) | Fatal patterns hit |
|---|---|---|---|---|
| Chats | 375px viewport | 0 | 0 | — |
| Chats | signed-in | 0 | 0 | — |
| Chats | signed-out | 2 | 2 | — |
| Chats | slow-network (400kbps/400ms RTT) | 0 | 0 | — |
| Clubs | 375px viewport | 0 | 0 | — |
| Clubs | signed-in | 0 | 0 | — |
| Clubs | signed-out | 2 | 2 | — |
| Clubs | slow-network (400kbps/400ms RTT) | 0 | 0 | — |
| Deen | 375px viewport | 0 | 0 | — |
| Deen | signed-in | 0 | 0 | — |
| Deen | signed-out | 2 | 1 | — |
| Deen | slow-network (400kbps/400ms RTT) | 0 | 0 | — |
| Home | 375px viewport | 0 | 0 | — |
| Home | BREAK: offline reload | 1 | 0 | — |
| Home | cold-load | 0 | 0 | — |
| Home | signed-in | 0 | 0 | — |
| Home | signed-out | 0 | 0 | — |
| Home | slow-network (400kbps/400ms RTT) | 0 | 0 | — |
| Profile | 375px viewport | 0 | 0 | — |
| Profile | BREAK: revoked/forged session | 38 | 37 | pageerror: Minified React error #418; visit https://react.dev/errors/418?args[]= |
| Profile | signed-in | 0 | 0 | — |
| Profile | signed-out | 0 | 0 | — |
| Profile | slow-network (400kbps/400ms RTT) | 0 | 0 | — |
| Sessions | 375px viewport | 0 | 0 | — |
| Sessions | BREAK: offline reload | 2 | 0 | — |
| Sessions | signed-in | 0 | 0 | — |
| Sessions | signed-out | 0 | 0 | — |
| Sessions | slow-network (400kbps/400ms RTT) | 0 | 0 | — |
| Store | 375px viewport | 0 | 0 | — |
| Store | BREAK: bad product slug | 0 | 0 | — |
| Store | signed-in | 0 | 0 | — |
| Store | signed-out | 0 | 0 | — |
| Store | slow-network (400kbps/400ms RTT) | 0 | 0 | — |

Notes:
- 401 spam on the forged-session row is expected (revoked token retrying) — counted, non-blocking.
- The React #418 rows are D1 in seven-tab-sweep.md.
- Full raw rows: `test-results/a3-sweep/rows/*.json` (committed under `evidence-a3/raw/`).
