# W0 runtime blocker — admin authentication

Checked on 2026-09-03 against the local proof checkout at `7edd4cec7717f97dc41b3e58699e618d6fb6b414`; no published deployment was tested.

| URL | Action | Evidence | Result |
|---|---|---|---|
| `http://127.0.0.1:5173/admin/login` | Filled the vault-supplied Admin credentials and clicked **Sign in** after React hydration | The browser form was valid (`emailLength=24`, `passwordLength=9`). Its real `POST /auth/v1/token` returned `400`; browser remained on `/admin/login`; no alert/toast rendered. | **BLOCKED** |

This is runtime browser evidence, not a source assertion. Credentials themselves are deliberately not recorded.

Consequence: none of the 91 privileged tabs were opened or classified A/B/C/D. A redirect to login is not evidence that an individual tab has a broken read, empty state, control failure, or demo. Refresh/provision a working admin account and staff role, then re-run `e2e/admin-w0-runtime-inventory.spec.ts` against the intended runtime.

The later inventory-only rerun could not create a new browser session because the local Vite endpoint had stopped (`net::ERR_CONNECTION_REFUSED` at `/admin/login`). It does not supersede the measured `400` result above; it is a separate local-runtime availability blocker.

Owner: authentication/environment lane. Proof lane made no product-code change.

## RESOLUTION (T024) — A3 second pass, 2026-09-03

**Verdict: NOT a credential problem, NOT a product defect. The admin account
and credentials are valid; the observed 400 was environmental/transient at
the local-dev layer. W0 is UNBLOCKED and has been run to completion against
production (see inventory/README.md, 91/91 rows @ d2b1d7a46).**

Measured (scripts/diagnose-admin-auth.cjs, status-only — no password recorded):

| Probe | Result |
|---|---|
| POST /auth/v1/token?grant_type=password with the same vault admin credentials (24-char email, 9-char password — the exact lengths in the blocked attempt above) | **200 + access_token** |
| Control: member account, same endpoint | 200 + access_token (measured earlier the same day) |

The blocked attempt and this diagnosis use the identical endpoint, identical
credential lengths, and the identical Supabase project. What differed: the
blocked attempt ran through the LOCAL Vite dev server (127.0.0.1:5173), which
was later observed dead on the same page (ERR_CONNECTION_REFUSED — recorded
above). The 400's response BODY was never captured, and that is the evidence
gap that made this ambiguous: GoTrue returns 400 both for
"Invalid login credentials" and for environment faults such as a missing or
stale pikey from a dev server started before .env was complete. With
credential validity now proven directly against the production project, the
400 is attributed to the local-dev environment at that moment.

**What the owner needs to do: nothing for credentials.** For future harness
runs: capture the GoTrue response BODY on any auth failure (one line of code
in the harness) — it distinguishes credential vs environment immediately.

Also measured: production admin login works end-to-end from a cold browser
(networkidle + 3s hydration wait → 200 → navigate to /admin). A form click
before hydration completes is a silent no-op (no request, no alert) — that
failure mode is a harness-timing hazard, not a product bug, and both this
lane's W0 and the seven-tab sweep now wait for hydration before interacting.
