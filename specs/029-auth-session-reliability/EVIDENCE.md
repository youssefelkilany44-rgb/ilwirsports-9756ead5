# Evidence intake — 2026-11-05

## Identity and scope

- GitHub main and Lovable editor both reported `961cde4b3455cd320bb9c9fc33a5327527abeb7c` during this intake. The prior `6384b7691` checkpoint is an ancestor, not current main.
- Public `https://ilwirsports.app/version.json` returned `build: unknown`; the exact deployed SHA cannot be inferred from editor SHA.
- The owner supplied six photos in two ZIPs. They show a generic session error; sign-in and signup screens saying email is verified and redirecting; one chat bubble showing SENDING; and two views of a large gap around the keyboard/action bar. Photos do not establish the cause. Avoid copying account addresses or invitation tokens into evidence.
- The pasted diagnosis is not authoritative: the checked source has CAPTCHA helpers returning true, existing Google/Apple broker calls, an in-app browser banner and existing session section boundaries. None proves production provider health.

## Source and local evidence

1. `982faa376` removed the previously restored revision guard from `src/integrations/supabase/previewAuthStorage.ts`. On base `961cde4b3`, running `src/test/preview-auth-storage-race.test.ts` and `src/test/phase-c-hotfix-1004.test.tsx` produced **4 failed / 11 passed**: three delayed-reply race cases and the guard marker. Normal standalone/non-preview hosts use local storage, so do not attribute the phone failure to this preview-only path without runtime proof.
2. `src/routes/login.tsx` subscribes to auth events and labels confirmed sessions as verified, then its completion callback awaits session/profile state before navigating. The stuck screenshot requires a real reproduction; no root cause is proven.
3. Session sign-in redirects can contain a private invite query (`src/lib/session-access-gate.ts`). `src/routes/login.tsx` passes the full redirect to `track("auth.deeplink_login_landing", ...)`; `src/lib/analytics.ts` buffers, emits and queues event props for database persistence. This is a source-confirmed potential invitation-token exposure. Use synthetic values only to reproduce; whether actual records were persisted was not investigated.
4. Signup and resend in `src/routes/login.tsx` construct an email callback without carrying the intended `next` destination; `src/routes/auth.callback.tsx` reads `next` if present. The email-confirmation private-invite journey therefore needs an end-to-end regression; deployed provider configuration is unverified.
5. `src/routes/sessions_.$sessionId.chat.tsx` updates sending/failed states only after insert resolves. A rejected initial send or retry can leave a pending bubble; an unresolved request can remain pending. Text reconciliation currently matches user/body/time, so blind retries of uncertain outcomes can duplicate or confuse identical messages. See existing Spec 028 FR-028-050 and T070.
6. `src/hooks/use-keyboard-inset.ts` and `src/lib/native-bridge.ts` can both write `--kb-inset`; `src/components/layout/StickyActionBar.tsx` adds it to the action bar offset. Actual device geometry and cause remain unverified.
7. The connected ILWIR tool catalogue exposed `store_create_product_draft`, `store_update_product_draft`, `store_set_variants` and `store_publish_product_with_confirmation`, but did not expose `admin_set_product_payment_rails`. The latter is registered in repository `src/lib/mcp/index.ts`; this does not prove deployed connector parity. Read-only payment health reported sandbox mode and ready, not provider checkout success.
8. Redacted error overview included session-route error groups but withheld enough detail to establish the screenshot's cause. Do not assert the unapplied capacity migration or a null venue caused it.

## 2026-11-05 chat policy review

Read-only live metadata showed that the authenticated `session_chat send participants` INSERT policy is `(user_id = auth.uid() AND is_session_chat_open(...)) OR is_session_host(...) OR has_role(..., 'admin')`. Authenticated INSERT on `user_id` is granted, and the only non-internal table triggers maintain `created_at`; therefore the host/admin branches do not themselves bind the claimed author to the signed-in actor. No chat messages or user records were read or written. Live metadata also showed authenticated UPDATE grants on `session_id` and `kind`, while the UPDATE policy checks only `user_id = auth.uid()`; whether a cross-session move is possible under the complete SELECT/UPDATE policy interaction remains UNVERIFIED and requires an isolated role test. Existing application system-message callers must be traced before any policy change. See T032.

## External references

- [Supabase redirect URL configuration](https://supabase.com/docs/guides/auth/redirect-urls): validate the actual allowed confirmation and OAuth callback destinations.
- [MDN viewport metadata](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/meta/name/viewport): keyboard resizing behavior varies with the viewport configuration; measure the affected environment.
- [Spec Kit 1.3.0 release](https://github.com/github/spec-kit/releases/tag/v1.3.0): latest official release observed during this intake. Local `specify self check` reported CLI 0.16.4 but could not check upstream itself; the repository's initialized template version is separately recorded as 1.1.2. No upgrade was performed.
