# ILWIR SPORTS - AI AGENT CONTEXT & RULES

> **The permanent AI brain & context file for ILWIR SPORTS.**
> Read this file BEFORE writing, editing, or refactoring any code.
> **Tagline:** *"No Ego. Just ILWIR."*

---

## 0. PRIME DIRECTIVE (READ FIRST — NON-NEGOTIABLE)
You are building a **real, production-grade sports super-app**. Every line of code you ship must behave like Strava, Nike Run Club, Discord, Airbnb, or Instagram would in the same situation.

### Absolute "NEVER ship" list
- ❌ Dead clicks (buttons with no handler)
- ❌ Fake buttons (visual-only, no behavior)
- ❌ Disconnected routes (links that 404 or render blank)
- ❌ Fake loading states (spinners that never resolve)
- ❌ Unfinished flows (modal opens → nothing happens)
- ❌ Placeholder interactions (`onClick={() => alert("TODO")}`)
- ❌ Broken tabs (bottom-nav item that doesn't switch)
- ❌ Frozen navigation (route locks, hung promises after login)
- ❌ Disconnected APIs (UI updates without a real DB/RPC call)
- ❌ Exposed UUIDs / preview hostnames / `?id=` query share links

### Absolute "ALWAYS ship" list
Every **click · button · route · modal · form · tab · map interaction · notification · session interaction · profile interaction** must:
1. Have a real handler bound to real state or a real server function.
2. Have skeleton → success → error → retry states.
3. Clean up its listeners, subscriptions, geolocation watchers, and realtime channels.
4. Work on iOS Safari, Android Chrome, and inside the Capacitor native shell.
5. Survive: weak networks, repeated tapping, login/logout, background→foreground, deep-link cold start.

---

## 1. APP IDENTITY
- **Brand**: ILWIR SPORTS
- **Tagline**: "No Ego. Just ILWIR."
- **Company**: KILANY (M) SDN BHD
- **Sponsors**: Little Egypt Shop · MySportsActivitiesClub
- **App feel**: premium · sporty · energetic · luxury · stable · responsive · world-class

---

## 2. PRODUCT PHILOSOPHY
1. **Premium sporty identity.** AMOLED blacks, emerald glow, gold accents, display typography. Never generic SaaS purple.
2. **Luxury simplicity.** Every screen does one thing beautifully. No clutter, no five-CTA hero, no nested tabs-in-tabs.
3. **Stability first.** A boring screen that works > a stunning screen that flickers. Polish is the last 10%, not the first.
4. **Anti-clutter.** If a feature isn't ready, gate it via `feature-flags` — do not ship a half-built tab.
5. **Mainstream-app behavior.** Users expect Instagram-class gestures, Strava-class realtime, Airbnb-class trust signals. Match that bar or don't ship.
6. **No Ego.** No watermarks of the agent, no "built with X" badges, no debug overlays in production.

---

## 3. TECH STACK (CANONICAL — DO NOT SWAP)
### Frontend
- **TanStack Start v1** (React 19, file-based routing under `src/routes/`)
- **Vite 7** build
- **Tailwind v4** via `src/styles.css` (OKLCH tokens, no `tailwind.config.js`)
- **Framer Motion** for all animation
- **TanStack Query** for server state (2-min stale / 30-min gc, no refetch-on-mount)
- **shadcn/ui** primitives, restyled via design tokens

### Backend (Lovable Cloud / Supabase)
- **Supabase** Postgres + Auth + Realtime + Storage
- **TanStack `createServerFn`** for all internal server logic
- **Server routes** under `src/routes/api/public/*` for webhooks, cron, OG images
- **Zod** validation on every server input
- **RLS-first** — never trust the client; always write a policy

### Mobile / Native
- **Capacitor 8** wrapper for iOS + Android

---

## 4. WHEN IN DOUBT — DECISION TREE
1. **Is it a UI tweak?** → Edit components, keep logic intact, no DB changes.
2. **Is it new data?** → Migration FIRST (with RLS), then server function, then UI.
3. **Is it a share/deep-link surface?** → Use `src/lib/routes.ts` builders. Add an OG route under `api/public/og.*`.
4. **Is it a webhook / cron?** → `src/routes/api/public/…` + HMAC verify + Zod + idempotency key.
5. **Is it mobile-only behavior?** → Add to `native-bridge.ts`, feature-flag it, keep web fallback working.
6. **Not sure it'll be stable?** → Hide behind a `feature-flag` and ship the flag OFF.

The app must always feel: **premium · stable · sporty · responsive · production-ready.**
