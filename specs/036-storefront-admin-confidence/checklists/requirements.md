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
