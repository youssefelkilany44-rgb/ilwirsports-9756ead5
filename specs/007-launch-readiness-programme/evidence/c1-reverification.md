# §C1 re-verification against current code — T022 / FR-007

**Status: `unverified` at runtime; code-read verified.** Every item below was checked by reading the
current source on `work/ms-1028` (`w-ms-1028`). No request was sent to any endpoint. Read-only:
nothing was changed.

**Source gap:** the task cites `progress.txt` §C1. No `progress.txt` exists in this worktree (searched
to depth 3). The five items below are the ones the task text names. Their wording is taken from the
task.

| # | Item named by the task | Where checked | Finding (code read) | Runtime proof |
|---|---|---|---|---|
| 1 | Server-side authorization on Play-page sponsor/ad writes | `src/lib/play-page.functions.ts` | `assertPlayPageAdmin` (line 8) calls `has_role` and throws `Forbidden: admin only` unless the result is `true` (line 10). It runs before every write: lines 130, 220, 259. | none |
| 2 | Bearer auth on the FCM dispatch cron | `src/routes/api.public.push-dispatch.ts` + `src/lib/cron-auth.server.ts` | `guarded()` (line 38) calls `requireCronAuth(request)` (line 39) before the handler, for both POST and GET. `requireCronAuth` is the single gate (cron-auth.server.ts:50). The file comment records that the earlier publishable-key check was removed because that key ships to every browser. | none (no unauthenticated probe sent) |
| 3 | Authorization on manual campaign send | `src/lib/campaigns.functions.ts` | `dispatchCampaignNow` (line 418) runs `assertAdmin` first (line 422), then `recordAdminAudit` (line 429). The follow-up ping to `/api/public/push-dispatch` carries the cron secret server-to-server. | none |
| 4 | The legacy notifications route does not bypass the audited campaign system | `src/routes/admin.notifications.tsx` | The legacy index redirects to `NOTIFICATIONS_HOME = "/admin/notifications/campaigns"` (line 17). No direct `.from("notifications").insert` or `rpc("create_notification")` call was found in that file. | none |
| 5 | VerifiedTick coverage | `src/components/identity/VerifiedTick.tsx` and call sites | 62 occurrences across 18 files. Coverage gaps belong to T059, which is not complete. | none |

## Notes on the negative control

The guard in item 2 would fail if the Bearer check were removed. This was not demonstrated by a
mutation run in this pass.

## Notes on item 3

`dispatchCampaignNow` queues the row even if the ping fails. That is the intended fallback (the cron
picks the row up). It was not exercised.

## NOT DONE

- No runtime proof for any of the five items. A signed-out call to the cron route and a non-admin
  call to each sponsor write are the controls that would prove them.
- `progress.txt` is absent from this worktree, so the §C1 list cannot be checked against its own
  wording.
