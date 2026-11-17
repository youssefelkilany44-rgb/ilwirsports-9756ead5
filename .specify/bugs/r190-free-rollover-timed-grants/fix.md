# Spec036 R190 source fix

- **Status:** implemented in isolated worktree; production rollout and actual next-child receipt pending
- **Assessment:** ./assessment.md
- **Date:** 2026-11-18 MYT

## Changes
Free create defers seven-child RPC and returns a dedicated deferred status in wizard/MCP. Restricted pg_cron function checks last session has ended, creates one future child only when Free host is below two upcoming, preserves recurrence rule/month-end anchor/date in title, copies no payment records or prior players, stops on cancel, handles concurrency/idempotency, records audit and suppresses automated child creation XP. Paid-series logic is unchanged.

New restricted staff RPC creates date-bounded manual grants and trials without HitPay checkout; refuses unresolved provider subscriptions, prevents repeated trials and processes idempotency keys. Admin membership screen and staff chip now expose durations, with server-side admin authorization. The original MCP monthly/yearly grant call routes through the same bounded no-charge RPC.

## Validation and release gate
18/18 focused tests passed on initial R190 source; both SQL migrations compiled successfully in live PostgreSQL BEGIN/ROLLBACK with zero residual functions or cron. Initial 8GB protected TypeScript/security gate passed. After final file edits, rerun tests and compile and check diff before PR. No production mutations until reviewed migration apply. Keep SEO/analytics acceptance separate.

## Known follow-ups
- Verify one Sun 22 Nov 13:45 MYT successor to the Sun 15 Nov root when cron is genuinely active, with correct title and QR, and no more than two upcoming for host; old roots untouched.
- Web and MCP recurrence editing propagation; external ILWIR_SPORTS15 MCP internal errors; HitPay live end-to-end payment receipts; previous annotations and GEO/AEO/GSC.
