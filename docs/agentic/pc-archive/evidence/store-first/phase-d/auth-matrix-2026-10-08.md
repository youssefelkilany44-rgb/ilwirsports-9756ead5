# ILWIR SPORTS — Auth scenario matrix (Google / Apple / email) — 2026-10-08

Author: investigator (team gstack-phase-cd-audit-1005). This was a read-only audit: no code edits, no pushes, SELECT-only SQL, no real credentials, no Lovable agent.
Worktree `_codex_work/phase-c-0929`, main = `ce157030b`. Clock: DB `now()` = 2026-10-07 16:49 UTC.

## 0. Ground truth (verified)

| Fact | Evidence |
|---|---|
| **Production already serves `3a17ffe1c`**, which **includes 819bfee15** (the OAuth fix). This contradicts the brief, which said production was on 3d4464b16. | `/version.json` build=3a17ffe1c, timestamp 1791382922 = 2026-10-07 14:22 UTC. `git merge-base --is-ancestor 819bfee15 3a17ffe1c` → true. The live bundle `/assets/auth.callback-CqOOv1pL.js` contains `"broker token setSession failed"`, a string that only exists in 819bfee15. |
| Enabled providers | Public `GET mvsmlwgemeyhdeaecimf.supabase.co/auth/v1/settings` → external enabled = **apple, google, email**; `disable_signup=false`; **`mailer_autoconfirm=true`**; phone_autoconfirm=false; sms_provider=twilio |
| How OAuth works | All Google/Apple sign-in goes through the **Lovable broker**: `/~oauth/initiate` → 302 `oauth.lovable.app/initiate` → 302 to Google (PKCE S256) or Apple (`response_mode=form_post`) → the broker redirects back to our `redirect_uri` carrying `access_token` + `refresh_token`. Code: `node_modules/@lovable.dev/cloud-auth-js@1.1.2 dist/index.js` (`createAuth`), `src/integrations/lovable/index.ts:16-39` |
| Supabase-native OAuth is NOT configured | `GET /auth/v1/authorize?provider=google` → **400 `"Unsupported provider: missing OAuth secret"`** |
| Broker redirect_uri allowlist | 302 for `https://ilwirsports.app/*` (with or without query), `https://www.ilwirsports.app/*`, and `lovable://oauth-callback`. **400** for `evil.example`, `ilwirsports.lovable.app`, `https://localhost`, `capacitor://localhost`, and `com.ilwirsports.app://` |
| Root cause behind the owner's photos (DB) | Across all time, **44 broker-created sessions** (`user_agent=Go-http-client/2.0`) for Google/Apple users have **refreshed_at = NULL on 44 of 44**. Non-broker OAuth sessions (old flow, last one 2026-09-15) refreshed on 24 of 24. So the browser never adopted a single broker session. The newest Google user (12:25 UTC 10-07) and Apple user (10:37 UTC) are both `onboarded=false`, and each made 2 sessions within 2 minutes (a retry). All of this is before the 14:22 deploy. This is consistent with the 819bfee15 diagnosis (supabase-js drops tokens that arrive without `expires_in`/`token_type`: `GoTrueClient.js:3066-3068`). |
| Real sign-ins since the fix went live | **0** (the last broker session is 12:46 UTC, before the 14:22 deploy). The fix is **UNVERIFIED live**, not failing. |

## 1. Google & Apple

| # | Scenario | Result | Evidence |
|---|---|---|---|
| G1 | New user, Google, mobile Chrome (owner's case) | **UNVERIFIED (fix deployed, 0 real attempts since)**. Before the deploy: **FAIL** (44/44 sessions never adopted). | `auth.callback.tsx:49-68` reads the broker tokens and calls `setSession`; the unit tests `oauth-callback-broker-tokens.test.ts` (7) pass. Post-deploy proof SQL is in §5 |
| G2 | New user, Apple | Same as G1 | Same code path; the broker supports Apple (302 to appleid.apple.com) |
| G3 | Returning Google/Apple user | UNVERIFIED (same path) | — |
| G4 | Existing **email** user signs in with Google using the same address | **PASS (auto-link)** | DB: 2 users have `email+google` identities. **SECURITY RISK** (see F4): with `mailer_autoconfirm=true`, anyone can pre-register a victim's Gmail with a password, and the later Google login links into the attacker's account |
| G5 | User cancels at consent / `?error=access_denied` | **PASS (live)** | Playwright: `/auth/callback?error=access_denied…` → `/login` with the alert "Sign-in was cancelled. You can try again anytime." `auth.callback.tsx:28-38`, `login.tsx:156-179` |
| G6 | Callback with no params | **PASS (live)** | After about 8 s → `/login` "We couldn't establish a session." Telemetry row `oauth-callback / no session after OAuth redirect` was written (negative control proving the reporter works) |
| G7 | Callback with an invalid `?code=` | **PASS (live)** | → `/login` alert "invalid request: both auth code and code verifier should be non-empty" (raw provider text, acceptable) |
| G8 | Callback with a **malformed token** in the fragment or query | **FAIL (live): stuck forever on the LOADING spinner** | Playwright `fakefrag` and `fakequery`: the final URL stays `/auth/callback`, with pageerror `Invalid UTF-8 sequence`. `decodeJWT` throws a non-AuthError, which `_setSession` rethrows (`GoTrueClient.js:2849-2853`). `go()` at `auth.callback.tsx:22-123` has no try/catch, so it never navigates. → **F2** |
| G9 | Open redirect via `next` / `redirect` | **PASS** | `next=//evil.example` falls back to "/" (`redirect-allowlist.ts:12-33`, 8 tests pass). The live `login?redirect=//evil` value is dropped by `validateSearch` (`login.tsx:109-113`). The broker itself 400s a foreign redirect_uri |
| G10 | `next` preserved across the round trip | PASS (static) | `login.tsx:324-327` puts `next` into the redirect_uri, and the broker accepts a query-bearing redirect_uri (302). `auth.callback.tsx:44-45,113-121`. Risk: `navigate({to: dest, search:true})` keeps the scrubbed `?next=` search on the destination, and a `dest` containing `?` goes through path interpolation (**UNVERIFIED**) → F6 |
| G11 | Popup vs redirect | PASS | On a top-level window, the lib always uses a full-page redirect. Popup/web_message is used only inside an iframe (Lovable preview) (`cloud-auth-js` `if (!isInIframe) window.location.href=…`) |
| G12 | Callback opened in **another browser** (copied link) | Works, but there is **no state check** (login CSRF) | Tokens are self-contained and `state` is never verified by our callback. A crafted `/auth/callback#access_token=<attacker>&refresh_token=…` silently signs a victim into the attacker's account, replacing any current session (`auth.callback.tsx:49-56`). MEDIUM, **UNVERIFIED exploit**. → F7 |
| G13 | **Instagram / Facebook / TikTok in-app webview** | **FAIL (static)** | Google refuses OAuth in embedded webviews (`disallowed_useragent`). `/login` has **0** in-app detection (`grep detectInAppWebView src/routes/login.tsx` = 0), although the helper exists at `src/lib/external-open.ts:94-99`. Apple is usually fine. → F5 |
| G14 | WhatsApp in-app browser | UNVERIFIED (Android WhatsApp opens Chrome Custom Tabs, which are fine; iOS uses SFSafariViewController, which is fine) | — |
| G15 | PWA standalone (Android) | UNVERIFIED | Manifest `scope:"/"`, `display:standalone`. The same-origin initiate → out-of-scope broker → in-scope callback should return into the PWA. Needs a device |
| G16 | PWA standalone (iOS) | UNVERIFIED / known risk | If the flow leaves for Safari, the tokens land in Safari's storage, not the PWA's |
| G17 | **Capacitor native build** | **FAIL (static), if shipped** | `capacitor.config.ts`: `webDir: dist/client` with no `server.url`, so the app's origin is `capacitor://localhost` / `https://localhost`. `login.tsx:326` uses `window.location.origin`, and the **broker 400s both**. The `appUrlOpen` handler exists (`native-bridge.ts:201-208`), but there is no `@capacitor/browser` and no `android/`/`ios/` folder in the repo. `/.well-known/assetlinks.json` holds the **placeholder** fingerprint `AA:BB:CC…` with package `app.ilwirsports` (≠ `com.ilwirsports.app`); the AASA has `TEAMID.` placeholders. App Links / Universal Links therefore cannot verify. |
| G18 | iOS Safari ITP | Known limitation | The session lives in localStorage (`client.ts:25`). Safari caps script-written storage at 7 days without interaction, so returning web users may be signed out. Not fixable client-side |
| G19 | Session refresh after expiry | PASS (static) | `autoRefreshToken:true` (`client.ts:27`); `SessionExpiredSheet.tsx:74-89` re-auths via `/auth/callback?next=<current path>` |
| G20 | **/admin/login → "Continue with Google"** | **FAIL (live-proven backend)** | `admin.login.tsx:87-97` calls **`supabase.auth.signInWithOAuth`** (Supabase-native), and Supabase answers **400 "missing OAuth secret"**. Staff Google login cannot work. → F3 |
| G21 | **Settings → Connections → Connect Google** | **FAIL (static)** | `settings.account.connections.tsx:36-46`: `redirect_uri = /settings/account/connections`. That page never reads the broker tokens (0 refs to `setSession`/`readCallbackTokens`), so the tokens sit in the address bar and history and nothing happens. It is also a *sign-in*, not `linkIdentity`. → F3 |

## 2. Email

| # | Scenario | Result | Evidence |
|---|---|---|---|
| E1 | Sign-up | **PASS, but the copy is wrong** | `mailer_autoconfirm=true`, so `signUp` returns a session right away. `login.tsx:263-271` (onAuthStateChange) shows the success scene and then onboarding. But `login.tsx:552-554` then sets `verification=pending` and toasts **"We sent a 6-digit code to your email"**, and no email is sent. The OTP box (`:761-790`) appears briefly. → F8 |
| E2 | Confirmation link target | N/A while autoconfirm is on | `emailRedirectTo = https://ilwirsports.app/auth/callback` (`login.tsx:502`, `auth-origin.ts:13-21`). If autoconfirm is turned off: the default `flowType` is implicit (`GoTrueClient.js:21`), so the link lands with `#access_token&expires_in&token_type`. supabase-js auto-detect plus our `readCallbackTokens` both handle it. **The signup template contains only a link, no 6-digit code** (`email-templates/signup.tsx:14-44`), yet the UI asks for a code |
| E3 | Magic link / OTP sign-in | Not offered in the UI | No `signInWithOtp` call. A magic-link template exists (webhook.ts:49-55) |
| E4 | Password reset request | PASS (static) | `forgot-password.tsx:66-67` uses `redirectTo …/reset-password`. Rate-limit errors show raw `error.message` (`:70`) |
| E5 | Reset link expired or used | **PASS (live)** | `/reset-password#error=access_denied&error_code=otp_expired…` → "Link expired" screen (`reset-password.tsx:73-83`) |
| E6 | Valid recovery link → set new password | PASS (static) | Handles the PASSWORD_RECOVERY event, `?code=` PKCE, and implicit hash; 6 s timeout to the invalid screen (`reset-password.tsx:85-119`); `updateUser` (`:149`). Whether Supabase's redirect allowlist includes `/reset-password` is **UNVERIFIED** (admin setting, not public) |
| E7 | Wrong password | PASS | "Incorrect email or password." under the password field (`login.tsx:211-212,442-447`) |
| E8 | Unconfirmed email → resend | PASS (static), unreachable while autoconfirm is on | `login.tsx:379-407`, 60 s client cooldown plus hourly cap |
| E9 | Email signup when the address already exists via Google | PASS (static) | Identities [] detection → "An account with this email already exists. Try signing in, or use Forgot password." (`login.tsx:539-548`) |
| E10 | Rate-limit copy | PASS on sign-in (`login.tsx:223-224`); raw text on reset/resend (`forgot-password.tsx:70`, `login.tsx:399`) | — |
| E11 | `/signup` alias | PASS (live) | → `/login?tab=signup` |

## 3. Post-auth gates

| # | Scenario | Result | Evidence |
|---|---|---|---|
| P1 | New OAuth user goes to onboarding | PASS (static) | `auth.callback.tsx:108-116` → `resolveNextStep` returns `/onboarding` when `onboarded=false` and there is no `next`. Test `oauth-onboarding-default.test.ts` (5) passes |
| P2 | New user who came from a PDP or session (`next` present) | By design, `next` **wins over onboarding** | `next-step.ts`: the safeRedirect branch runs before the `onboardingComplete===false` branch. Phone/onboarding is enforced later by route guards (`onboarding.phone.tsx:7-16`). Confirm this is intended |
| P3 | Return to the product or session | PASS (static) | `deep-link-post-login.test.ts` (13) passes |
| P4 | Sign-out clears storage; preview A-B-A guard | PASS | `previewAuthStorage.ts:80-84,93-107` revision guard; `preview-auth-storage-race.test.ts` (5) passes; `_tabs.tsx:103` goes to /login on SIGNED_OUT. Gap: no `queryClient.clear()` on sign-out anywhere (grep), so on a shared device user B may briefly see user A's cached queries (**UNVERIFIED** impact) |
| P5 | Paywall / membership gate after login | Not auth-specific; not re-tested | — |

## 4. Side finding: regression from 3a17ffe1c (live)

The `/admin*` cold load now **returns HTTP 500** with the 1,544-byte "This page didn't load" page (`error-page.ts`, manual "Try again" only) on about 30% of requests. Measured 10-07 ~16:55 UTC:
- `/admin/login`: 2/8
- `/admin/store/products`: 3/8
- `/admin`: 0/8
- `/login` and `/auth/callback`: 0/8 each

Likely cause (code-read, **UNVERIFIED** by log): `client-only-shell-guard.ts:40` `await res.text()` rejects on the stream that React #391 aborted. That throw escapes to `server.ts:251` catch → `brandedErrorResponse()` (500), so the retry loop and `RELOAD_FALLBACK` never run.

## 5. Post-deploy proof SQL (run after the next real Google/Apple sign-in)

```sql
-- a broker session that the browser adopted gets refreshed within ~1h; onboarding then completes
SELECT s.created_at, s.refreshed_at, i.provider, p.onboarded
FROM auth.sessions s JOIN auth.identities i ON i.user_id=s.user_id AND i.provider IN ('google','apple')
LEFT JOIN public.profiles p ON p.id=s.user_id
WHERE s.user_agent ILIKE 'Go-http-client%' AND s.created_at > '2026-10-07 14:22:00+00' ORDER BY 1 DESC;
SELECT message, context, created_at FROM public.client_errors WHERE source='oauth-callback' AND created_at > '2026-10-07 17:00:00+00';
```
Note: the two `oauth-callback` rows at 16:43 and 16:44 UTC on 10-07 came from **this audit's probes** (no-params and bad-code), not real users.

## 6. Fixes, ranked (exact and minimal)

**F1 (P0, admin 500, from §4)**, `src/lib/client-only-shell-guard.ts:40`:
```ts
let html = "";
try { html = await res.text(); } catch { html = ""; }   // aborted #391 stream → treat as truncated, retry
```
Also wrap `render()` at `:53`: `try { res = await render(); } catch { continue; }` (keep the `attempt` bound). Test: render a `Response` whose `ReadableStream` errors, and expect a retry, then RELOAD_FALLBACK with 200.

**F2 (P1, callback can hang forever)**, `src/routes/auth.callback.tsx`:
- At `:56`: `let setErr; try { ({ error: setErr } = await supabase.auth.setSession(brokerTokens)); } catch (e) { setErr = e as Error; }` and branch on `setErr`.
- At `:123`: replace `go();` with `go().catch((e) => { void reportClientError({ source: "oauth-callback", message: "callback crashed", context: { err: String(e).slice(0,120) } }); navigate({ to: "/login", search: { oauth_error: "callback_crashed" } }); });`

**F3 (P1, two broken Google entry points)**
- `src/routes/admin.login.tsx:87-97`: replace the `supabase.auth.signInWithOAuth` call with:
  ```ts
  const cb = new URL("/auth/callback", window.location.origin);
  cb.searchParams.set("next", search.redirect && isSafeInternalPath(search.redirect) ? search.redirect : "/admin");
  const r = await lovable.auth.signInWithOAuth("google", { redirect_uri: cb.toString() });
  if (r.error) toast.error(r.error.message);
  ```
- `src/routes/settings.account.connections.tsx:39-41`: `redirect_uri: window.location.origin + "/auth/callback?next=" + encodeURIComponent("/settings/account/connections")`. Better: hide "Connect Google", because the broker cannot `linkIdentity`. It signs in, and only auto-links when the Google email equals the account email.

**F4 (P1 security, owner setting)**: turn **off** `mailer_autoconfirm` (Lovable Cloud → Auth → email confirmations) to stop account pre-hijack through Google auto-linking. If you do, also fix E2/F8 copy: either add `{token}` to the signup template, or change the UI to "Check your email for a verification link".

**F5 (P1 conversion, in-app browsers)**, `src/routes/login.tsx` near `:832`: `const inApp = detectInAppWebView(navigator.userAgent);`. When inApp is truthy, show a banner "Google sign-in is blocked inside Instagram/Facebook. Open in your browser" with an `openExternal(location.href)` button (`external-open.ts:125`), and keep Apple/email visible. Check the actual signature of `detectInAppWebView` at `external-open.ts:94`.

**F6 (P2)**, `auth.callback.tsx:117-121`: `navigate({ href: dest, replace: true })`. This stops carrying the stale `?next=` and the `/auth/callback` history entry, and handles a `dest` that contains a query.

**F7 (P2 security, login CSRF)**: before `signInWithOAuth`, `sessionStorage.setItem("ilwir:oauth_nonce", n)` and add `&n=<n>` to the redirect_uri (the broker accepts a query; verified 302). In the callback, if broker tokens are present and `n` doesn't match the stored nonce, refuse and route to `/login?oauth_error=state_mismatch`. Trade-off: this breaks the "finish in another browser" case. Decide with the owner.

**F8 (P3)**, `login.tsx:549`: insert `if (data.session) return; // autoconfirm: the SIGNED_IN success scene navigates` before `setVerification({state:"pending"…})`.

**F9 (native, only if a Capacitor app ships)**: set `server.url: "https://ilwirsports.app"` in `capacitor.config.ts` (so the origin is allowlisted by the broker), or open OAuth in `@capacitor/browser`. Replace the placeholder assetlinks fingerprint and package (`com.ilwirsports.app`) and the AASA `TEAMID`.

## 7. Method

- curl on the live site (`/version.json`, the bundle, `/~oauth/initiate`, `oauth.lovable.app/initiate` with `redirect_uri` variants, Supabase `/auth/v1/settings` and `/authorize`).
- Playwright chromium-1243 headless, Pixel-8 UA, 10 scenarios, no credentials. Screenshots are in `%TEMP%/authp/*.png`.
- Lovable `query_database`, SELECT only (auth.identities, auth.sessions, client_errors, profiles).
- vitest: 6 auth suites, **41/41 pass** (oauth-callback-broker-tokens 7, oauth-callback-session 3, oauth-onboarding-default 5, redirect-allowlist 8, preview-auth-storage-race 5, deep-link-post-login 13).
- Static read of `login.tsx`, `auth.callback.tsx`, `oauth-callback-*.ts`, `reset-password.tsx`, `forgot-password.tsx`, `admin.login.tsx`, `settings.account.connections.tsx`, `SessionExpiredSheet.tsx`, `next-step.ts`, `client.ts`, `previewAuthStorage.ts`, `capacitor.config.ts`, `native-bridge.ts`, `server.ts`, `client-only-shell-guard.ts`, and auth-js `GoTrueClient.js`.
- Skills loaded: **none** (the Skill tool was not invoked; gstack-investigator persona only).
