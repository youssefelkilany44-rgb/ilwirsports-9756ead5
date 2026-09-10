# Lovable Portability

The portable boundary is source plus migrations, not Lovable editor state. Git sync can move
source while leaving an editor draft, Publish output, deployed SHA, database schema, provider
configuration, storage, realtime, email, FCM, or MCP connection unchanged. Verify each one
independently before saying a release is live.

Hosting serves the React/TanStack routes. Supabase owns auth, Postgres/RLS/RPC, and service-role
server operations. HitPay owns hosted checkout, recurring billing, signatures, and provider
callbacks. Email/notification and FCM are downstream effects. `SIGNED_ACTION_SECRET` and
`SUPABASE_SERVICE_ROLE_KEY` stay server-only. Lovable must not be asked to publish or alter
production from this handoff.

Owner stop points: review the diff; apply the SQL proposal in staging; run preflight and
postconditions; deploy an exact candidate SHA; test a sandbox payment and signed-action browser
flow; verify production DB/RLS independently; then decide Publish/cutover. Roll back source to
the prior deployed SHA and follow the DB recovery notes if a staged gate fails. No provider or
production proof is included here.
