# PRD — Auth, Onboarding & Profile

**Owning specs**: 001, 017, 020, supabase-env-hotfix | **Status**: shipped
**Code anchors**: `src/integrations/supabase/previewAuthStorage.ts` (A-B-A guard, protected), `src/lib/ssr-error-sanitizer.ts` (protected), `lovable.auth.signInWithOAuth` broker, profile sensitive-fields RPC (migration `20261012090000_restore_profile_sensitive_fields_rpc.sql`), `src/lib/i18n.tsx`

## 1. Goal

One sports identity (Constitution XII): fast sign-in (email/OAuth), short onboarding, profile that respects privacy, in the user's language and direction.

## 2. Journeys

1. Visitor → sign up (email or Google via Lovable broker) → callback → session refresh.
2. Onboarding: name, city, sports, level → legal consent → first recommendation.
3. Profile: public fields vs private (`profiles_private`, sensitive-field RPC); language settings (7 locales: en, ms, ar, id, tr, ur, fr; ar/ur RTL).
4. Account recovery; suspension notice.

## 3. Requirements

- AP-1 Locale per request/app instance; SSR `lang`/`dir` correct on first paint (021 FR-001/002).
- AP-2 Private contact fields never in public views, admin journey, or logs.
- AP-3 A-B-A token-refresh guard must stay (CI-enforced, 021 FR-035).
- AP-4 OAuth callback/session refresh verified separately from sign-in.

## 4. Metrics

Signup → onboarding complete ≥ 75%; locale leak 0/50 mixed requests; auth-lapse silent failures 0.

## 5. Open items

MCP OAuth 401 (D-057).
