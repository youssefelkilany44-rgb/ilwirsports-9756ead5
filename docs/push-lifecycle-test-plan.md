# Push Notification Lifecycle — Test Plan (v1)

End-to-end coverage from **permission grant → FCM token issuance → DB persist →
campaign dispatch → client receive → badge update**.

Build target: `r26-push-onboarding`.

---

## 1. Manual smoke (preview build, single device)

1. Sign up a fresh user, complete onboarding.
   - **Expect**: Browser permission prompt appears ~400ms after the "welcome"
     toast (gated by `requestPushPermission` in `src/routes/onboarding.tsx`).
   - **Expect**: After grant, `analytics_events` has a `push_permission_prompted`
     row with `source=onboarding,result=granted`.
2. Query `fcm_tokens` — one row for the new user, `platform` reflecting the
   device, `last_seen_at` within seconds.
3. Send a test push from the admin campaign tool to that user.
   - **Expect**: System notification appears within ~5s.
   - **Expect**: `notification_history` row inserted with `status=delivered`.
   - **Expect**: TopBar bell badge increments immediately (realtime INSERT
     handler), in-app toast appears with title/body/Open action.
4. Open the notification.
   - **Expect**: `notification_history.opened_at` stamped; badge decrements via
     UPDATE realtime handler.

## 2. Automated checks

| Layer | File | What it covers |
| --- | --- | --- |
| Unit | `src/test/fcm-persist-token.test.ts` _(new)_ | `persistToken` upserts to `fcm_tokens` with platform + user_agent + last_seen_at |
| Unit | `src/test/topbar-badge-realtime.test.tsx` _(new)_ | TopBar increments badge on INSERT payload, decrements when `opened_at` flips |
| Integration | `src/test/onboarding-push-prompt.test.tsx` _(new)_ | Onboarding completion calls `requestPushPermission` when permission state is `default` and emits analytics |
| E2E | `e2e/push-lifecycle.spec.ts` _(new)_ | Mocked Notification + FCM token: signup → onboarding → grant → expect `fcm_tokens` row + bell badge bump after seeded `notification_history` insert |

## 3. Server-side dispatch checks

- `supabase--read_query` after each preview deploy:
  ```sql
  SELECT count(*) FROM fcm_tokens WHERE last_seen_at > now() - interval '1 day';
  SELECT count(*) FROM notification_history WHERE delivered_at > now() - interval '1 day';
  ```
  Both should be non-zero after the first daily active user with push enabled.
- `supabase--server-function-logs` filter `fcm` — surface any `getToken failed` /
  `persist failed` console warnings shipped from the client.

## 4. Failure modes to assert

| Scenario | Expected behaviour |
| --- | --- |
| Browser denies permission | `push_permission_prompted` logged with `result=denied`; no `fcm_tokens` write; bell still works for in-app rows |
| Lovable preview iframe | `getDeviceToken` short-circuits (no SW register, no toast, no token row) |
| User switches account | `bootFcmAfterAuth` clears cached token + re-persists for new `user_id` |
| `notification_history` realtime drops | Next page nav refetches via initial `count()` seed |

## 5. Gatekeeper checklist before sign-off

- [ ] `fcm_tokens` row count > 0 after the next preview sign-in.
- [ ] TopBar badge updates within 2s of a test campaign dispatch.
- [ ] `notification_history.opened_at` stamping decrements the badge.
- [ ] No client errors filed under fingerprint `fcm.persist` or `fcm.getToken`
      in `client_errors` for 24h post-deploy.
