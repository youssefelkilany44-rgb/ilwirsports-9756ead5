# QA Release Matrix

| Boundary | Local evidence | External state |
|---|---|---|
| Store amount/currency/reference | focused tests and SQL fixture pass | HitPay callback and production DB unverified |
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
