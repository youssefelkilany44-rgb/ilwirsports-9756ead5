# Premium Startup, Auth, Deep Link & Install Flow

Fixes the "stuck on skeleton", login bounce, weak invite preview, and missing installed‑app handoff. No backend schema changes — purely client/route logic, plus tightening the well‑known files.

## Root causes (today)

1. **`_tabs.tsx` `beforeLoad` calls `supabase.auth.getSession()` before the session is hydrated from storage** → fresh tab loads sometimes redirect a signed‑in user to `/login`, especially right after opening a WhatsApp link.
2. **`useAuth` never times out** → if `getSession()` hangs (cold network, expired refresh token), `loading` stays `true` forever and `_tabs.index` shows the skeleton indefinitely.
3. **`/invite/$code` does not render the cinematic preview before auth** → it just shows a small "Sign in to accept" card. No host, no players, no venue, no date.
4. **`/login` doesn't honor a `?redirect=` param** → after sign‑in users land on `/` instead of resuming the invite/session deep link (we have `deferred-deeplink.ts`, but only OAuth path replays it).
5. **No installed‑PWA handoff** from external links → WhatsApp/Telegram open the browser; if the user has the PWA installed we should jump into it.
6. **Splash + auth split** → `IntroSplash` is a fixed 2.4s timer; not coupled to "auth ready", so users see splash → blank → skeleton → finally content.

## What we'll build

### 1. Auth core (`src/lib/auth.tsx`, new `src/lib/auth-boot.ts`)
- `useAuth` becomes a tiny consumer of a single **boot context** that resolves in ≤2s:
  - `getSession()` race with a **2s timeout** → if it loses, we treat the user as "anonymous, unhydrated" and unblock the UI; a background refresh continues and flips state when it lands.
  - Persist a `ilwir:auth:last` snapshot (id + expiry, no token) in `localStorage` so we can render an "optimistic signed‑in" shell on the very next cold load while `getSession()` resolves — eliminates skeleton flash.
  - Always set `loading=false` within 2s, no exceptions.
- New `useAuthReady()` hook: `{ ready, user, optimisticUser }`. Routes use `ready` instead of `loading`.

### 2. Route guards (`src/routes/_tabs.tsx`, new `_authenticated` pattern is already on `_tabs`)
- `beforeLoad` no longer calls `getSession()` directly. Instead it awaits `authBoot.ready` (a promise resolved by the boot module within 2s).
- If the optimistic snapshot says "was signed in", let the route render and let queries revalidate; the soft auth‑lapse listener already handles 401.
- Email‑unverified branch keeps current behavior (sign out + redirect to `/login`).

### 3. Premium splash → auth‑aware (`src/components/intro/IntroSplash.tsx`)
- Replace the fixed 2.4s timer with: show until `authBoot.ready` **or** 2s max (whichever is first), then fade.
- Adds neon‑green/gold accents + subtle progress ring during boot. Cinematic only — no auth UI inside the splash.

### 4. `/login` (`src/routes/login.tsx`)
- Read `?redirect=` search param via `validateSearch`.
- On successful sign‑in / OAuth callback, navigate to `redirect ?? "/"`.
- Replay `consumeDeepLink()` if `redirect` is empty but a deep link was stashed.
- Add a "← back" affordance and a subtle "Continuing your invite" banner when `redirect` is present.

### 5. Cinematic invite preview (`src/routes/invite.$code.tsx`)
- When `phase === "ready"` AND `!user`, render the full premium card:
  - Session banner image (from preview server fn — extend `previewShortInvite` shape if needed: title, venue, startAt already present; add host name, joinedCount, vibe, skillLevel — these already live on sessions).
  - Sticky bottom CTA: **"Sign in to join"** → `/login?redirect=/invite/<token>` and also stashes deep link as fallback.
  - Secondary CTA: "Open in app" if installed‑PWA is detected (see §7).
- Authenticated path unchanged (auto‑redeem → session route).

### 6. Premium browser preview for `/join/$slug` and `/session/$slug`
- Make sure both routes render a public premium preview (banner, host, players, venue, date, vibe, skill) without forcing login. Add `?redirect=` CTA identical to invite.
- (If preview server fns don't already exist for these we'll add light read‑only variants using `supabaseAdmin` scoped by slug + `published=true`/visibility flag.)

### 7. Installed‑PWA / app handoff (new `src/lib/app-handoff.ts`)
- Detect:
  - `standalone` display mode (already in `use-pwa-install.ts`)
  - `navigator.getInstalledRelatedApps()` (Android Chrome) → if PWA installed, attempt `intent://…#Intent;scheme=https;package=app.ilwirsports;end;` for native, else just reload inside standalone scope.
  - iOS: rely on Universal Links (AASA already served) — no JS bypass possible; we just show "Open in app" button that uses the canonical https URL (iOS will route to the app if installed).
- Trigger on `/invite/*`, `/join/*`, `/session/*`, `/u/*` entry pages when opened in a normal mobile browser. Surface a single discreet "Open in ILWIR app" pill at the top (not a modal) — premium, not aggressive.

### 8. Tighten well‑knowns
- Note in code that `TEAMID.app.ilwirsports` and the Android SHA‑256 placeholder still need to be filled before universal/app links actually trigger. Leave structure intact; add a `TODO` block + console.warn in dev. (No real fix possible until the iOS/Android apps are signed — flagged for the user.)

### 9. Performance polish
- Add `<link rel="preload" as="fetch" href="/manifest.webmanifest">` and `rel="prefetch"` for `/login` chunk in `__root.tsx` head.
- Router already has `defaultPreload: "intent"` — verify `/invite/$code`, `/login`, `/session/$slug`, `/join/$slug` are listed in the bottom nav prefetch list or have hover‑preload working.

## Files touched

```text
NEW   src/lib/auth-boot.ts
NEW   src/lib/app-handoff.ts
EDIT  src/lib/auth.tsx
EDIT  src/components/intro/IntroSplash.tsx
EDIT  src/routes/__root.tsx           (preloads + boot provider)
EDIT  src/routes/_tabs.tsx            (guard uses authBoot)
EDIT  src/routes/login.tsx            (redirect search param + deep link replay)
EDIT  src/routes/invite.$code.tsx     (cinematic preview when unauthed)
EDIT  src/routes/join.$slug.tsx       (premium public preview + CTA)
EDIT  src/routes/session.$slug.tsx    (premium public preview + CTA)
EDIT  src/hooks/use-pwa-install.ts    (expose app‑handoff hint)
```

No DB migration. No new packages. All TanStack Start + Supabase client + Framer Motion already in‑project.

## Acceptance checks

- Cold open with a valid session: splash ≤ 2s, lands on `/` with content, never the skeleton flash.
- Cold open with no session: splash ≤ 2s, routes to `/login` directly (not skeleton).
- Cold open with broken/expired refresh token: splash 2s timeout fires, lands on `/login`.
- WhatsApp tap on `/invite/<code>` while signed out → cinematic preview card visible immediately → sign in → lands on the session (not `/`).
- WhatsApp tap on `/session/<slug>` on a phone with the PWA installed → "Open in ILWIR app" pill appears; on Android it deep‑links into the standalone app; on iOS the Universal Link routes once AASA fingerprints are real.
- Install sheet still respects cooldown/dismiss/max‑reminders from existing `pwa_install_config`.