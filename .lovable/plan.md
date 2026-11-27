# R84 diagnosis: "Initial Sandbox setup unavailable"

## Evidence (read-only)

1. Code path at c0044c394 (`src/lib/store/initial-sandbox-setup.server.ts`):
   `initialSandboxSetupStatus` runs `assertAdmin` first, then returns **false before calling the RPC** whenever `hasExistingSandboxEnvironment(process.env)` is true.
   The pattern `^HITPAY_(SANDBOX_.*|API_KEY|SALT|WEBHOOK_SALT|STANDBY_SALT)` matches any non-empty variable with one of those names.
2. Configured project secret names (names only, values never read):
   - `HITPAY_API_KEY`: present (legacy/shared, matches the pattern)
   - `HITPAY_SALT`: present (legacy/shared, matches the pattern)
   - `HITPAY_SANDBOX_WEBHOOK_SALT`: present (matches the `SANDBOX_` prefix)
   - `HITPAY_MODE`: present (does not match)
   Any one of these, if non-empty in the hosted process, makes the status false. The RPC never runs, which explains why SQL returns true while the screen says unavailable.
3. Database: `admin_initial_sandbox_setup_status_v1(uuid)` and `admin_initial_sandbox_setup_v1(...)` exist. service_role EXECUTE = true, authenticated = false (as intended).
4. Admin actor: `assertAdmin` uses the admin client against `user_roles` (admin or super_admin). A failure here throws "Admin access required". It would not return false, so it is not consistent with the reported message.

## What I cannot verify
- Whether those names actually hold non-empty values inside the deployed worker. I can see that the names are configured, not the runtime env.
- Whether PostgREST's live schema cache lists the function. Only pg_catalog and the migration's `NOTIFY pgrst` were checked, and no RPC call was made. This does not matter while the env short-circuit fires.
- Which user ID the UI request used, and that deployed bundle = c0044c394.
- Any provider (HitPay) readiness. None is claimed.

## Comparison and safe order (nothing executed)
The Spec 028 mode switch, manual rails and per-item product requirements assumed the shared `HITPAY_API_KEY`/`HITPAY_SALT` env credentials. R80's initial setup deliberately refuses to shadow them. The R84 freeze, R45 cutover and R34/checkout review-only migrations must not be bypassed by deleting secrets.

Suggested dependency order, each step owner-approved:
1. Owner confirms which credential source is authoritative: the legacy env secrets, or vault slots via initial setup.
2. If it is legacy env: initial setup is correctly unavailable. Proceed via the existing Spec 028 credential and readiness path instead, with no code change.
3. If it is vault: remove or rename only the legacy HITPAY_* sandbox secrets after confirming that no checkout or webhook path still reads them (webhook verification uses `HITPAY_SANDBOX_WEBHOOK_SALT`, so check that first). Then re-check status, run initial setup, and keep the freeze in place.
4. Only after that: R45 cutover, then the R34/checkout review migrations, then provider verification in sandbox.

## Technical details
Optional, needs build approval: return a reason code (`env_present` vs `db_false` vs `rpc_error`) from the status function so the UI can tell these cases apart.
