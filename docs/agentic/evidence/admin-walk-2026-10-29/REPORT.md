# Admin live walk — https://ilwirsports.app

Ran 2026-10-28T20:48:59.712Z · 119 routes · 1440×900 and 375×812 · signed in as a QA admin.

| bucket | routes |
|---|---|
| crash | 0 |
| redirected | 2 |
| alert | 0 |
| blank | 1 |
| console | 1 |
| network | 1 |
| aborted | 11 |
| overflowDesktop | 0 |
| overflowMobile | 0 |
| noShell | 6 |
| retry | 1 |

## Redirected away

- `/admin/audit` → `/admin/audit-log`
- `/admin/notifications` → `/admin/notifications/campaigns`

## Almost empty main (<200 chars)

- `/admin/debug-clubs` — 141 chars, h1="Debug · Clubs by user_id"

## Offered a Retry button

- `/admin/webhook-logs`

## Console errors

- `/admin/import-audit` 
  - Failed to load resource: the server responded with a status of 400 ()
  - Failed to load resource: the server responded with a status of 400 ()
  - Failed to load resource: the server responded with a status of 400 ()
  - Failed to load resource: the server responded with a status of 403 ()

## Failed requests (4xx/5xx)

- `/admin/import-audit` 
  - 400 /rest/v1/club_members?select=created_at&order=created_at.desc&limit=1
  - 400 /rest/v1/user_deen_settings?select=created_at&order=created_at.desc&limit=1
  - 400 /rest/v1/prayer_logs?select=created_at&order=created_at.desc&limit=1
  - 403 /rest/v1/profiles?select=*

## Aborted requests (may be navigation races)

- `/admin` 
  - FAILED /assets/chevron-left-BBo7f5H4.js
  - FAILED /_serverFn/78be00670624d08c6eb097a9be7dcd89ea1de604d78d82de956c394d63b5e6cf
  - FAILED /assets/FeatureGate-BP6zRC3m.js
  - FAILED /assets/use-sports-catalog-Db4YsF_W.js
  - FAILED /rest/v1/rpc/get_my_chat_unreads
  - FAILED /assets/use-transform-D9KHCDVi.js
- `/admin/auth-emails` 
  - FAILED /_serverFn/849c5e60626bec6f8d53f2707f1b0271c34441c410f37caee5c5a07f2636fd8b
- `/admin/import-audit` 
  - FAILED /rest/v1/sports?select=*
  - FAILED /rest/v1/shipping_rates?select=*
  - FAILED /rest/v1/sponsors?select=*
  - FAILED /rest/v1/duas?select=*
  - FAILED /rest/v1/user_roles?select=*
  - FAILED /rest/v1/user_sports?select=*
- `/admin/import-verify` 
  - FAILED /rest/v1/analytics_events?select=*&created_at=gte.2026-09-28T00%3A00%3A00.000Z&created_at=lte.2026-10-29T23%3A59%3A59.000Z
- `/admin/notifications/sw-failures` 
  - FAILED /_serverFn/09eea49c2a520fe61b8f79e2d224c6a9f45f8b6b34122f854b7e60fdeece7e78
- `/admin/qr` 
  - FAILED /storage/v1/object/public/store-assets/duitnow-qr.png?v=1793220348613
- `/admin/seo-hub-qa` 
  - FAILED /_serverFn/0fb148daebc9453e2f367de803924a855c06e3d7b1fd060d89b4a867c3944eef
- `/admin/seo-scan` 
  - FAILED /_serverFn/eea5f8d9a29652cbed3b578fc444c80cdc4258d0eea0e804cb2790b739adb082
- `/admin/session-edit-emails` 
  - FAILED /api/public/seo-coverage?b=0
- `/admin/store/preview` 
  - FAILED /store/ilwir-home-kit/home-kit-film.mp4
- `/admin/store/settings` 
  - FAILED /api/public/store-feed/tiktok.csv
  - FAILED /api/public/store-feed/google.xml
  - FAILED /api/public/store-feed/meta.csv

## Rendered without the admin shell

- `/admin/debug-clubs`
- `/admin/debug-serverfn`
- `/admin/notifications/hitpay-simulator`
- `/admin/rpc-errors`
- `/admin/sw-errors`
- `/admin/uk-seo`
