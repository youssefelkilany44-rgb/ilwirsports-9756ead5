
# Phase 5 — Authentication System

## Scope

Harden the existing Supabase auth scaffold into a complete, production-grade auth flow. Remove Apple, add OTP + password reset, gate the app behind a route guard, and persist onboarding to the `profiles` table.

## 1. Provider configuration

- `configure_social_auth`: enable `google`, disable `apple`. Keep email enabled.
- `configure_auth`: keep `auto_confirm_email: false` (require verification), `password_hibp_enabled: true` (leaked-password protection), `disable_signup: false`, `external_anonymous_users_enabled: false`.

## 2. Login screen rewrite (`src/routes/login.tsx`)

Replace the current 3-button layout with a tabbed flow:

- **Tab: Sign in** — email + password, "Forgot password?" link, "Continue with Google" button.
- **Tab: Sign up** — email + password (min 8, zod-validated) + display name; sends verification email (`emailRedirectTo: ${origin}/auth/callback`).
- **Tab: OTP** — email field → `signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo } })` → 6-digit code entry using existing `InputOTP` component → `verifyOtp({ email, token, type: 'email' })`.
- Remove all Apple UI + `signInApple` handler.
- Google: keep `signInWithOAuth('google', { redirectTo: ${origin}/auth/callback })`.
- All inputs validated with zod; errors via `sonner` toast.

## 3. New routes

- `src/routes/forgot-password.tsx` — email field → `resetPasswordForEmail(email, { redirectTo: ${origin}/reset-password })`.
- `src/routes/reset-password.tsx` — public route, detects `type=recovery` in URL hash, calls `updateUser({ password })`.
- `src/routes/auth.callback.tsx` — handles OAuth/verification redirect, then routes to `/onboarding` (if profile incomplete) or `/`.

## 4. Route protection

Convert the existing `_tabs` layout into an `_authenticated` guard pattern:

- Create `src/routes/_authenticated.tsx` (pathless layout) with `beforeLoad` checking `supabase.auth.getUser()`; redirect to `/login?redirect=...` if missing.
- Move tabs under it: rename `_tabs.*.tsx` → `_authenticated/_tabs.*.tsx` (or nest `_tabs` as a child layout of `_authenticated`).
- `onboarding.tsx` also moves under `_authenticated` (must be signed in to onboard).
- Public routes: `/login`, `/forgot-password`, `/reset-password`, `/auth/callback`.

## 5. Onboarding persistence

Currently `src/routes/onboarding.tsx` is a UI-only flow. Wire it up:

- On final step submit, write to `profiles` (display_name, username, jersey_size, location, skill_level) and `user_sports` (selected sports).
- Add `onboarding_completed boolean default false` column to `profiles` via migration.
- `_authenticated.tsx` `beforeLoad` additionally checks `onboarding_completed`; if false and route ≠ `/onboarding`, redirect to `/onboarding`.

## 6. Session persistence & state

- Already configured (`persistSession: true, autoRefreshToken: true` in client).
- Update `src/lib/auth.tsx` to expose `profile` (current user's `profiles` row) loaded reactively, used by `TopBar`/`Profile` page.
- Add `signOut` action wired into Profile screen.

## 7. Database migration

```sql
alter table public.profiles
  add column if not exists onboarding_completed boolean not null default false,
  add column if not exists jersey_size text,
  add column if not exists location text,
  add column if not exists skill_level text;
```

(Re-check existing schema before running — only add what's missing.)

## Technical notes

- Auth state: keep `onAuthStateChange` listener mounted before `getSession()` (already correct).
- Zod schemas live in `src/lib/validators/auth.ts`.
- All redirect URLs use `window.location.origin` so they work across preview + production.
- HIBP check is enabled, so weak/leaked passwords return an error — surface via toast.
- No Apple references remain anywhere (login UI, configure_social_auth, copy).

## Out of scope (future phases)

- Phone/SMS OTP (only email OTP this phase)
- 2FA / MFA
- Admin role assignment UI
- Session listing/revocation UI

## Files touched

```
supabase/migrations/<new>.sql            (profiles columns)
src/routes/login.tsx                     (rewrite, no Apple)
src/routes/forgot-password.tsx           (new)
src/routes/reset-password.tsx            (new)
src/routes/auth.callback.tsx             (new)
src/routes/_authenticated.tsx            (new guard)
src/routes/_authenticated/_tabs.*.tsx    (moved from src/routes/_tabs.*)
src/routes/_authenticated/onboarding.tsx (moved)
src/lib/auth.tsx                         (add profile + onboarding state)
src/lib/validators/auth.ts               (new, zod schemas)
```
