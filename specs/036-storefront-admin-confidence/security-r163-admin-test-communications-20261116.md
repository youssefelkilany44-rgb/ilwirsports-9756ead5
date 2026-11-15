# Spec036 R163 — remediation of three externally abusable admin test actions (16 Nov 2026 MYT)

Source evidence from owner's five Lovable Security warnings:
1. Sample wishlist emails: sendWishlistAlertPreview accepted any recipientEmail from client after admin role check, triggering an external email provider. Fix: require session-auth current admin ID, confirmed own email matching request, fail before external send; admin UI preloads current confirmed inbox and renders read-only address. Existing own-inbox marketing test was already restricted and remains unchanged.
2. Deep-link test pushes: sendDeepLinkTestPush checked admin and route existence but sent to any user-provided FCM token. Fix: verify exact token currently belongs to current admin in fcm_tokens before creating campaign/history or contacting FCM.
3. Bland paid AI test calls: placeAdminTestCall allowed arbitrary E.164 phone up to 5/24h. Fix: require own profile.phone_verified_at and exact E.164 match to verified own profile phone before the test call audit insert/Bland request. UI shows own verified profile phone read-only; existing five-per-day cap unchanged.

- [x] B: Target ownership checks precede all provider calls and writes; no extra privileges, no session record modifications, no new provider configuration. Clear blocked reasons but do not leak token or phone.
- [x] B: 12/12 focused deep-link/test-communication tests passed; pure source contract tests + existing deep-link UI/refusal tests.
- [ ] C: Full 8GB TypeScript/protected release guard, PR review/merge, exact Lovable import and publish, four-width browser QA; no live communication initiated.
- [ ] D external: Properly approved admins with confirmed phone/email and registered own FCM device can perform an explicitly owner-authorized real delivery test later; no paid/unsolicited test calls in this release.
- [ ] Other two warnings: revoked invite may have independent joined membership; current has_session_invite SQL checks revoked_at and expiration, but full RLS and read-path security test needed. Spreadsheet formula injection needs exporter-specific CSV/XLSX fixture validation across target spreadsheet software; shared csvSafeCell exists, but scanner pointed at venues.functions.ts without a visible CSV export. Not automatically dismissed or force-fixed.

These warnings are actionable, not blanket "Fix all". Keep tests read-only, no impersonation, no false delivery claims.
