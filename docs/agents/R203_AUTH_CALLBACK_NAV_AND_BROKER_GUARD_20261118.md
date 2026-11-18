# Spec036 R203 — callback router-stall fallback + restore preview auth broker race guard
18 November 2026 MYT · Priority P0

## Why R202 required a follow-up
Owner Android screenshot at ~17:21 MYT remained on /auth/callback spinner. Privacy-limited READ-ONLY SQL on the original oauth-callback/no-session error at 17:20:47 MYT found had_hash=false and query_keys=next: no OAuth code or token fragment. Our separate public bare-callback QA at ~18:11 MYT generated a second anonymous no-session error with no query keys; distinguish these two.

R202 bounded network calls but login() set navigated=true as soon as TanStack soft navigation was REQUESTED. Its 14-second watchdog erroneously returned whenever navigated=true, even if the actual pathname was still /auth/callback. The 4-second visible recovery message was suppressed the same way. A router hydration stall could leave the screenshot's spinner indefinitely after a logged no_session refusal.

## R203 correction
- Callback adds a 1.5-second SAME-ORIGIN hard fallback after either /login or verified /join soft navigation when window.location.pathname is still /auth/callback. The fallback checks the shared strict internal-path allowlist and refuses external URLs or /auth/callback loops. A completed route change prevents fallback.
- Slow notice at 4 seconds and final watchdog at 14 seconds depend on the actual pathname, NOT whether navigate() was invoked; keep R202 broker/PKCE/profile deadlines and all server-enforced auth, phone, category, paid join and payment gates.
- Owner warned Lovable bot might remove authentication protections. Five new Lovable commits after R202 (d5ac8bf5, 46bb379e, 5ba19192, b8f73c81, e5bd1e18) removed the revisions Map and A→B→A stale broker answer prevention from src/integrations/supabase/previewAuthStorage.ts. R203 restores ONLY that previously protected file from main SHA a115f28503cd5cb215d247ea02331b27241ab7d1. This intentionally retains Lovable's separate R201 build/route-tree repairs in src/routeTree.gen.ts and src/routes/api.store.ticket.$ticketId.ts.
- Source regressions pin a real-pathname fallback after router navigation request, external/callback-loop denial, and the per-key revision guard. Focused initial 35/35 PASS including preview-auth-storage race, callbacks, no-auth bypass and route-fallback tests.

## Remaining acceptance and rollout
R202 GitHub main SHA a115f28503cd5cb215d247ea02331b27241ab7d1; deployment request 07ad19a4-23f2-4c4d-82ff-4e6f2e5f6c2d pending. Prior R201 deployment 5458e061-773c-4e78-8b38-f01856a61f86 pending. At 18:17 MYT BOTH public domains still served R200 fingerprint 3a364eb1-11e3-4900-bf83-784b37582624 despite source import. Do not duplicate either deployment. R203 must pass protected 8GB TypeScript/prepush guard, reviewed GitHub merge and exact Lovable source import before ANY new publish request; require live exact x-deployment-id on both domains and authorized actual Android/WhatsApp Google OAuth plus phone/category, paid/free join acceptance.

Public 375x812 Chrome R200 baseline: genuine RSX invitation title/login CTA in 4.9s; bare OAuth callback reached login in 5.2s. Original screenshot was not fully reproduced: real provider credentials and same-browser PKCE not used. No actual customer join, ticket, payment, phone, email, XP or session record modified. Anonymous public QA may log aggregate page/errors.
