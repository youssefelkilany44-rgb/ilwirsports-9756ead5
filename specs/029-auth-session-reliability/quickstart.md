# Verification quickstart

Use isolated QA fixtures and existing worktrees. Read PHASE_STATE.md and the canonical task ledger first; recheck current SHA and ownership.

1. Auth: run the existing preview auth guard files and the new focused auth/invitation privacy files named in tasks.md. Exercise success, explicit refusal, rejection, callback, wrong-user and lost-connection controls.
2. Sessions and chat: run the named focused route/chat tests, then node scripts/verify-session-core-contract.cjs and src/test/session-core-contract.test.ts. For uncertain chat sends, prove exact-ID reconciliation and no duplicate under a lost acknowledgement.
3. Mobile: exercise the named keyboard tests and measure the live viewport and action bar on the required available browser/native devices at 320/375 pixels. A mock or screenshot alone is not device geometry proof.
4. Store/MCP: compare connected catalogue, UI and allowed/denied role actions on isolated fixtures. Keep HitPay sandbox and do not treat a receipt or chat as payment.
5. SQL: in Phase C only, compare current live objects, grants and migration tracking to the reviewed sources; rehearse with rollback and 8-second lock timeout, prove concurrency if required, apply with atomic tracking and independently read back. Do not blindly replay history.
6. Release: after final integration and focused checks, run node scripts/pre-push-main-guard.cjs on the final committed source, push normally, verify GitHub/Lovable SHA, Publish as authorized, verify exact deployed SHA and run the existing 26-case Phase D matrix. Do not run a local production build.
