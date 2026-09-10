# Evidence Index

Every row must use this format:

`ID | status | evidence layer | source SHA or diff/artifact hash | command/URL | UTC | role/viewport | expected | observed | negative control | artifact path | remaining dependency`

Evidence layers are distinct: `Git/source`, `local-fixture`, `local-browser`, `deployed-runtime`,
`DB`, `provider`, and `Lovable`. A source assertion is not runtime proof. A fixture is not
production DB proof. A served 200 is not a deployed-SHA proof. Never record secrets, auth
headers, signed-action tokens, guest tokens, or PII.

Current external boundaries: no authoritative production DB state, sandbox payment/webhook,
deployed browser/TestSprite run, Lovable editor/Publish state, or PostgreSQL/PostgREST
concurrency proof is included in this candidate. See `reports/release-convergence-0910/` for
the local run records added by the executor.
