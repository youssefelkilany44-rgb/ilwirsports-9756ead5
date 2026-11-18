# Spec036 R206 — Public recurring ID-only guest join auth handoff
2026-11-18 MYT · P0 incremental extension to merged/deployed R205 · Origin main 2b4b6d16.

## /speckit.specify — owner requirement & production witness
Any public session, including a recurring instance without a slug, must let a guest follow the actual share URL, tap Join Session, complete the Dua/intention step and recover to sign-in with the same session destination; a never-confirmed login must not create an RSVP or show fake payment success.
Production database read-only: five scheduled public Wednesday RSX recurrence instances (25 Nov; 2, 9, 23, 30 Dec 2026) have null slug. The canonical buildSessionShareUrl deliberately falls back to /sessions/<uuid> for these public instances, not /join/<slug>.
Fresh headless guest Chrome at /sessions/693ea9ed-4590-43e4-9ce3-e56bd5490b94 rendered authentic RM5 public session 200 and Join Session. Clicking JOIN SESSION -> AMEEN, LET'S PLAY stayed at /sessions/<uuid> after the confirm (15s) with no /login redirect. Source path beforeLoad attempted requireAuthClient but SSR hydration allows public detail to remain; confirmJoinIntent did not verify user itself before calling doJoin.
No real join/payment/profile/XP was created during the reproduction; browser was unauthenticated.

## /speckit.clarify — bounded interpretation
Only fix guest join *action*, not SSR page rendering: public guest can still read session facts for sharing. Do not generate slugs in production, alter recurrence, or bypass session RLS/phone/gender/payment. Existing /join/<slug> flows and R205 hardening are already deployed, not reimplemented.
A true authenticated player must still follow original Dua -> lineup pick or direct join flow. A slow-but-eventually-confirmed identity must wait via R205 requireAuthClient's bounded verified-session check; no arbitrary token rewrite.

## /speckit.plan — minimal owning boundary
Edit only src/routes/sessions.$sessionId.tsx confirmJoinIntent: on missing useAuth().user, await existing requireAuthClient({from:sessionSignInRedirect(...)}). On denial/timeout, close Dua, preserve protected session invitation and navigate to /login?redirect=<original>. On verified identity, continue existing code. No server mutations, dependency, schema or separate auth listener.
Add TDD regression to existing src/test/023-join-pick-confirm.test.tsx: guest Dua confirm blocked from join RPC and returned login with redirect, signed-in positive untouched. Include other existing join/SQL/waitlist/negative tests.

## /speckit.tasks — acceptance
- [x] A: verify R205 exact new deployment on both domains; reproduce guest ID-only branch with actual recurring public database fixture; preserve old source.
- [x] B1: reproduced 1 red guest regression before fix, authorized-player positive retained; source test 53 page cases plus auth wall and R202 suites, 68/68 passed after.
- [x] B2: confirmJoinIntent now gates guest through R205 requireAuthClient before lineup picker or doJoin, and navigates to /login preserving sessionSignInRedirect after denied/timeout.
- [x] B3a: focused 68/68 and expanded 108 passed / 2 existing todo over 7 suites; disposable actual SQL session-core contract 39 assertions PASS. Existing deliberate mock network-lost log does not mean failing tests.
- [ ] B3b: run protected 8GB TypeScript, diff review and main prepush guard before PR.
- [ ] C: latest bot source diff + normal branch PR expected SHA merge + exact Lovable source import and ONE publish.
- [ ] D: x-deployment-id on both origins, repeat browser fixture for guest sign-in handoff, guard no auth, no 5xx, no money writes.
- [ ] D residual: real Android/same-browser OAuth PKCE, new phone/category, actual join and paid QR/pay-at-venue/host moderation and waitlist remain independently OPEN requiring safe consented QA.

## /speckit.analyze — cross-artifact and threat checks
The route's beforeLoad alone cannot guarantee auth on a publicly SSR-rendered session page. The actual join mutation endpoint remains server-authorized and the action gate never calls it for guest. Redirect must be same-origin and preserve invite when present; use the existing sessionSignInRedirect helper rather than concatenating untrusted params.
This is not recurrence slug generation, a payment redesign, nor changing R205 source. It addresses only a missing guest action guard.

## /speckit.implement and /speckit.converge evidence
Record red/green test receipts, full guard, PR, deployed fingerprint and guest/live tests before checking the above items. Explicitly keep the authenticated player payment journey, editor/SEO architecture, AdSense and all other owner annotations OPEN until independent receipts. Any build=unknown version.json remains an attestation gap.
