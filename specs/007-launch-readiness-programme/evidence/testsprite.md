# TestSprite evidence

- CLI: `0.6.0`; authentication preflight passed.
- Project: `ILWIR Sports` (`889b0e3a-12c8-45c0-8df1-c92072318442`).
- Dispatch policy: one existing frontend test was dispatched individually; `test run --all` was not used.
- Test: `45ed9ce9-5d25-454d-8462-bc67eade73f7` — `A11y: keyboard nav + axe no critical`.
- Run: `36c1fc2e-99bf-4e7c-b338-6a62fef8ebb2`.
- Target: `https://ilwirsports.app`.
- Verdict: `passed` (finished `2026-09-02T23:33:00.305Z`).
- Cost accounting: user supplied balance was 334.8 credits and rate was 2 credits per frontend run; one individual frontend dispatch therefore accounts for 2 credits. The CLI result lookup did not expose a post-run balance.

Qualification: this TestSprite plan traversed the Store journey and its step trace reports passed actions, but it does not prove the requested `fb4abd437` deployment because the live target returned `/version.json` build `2a84ec89c`. It also does not cover the seven-tab matrix. No TestSprite defect was classified as reproduced from this run; the adjacent-lane claims audit is separate in `claims-audit.md`.

NOT DONE: no second billed frontend run was dispatched while the published SHA was inconsistent with the requested SHA.
