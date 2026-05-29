# ILWIR Sports — Install, PWA & Branding Control Center

A phased build. Each phase is independently shippable. Motion stays static-premium (one-shot transitions only — no looping glows, energy rings, shield pulses, or light sweeps). Service Worker runs **only in production**, never in Lovable preview, dev, or Capacitor.

---

## Phase 1 — PWA infrastructure (foundation)

**Goal:** install + update detection works in published builds, zero impact on preview/dev/Capacitor.

- Add `vite-plugin-pwa` with `registerType: "autoUpdate"`, `devOptions.enabled: false`.
- Runtime guard in `src/main.tsx`: skip SW registration when
  - inside an iframe, OR
  - hostname matches `id-preview--*`, `*.lovableproject.com`, `localhost`, OR
  - running inside Capacitor (`window.Capacitor` present).
- Workbox config:
  - `NetworkFirst` for HTML navigations (3s timeout) — prevents stale shell.
  - `CacheFirst` only for hashed static assets (JS/CSS/fonts/images from `/assets/`).
  - **Never cache** Supabase API calls, auth, `/api/*`, live match data — explicit `denylist`.
  - `navigateFallbackDenylist`: `/api/`, `/~oauth`, `/admin/`.
- Manifest: `display: "standalone"`, `start_url: "/"`, theme/background from design tokens.
- Ship a kill-switch SW at `/sw.js` fallback path so we can disable later without bricking installed clients.

## Phase 2 — Install prompt system

**Goal:** premium, configurable, non-intrusive install card.

- `usePWAInstall()` hook: captures `beforeinstallprompt`, detects iOS (manual A2HS instructions), detects already-installed (`display-mode: standalone`).
- `<InstallPromptCard/>` — bottom sheet on mobile, dialog on desktop.
  - Headline / subtitle / 5 benefit bullets as specified.
  - **Static premium motion only:** sheet slide-in on mount, scale-tap on buttons. No emerald ring, no shield pulse, no gold sweep.
  - "Install Now" → triggers native prompt or shows iOS A2HS guide.
  - "Continue in Browser" → dismiss + remember.
- Trigger engine reads `pwa_install_config` table:
  - `trigger_mode`: immediate / after_seconds / after_pageviews / every_visit
  - `delay_seconds`, `pageview_threshold`
  - `platform_filter`: all / mobile / ios / android
  - `aggressive_mode`: bool — re-show every visit until installed
  - `enabled`: bool
- Dismissal stored in `localStorage` + tracked to `install_events` table.

## Phase 3 — Update detection prompt

- Listen for `registration.waiting` from `virtual:pwa-register`.
- `<UpdateAvailableBanner/>` — top banner, "New ILWIR Sports experience available" + Update Now / Later.
- Update Now → `skipWaiting` → reload.
- Static fade-in only.

## Phase 4 — Icon Management Center (admin)

**Goal:** upload one master icon (≥512×512 PNG), auto-generate everything.

- `/admin/branding` route under existing admin layout.
- Upload to private `branding` bucket, signed-URL flow (reuse existing storage helpers).
- Server function `generateIconSet` (TanStack server fn) — uses `@resvg/resvg-js` or `sharp-wasm` (Worker-compatible) to render sizes:
  - PWA: 192, 256, 384, 512 (regular + maskable)
  - iOS: 120, 152, 167, 180
  - Android: 48, 72, 96, 144, 192 + adaptive (foreground/background layers)
  - Favicons: 16, 32, 48 + `favicon.ico`
  - Apple touch: 180
  - Social: 1200×630 OG card with logo + tagline
  - Splash: iOS portrait sizes
- Generated set written to `branding` bucket, versioned by hash.
- `manifest.webmanifest` served by a TanStack server route that reads the active icon set version from DB.
- `<link>` tags in `__root.tsx` `head()` point to the active versioned URLs.

## Phase 5 — Branding preview surfaces

Live mockup cards in admin: Android home screen, iPhone home screen, splash, install prompt, browser tab, PWA install banner, store preview. Pure CSS frames, render the active icon inside each.

## Phase 6 — Splash screen manager

- Admin config: logo, background color, tagline, welcome message. **No** "glow intensity" / "animation speed" knobs — motion stays static per project policy.
- Default copy: "ILWIR SPORTS — NO EGO. JUST ILWIR."
- Splash component renders once per session, fades out (one-shot, reduced-motion gated).

## Phase 7 — Install analytics

- `install_events` table: type (prompt_shown, dismissed, accepted, installed, update_shown, update_accepted), platform, user_id, ts.
- Captured client-side via server fn `logInstallEvent`.
- `/admin/installs` dashboard: total installs, by platform, conversion rate, prompt views/dismissals, update acceptance, returning users. Recharts cards in existing admin style.

## Phase 8 — Push notification center

- Web Push via VAPID. Store subscriptions in `push_subscriptions` (user_id, endpoint, keys).
- Admin `/admin/notifications`:
  - Compose (title, body, url, icon)
  - Audience: all / by role / by club / by team
  - Schedule (one-off, uses `pg_cron` + server route under `/api/public/hooks/dispatch-push`)
  - Stats: sent / delivered / opened / clicked
- Service worker handles `push` + `notificationclick`.

---

## Data model (Phase 1–8)

```
pwa_install_config (singleton)
  trigger_mode, delay_seconds, pageview_threshold,
  platform_filter, aggressive_mode, enabled

branding_assets
  id, version_hash, master_icon_path, generated_paths jsonb,
  splash_config jsonb, active bool, created_at

install_events
  id, event_type, platform, user_id, metadata jsonb, created_at

push_subscriptions
  id, user_id, endpoint, p256dh, auth, user_agent, created_at

push_campaigns
  id, title, body, url, audience jsonb, scheduled_at,
  sent_at, sent_count, opened_count, clicked_count
```

All tables get GRANTs + RLS (admin-only writes via `has_role`, service_role for cron).

## Motion policy reconciliation

Brief asks for "emerald energy ring", "gold light sweep", "shield pulse", "glow intensity". Project memory forbids looping animations. **All such effects will be replaced with one-shot, reduced-motion-gated transitions** (sheet slide-in, fade, scale-tap). The premium feel comes from typography, spacing, color depth, and crisp transitions — not ambient motion.

## Delivery order

I'll ship Phase 1 + 2 + 3 in the first implementation pass (the install/update experience users actually see), then Phase 4 + 5 (icon system + previews), then 6, 7, 8.

Approve to start with Phase 1–3, or tell me to reorder.
