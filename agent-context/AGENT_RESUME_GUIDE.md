# Agent Resume Guide

Resume in this order:

1. `git fetch --all --prune`; inspect status, HEAD, `origin/main`, branch remote, and deployed `/version.json`.
2. Do not touch uncommitted files owned by another process (`public/sport-hub-qa-*`, `public/version.json`, `reports/sport-hub-qa.json` are commonly shared churn).
3. Read the latest `HANDOFF.md` section and reopen the exact source/tests/evidence named there.
4. Re-run the last focused gate before editing. Do not inherit “expected green.”
5. Continue the highest unblocked P0; move past external gates rather than stopping the whole release.
6. After each coherent packet: focused tests, `git diff --check`, typecheck, relevant full unit suite, build when shared boundaries changed.
7. Update Spec 014 tasks and `HANDOFF.md` in the same coherent commit.
8. Never call Lovable AI without explicit current-turn authorization; owner publishes exact candidate SHA.
