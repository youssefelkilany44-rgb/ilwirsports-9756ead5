# Deployment 1d03377e: diagnosis (read-only)

## Findings (checked 00:05 UTC, 13 Nov)
- **The import isn't stuck.** The build record shows newest commit `4eccc4563d107832e32d5c30790ac13449a9bb31`, preview build at the same SHA, `in_sync: true`, and run `br_11c4ab43…` **succeeded at 00:02:33 UTC**.
- **The live site is on the pending deployment now.** Two cache-busted requests to ilwirsports.app (00:05:49 and 00:05:52 UTC) both returned `x-deployment-id: psr2.1d03377e-7440-401e-b1fd-515e7edb18e7…`.
- **The code at 4eccc4563 has the new response fields.** `session-mvp-autoclose.ts` always returns `bellsRestored`, `notificationRetryAttempts` and `reconciliationFailed`, with no condition attached. A deployment built from this SHA can't send the old JSON shape.
- **Most likely reason you saw old JSON:** the cron calls you looked at ran before the build finished (00:02:33) and the switch to 1d03377e. "Pending" was probably accurate at the time you checked.
- **Still not proven:** no record I can read ties 1d03377e to a commit. `/version.json` still says `build: unknown`. The status of edit `edt-146739e1…` isn't visible to me.
- An unauthenticated probe of the hook returns 401, so the secret check is still on. I didn't send the secret.

## Safest non-mutating next step
1. Wait for the next scheduled pg_cron run after 00:06 UTC. Read its response in `net._http_response` / `cron.job_run_details` (read-only query).
2. If that response includes the 3 new fields, 0932→4eccc is live by behaviour. Treat 1d03377e as delivered even if the API still says pending.
3. If it still returns the old shape while the header says 1d03377e, the deployment has a stale server bundle. Report that to Lovable with run `br_11c4ab43` and deployment `1d03377e`. Don't start another deploy while 1d03377e is pending.
4. Separately, and not in this turn: stamp the commit SHA into `/version.json` so future releases can be proven.

No edits, deploys or setting changes are part of this plan.
