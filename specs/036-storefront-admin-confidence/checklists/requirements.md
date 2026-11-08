# Spec 036 — release checklist (SpecKit checklist)

This is an evidence and stop/go aid, not a declaration of completion.

## Money & customer trust
- [x] Base RM35/75/110 and MY free shipment stored through separate Spec035 MCP operations (earlier verified).
- [x] PDP local quote-presence and membership estimate parity source fix with focused tests.
- [ ] Logged-out, Pro/Elite, XP/first order and reward/promo checkout totals match quote line, sticky and receipt.
- [ ] Free MY delivery verified on quote below RM250 and in an actual sandbox order.
- [ ] Existing paid order snapshot and refund basis immutable after catalog price changes.
- [ ] Real store DuitNow QR verified to correct merchant; HitPay webhook sandbox success, failure and idempotency verified.
- [ ] No actual live charges / customer messages / stock edits without approval.

## Security & privacy
- [x] Database ACL fix: raw four catalog tables deny effective SELECT for anon/authenticated; public views permit SELECT; PGlite role tests and production SQL verified. External REST 401/403 and UI Health recheck remain open.
- [ ] Staff/admin capabilities scoped; no user city inference, private contact data exposure or raw browsing-event surveillance.
- [ ] Marketing sends require source/channel opt-in, unsubscribe, rate limit, cost cap and explicit campaign approval.
- [ ] Import limited to public/authorized URLs, no CAPTCHA/login bypass and no image rights fabrication.

## Usability & publishing
- [x] Local mobile directory controls and Atlas no-data action added.
- [x] Local Apify agent prompt and feed title mismatch UI fix added.
- [ ] 320/375/536/desktop and keyboard/landscape browser screenshots free of overflow and obscured actions.
- [ ] Current seller centre official templates compared with generated XLSX; importer fixtures and redacted error logs passed.
- [ ] Homepage live-vs-draft and Deploy Live version/rollback behavior proven before removing controls.
- [ ] Real checkout analytics funnel + wishlist queued/sent/delivered statuses independently verified.
- [ ] Store Brain draft-only wording remains true until an approved sending engine exists.

## Release
- [x] Initial Spec036 17-file code commit 1048224fd and diff review clean; new catalog ACL migration follow-up release still needs commit/push.
- [x] Initial TypeScript and price/admin/feed regression passed; PGlite catalog ACL + consumer role 27/27 passed.
- [ ] Protected fast-forward push, explicit Lovable publish and custom-domain source fingerprint.
- [ ] No P0 security/checkout finding unresolved before "five-star store ready" claim.

## 14 added admin/analytics acceptance checks
- [x] New 14 captured with IDs N01–N14 and original 19 retained (33 combined).
- [x] Join funnel alternative payment statuses and onboarding zero-event semantics clarified in spec.
- [ ] Isolated tests for N01, N02, N04 and N11 source changes.
- [ ] Backend roles/SQL proven for canonical joining vs onboarding and errors, same range/timezone.
- [ ] Login/error event loss and Users tab failure reproducible, staff-safe retry and alerts.
- [ ] Privacy-safe no-city Atlas; never passive background GPS to locate players.
- [ ] All SEO and Article tools tested for draft, preview, publish, safety and content quality.
- [ ] App Icon manifest/favicons/login/splash caches/installation replacement acceptance.
- [ ] Person timeline and client incident drilldown access controls, safe email/FCM alert gating.
- [ ] 320/375/536/desktop role-based mobile screenshots and source/backend/MCP/provider evidence.

- [x] Production root cause of onboarding all-zero chart confirmed: RLS own-event browser query despite 196 real 30d step events and 16 completions.
- [x] Local secure server-authorized analytics event read added without broadening RLS; targeted structural tests passed (5/5).
- [ ] Deployed staff view and CSV counters match live SQL across timezone boundaries; no player access to other users' events.
- [x] Focused source tests: 24/24 first group + 14/14 after secure admin read; TypeScript tsc --noEmit exit 0; diff reviewer zero findings. These are local tests, not production route/role acceptance.
