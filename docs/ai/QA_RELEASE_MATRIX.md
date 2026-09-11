# QA Release Matrix

## CURRENT MAIN CONVERGENCE

Read [`RELEASE_POINTER.md`](RELEASE_POINTER.md) first. The final focused run
passed 16 files and 173 tests; TypeScript no-emit and `git diff --check` passed.
Production SQL, provider, device, deployed browser, and TestSprite evidence is
still `NOT_PROVEN`.

| Boundary | Local evidence | External state |
|---|---|---|
| Store amount/currency/reference | focused tests and SQL fixture pass | PROVEN 2026-09-11 on deployed origin: order `2e9c4f28-40db-4910-88fd-49ba4c600d65` reached `paid` (MYR 89.00, sandbox) after a signed HitPay `completed` callback |
| Membership activation | exact recurring amount parsing, shared initial idempotency key, RPC/update failure tests pass | sandbox renewal/activation unverified |
| Payment idempotency | claim, retry, late-event and release-error tests pass | multi-session PostgreSQL concurrency unverified |
| Signed actions | GET/POST handler, replay, authorization and outcome tests pass | staged RLS and deployed browser unverified |
| Guest checkout resume | frozen order/attempt tests pass | external payment and reload unverified |
| Catalogue privacy | disposable fixture proves public projection and metadata negatives | production PostgREST roles unverified |
| Build | TypeScript and direct Vite build pass | deployed SHA unverified |
| Focused final review | 126 passed across 11 files | provider and deployed journey unverified |
| Full unit | 717 passed, 19 skipped, 1 network-blocked live control | network-controlled rerun required for live denial |
| Commerce migrations | 35 disposable replay/behavior cases pass | full production schema and two-session concurrency unverified |

Status vocabulary: `PASS` is local evidence only; `BLOCKED_EXTERNAL` means the required external
system was unavailable or intentionally not called; `NOT_PROVEN` means no claim is made.
