# Phase A / SpecKit clarify — recorded owner decisions and bounded assumptions

## Resolved by explicit user comments / existing constitution
- 104.50 vs 110.00: same kit; display only approved price benefits, not a second SKU. Source code shows package `MemberPrice` local 5% Pro estimate, sticky validated `payableGoodsCents` or list fallback. Fix does not alter database prices.
- Future-ready pricing: variant, quantity, account tier, first-purchase, XP, promo/reward, shipping and custom printing must resolve in a **single server quote**. Compare-at catalog list versus checkout discount are distinct.
- Store: Malaysia MY shipping free without minimum today; other country rates preserved/editable through MCP from Spec 035.
- User admin area: mobile fit, truthful global users and privacy thresholds; not an instruction to geolocate 140 unknown cities by inference.
- Import URL to draft before publication, source factual fields and licensed media only; no automatic scraping of blocked private pages.
- Store Brain automation proposed for future roadmap, **not authorization to send live email/push/WhatsApp to current users**. Opt-in/approval and unsubscribe required.
- Requested removal of global Deploy Live: propose contextual guarded publish controls on publishing surfaces only. Do not delete the existing snapshot/rollback state model without replacement.
- All 19 annotation intents recorded individually; cannot claim finished by a task checklist without isolated tests and live-browser proof.

## Explicit uncertainties / dependency gates
- TikTok Seller Centre MY and Shopee official versioned category template files require owner-provided authorized test template or direct official seller download; existing repository labels templates provisional.
- A specific Apify Actor/dataset id or real product URL not supplied. Validate with seeded fixtures and a rights-cleared public demo, never invent a source or seller account.
- Terms `Glitching AI`, `Kopi`, `Bindo` are not grounded enough to name an integration; research and ask for exact URLs only if implementing those optional connectors.
- Preferred email/push/WhatsApp provider, marketing consent schema, automation budgets, and active customer audience must be established before enabling sends.
- Real live HitPay transaction, hosted seller XLSX upload, and sending customer notifications require separate owner approval/test accounts. Do not do them as incidental QA.
- Admin user activity view needs retention and purpose/role definition; distinguish staff support audit logs from invasive recording.

## 9 November 2026 — clarification of the additional 14 annotations

1. "Join Funnel" describes canonical session participants and their payment/attendance outcomes, not sign-up. Payment not started/pending/approved/rejected are mutually exclusive states. Do not draw drop arrows between them; attendance is not proof of no-show without check-in data.
2. "Onboarding Funnel" counts browser `onboarding_step_viewed` and `onboarding_completed` events; `profiles.onboarded` is authoritative status. Zero browser events can be a coverage gap. No retrospective synthetic events.
3. "Shopify live map" is a visual inspiration, not a request to surveil players. Shopify describes IP-based approximate visitor location that can be wrong for VPN/bot users. Consent and data minimization apply, and precise background GPS is not enabled by admin fiat.
4. "Humanizer" is an editorial skill for natural prose, not a running backend service or substitute for original evidence, sources, author review, and Google people-first quality.
5. "App icon immediately published" is an unverified claim: branding admin stores assets and version hash; main app references fixed /manifest.webmanifest, /apple-touch-icon.png and /icon-512.png. Update actual public resolution and installed cache before claiming replacement.
6. "Every user click/error" is not a blanket recording instruction. Use defined consented events, server failures, audit trail, first-party support and per-user occurrence logs with retention, staff-only access and no raw sensitive message bodies, GPS or keystroke capture.
7. Admin email and FCM error alerts are approved as a feature concept, not permission to immediately notify all administrators or existing users. Thresholds, recipients, provider, opt-out and budgets need review before activation.
8. User says "GPT 2.6" while project stack employs other available models; do not promise or silently swap to a model that isn't connected. Prioritize reproducible evidence and supported model/provider APIs.
