# Workers preview deploy: what run 3 taught us

The preview Worker `ilwir-preview` is deployed by `.github/workflows/deploy-preview-workers.yml`
on every push to `preview/workers-singapore`. Build on `windows-latest` at 12288 MB, then
`wrangler deploy` of the nitro output.

## Run 3 (commit ec406b0) failed, and it was not the workflow

- Build step: 1h9m42s, exit 0, 1,455 modules.
- Deploy step: failed in 23 seconds on Cloudflare authentication, before uploading anything:
  - `Authentication error [code: 10000]` on `/accounts/<id>/workers/services/ilwir-preview`
  - `Invalid access token [code: 9109]` on `/accounts`
- Cause: the job started at 16:09 and the `CLOUDFLARE_API_TOKEN` secret was last updated at
  16:14:58, so GitHub fixed the previous (already revoked) token into that job. A re-run started
  after the secret update carries the current token.
- The `--var` flags were accepted by wrangler (it reached module attachment), but they were never
  proven end to end, because nothing was uploaded.

## Two things to keep true

1. Never rotate the deploy token while a run that uses it is in flight. Let the run finish, or
   accept that the run is testing the old value.
2. `wrangler deploy` replaces the Worker's configuration, so variables set in the Cloudflare
   dashboard do not survive a deploy. Pass the Supabase values on the deploy command with `--var`
   and treat that command as the single source of truth.
## Sandbox limits hit while debugging (2026-12-21)

- The agent sandbox gives Node a 1 GB default heap. The Vite dev server dies with
  "FATAL ERROR: Reached heap limit" on the first request to "/". Start it with
  NODE_OPTIONS=--max-old-space-size=8192.
- Background processes are killed when the shell call returns. A dev server and the
  request against it must run inside a single call; a detached server does not survive.
- For a real stack, prefer the deployed Worker: Workers Logs (observability.logs.enabled)
  is on the Free plan, keeps 0.5 GB/day, and events appear within about two minutes.

## Why "/" returned 500 (root cause, 2026-12-21)

Workers Logs named it in one line:
"[Supabase] Missing Supabase environment variable(s): SUPABASE_SERVICE_ROLE_KEY."

The home route's SSR path uses the admin Supabase client
(src/integrations/supabase/client.server.ts), which needs that key. The deploy passes
only SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_PROJECT_ID. The service-role
key has to be a Worker secret - never a --var, never committed, never in .env.

