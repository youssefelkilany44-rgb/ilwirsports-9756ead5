# US6 rendered acceptance (T045) — PARTIAL

Worktree `w-ms-1028` @ `a19798752`, 2026-10-30. Real browser, real dev server, real data.
This file records what was actually rendered and what was not. No deployed claim is made.

## Environment actually used

| Item | Value |
|---|---|
| Server | `npm run dev` → `vite dev` on `http://localhost:8080` (worktree, not the parent) |
| Browser | Chrome headless through the `chrome-devtools` MCP server (`--headless=true --isolated=true`) |
| Viewport | `375x812x3,mobile,touch` — verified in-page: `innerWidth 375`, `innerHeight 812`, `devicePixelRatio 3` |
| Reduced motion | `emulate prefersReducedMotion: "reduce"` — verified in-page: `matchMedia('(prefers-reduced-motion: reduce)').matches === true` |
| Colour scheme | light |
| Data | the configured Supabase project, **read-only**, through the app's own loaders |

## Rendered routes

Overflow is measured as `document.documentElement.scrollWidth` versus `clientWidth`, then per
element (`getBoundingClientRect().right > clientWidth`) with the dev-only error console excluded.

| Route | Title | `h1` | scrollW / clientW | Product overflow | State |
|---|---|---|---|---|---|
| `/` | ILWIR Sports — Malaysia's Muslim Sports Community App | Your sports ecosystem for prayer-aware sessions, brotherhood, and venues. | 375 / 375 | 0 | content, `scrollHeight 1804` |
| `/discover` | Discover — ILWIR SPORTS | Real sports, real people, real places. | 375 / 375 | not measured | content, `scrollHeight 3665` |
| `/sessions` | Sports sessions near you — ILWIR | — | 375 / 375 | 0 | content, "1 session shown", real card "Sunday Kickabout" |
| `/sessions/f1074ae5-…` | Session — ILWIR | Sunday Kickabout | 375 / 375 | **0** | **populated, then route boundary** (see below) |
| `/sessions/f1074ae5-…/recap` | Session Recap — ILWIR | — | 375 / 375 | 0 | global "Something went wrong" boundary |
| `/profile` → `/login?redirect=%2Fprofile` | Identity — ILWIR | — | 375 / 375 | 0 (one decorative `w-[140vw]` glow, parent clips it) | **restricted** — "Sign in to see your identity" |
| `/store` | Official Store \| ILWIR SPORTS | Official Store | 375 / 375 | not measured | content, rewards strip + category tabs |
| `/blog` | Blog — Sports in Malaysia \| ILWIR | Sports in Malaysia, played better. | 375 / 375 | not measured | content, 16 real article links |

Populated session detail read out of the live DOM before the boundary replaced it:

```
Sunday Kickabout · FOOTBALL · OPEN · OUTDOOR · MYR 6.00 · 11V11 · ALL LEVELS · MEN ONLY
PUBLIC · ANYONE CAN DISCOVER · HOSTED BY YUSUF · 2 / 14 joined · 12 SPOTS LEFT
Arena Sukan Kuala Lumpur · Sat, 7 Nov 11:12 pm → Sun, 8 Nov 12:42 am MYT
```

No element in the product UI exceeded 375px while that render was on screen. The 83 elements that
did exceed the viewport were all descendants of the dev-only `Backend errors` overlay
(`fixed bottom-24 right-3 z-[9999]`), which is not part of the product.

## What blocked the populated journey

The session detail and recap routes call server functions that construct `supabaseAdmin`, and this
worktree's `.env` contains **no `SUPABASE_SERVICE_ROLE_KEY`** (only the publishable key and URL):

```
[Supabase] Missing Supabase environment variable(s): SUPABASE_SERVICE_ROLE_KEY.
Connect Supabase in Lovable Cloud.
[session-detail] boundary caught Missing Supabase environment variable(s): SUPABASE_SERVICE_ROLE_KEY.
```

Consequence: `/sessions/<id>` paints the populated SSR shell, then the route boundary replaces the
whole page with "We couldn't load this session"; `/sessions/<id>/recap` never paints content at all.
This is an environment gap, not a defect in the US6 changes — but it means the populated recap
journey cannot be certified from this machine.

`git status` confirms `.env` is untracked and unchanged by this work; no key was invented or copied.

## Other defects observed while rendering (recorded, not repaired)

| # | Observation | Where | Severity |
|---|---|---|---|
| R1 | A missing **server** env var escalates to a full-page route boundary instead of a degraded page | `[session-detail]` boundary handler | release-blocking in any environment missing the key |
| R2 | Signed-out visitors on a public session page trigger authenticated calls: `session_match_state` returns `401 / 42501` (hint: `GRANT SELECT … TO anon`) and `getVenuePrayerContext` returns `401 UNAUTHENTICATED` | `ArenaLiveStrip.tsx:42` (error swallowed, strip renders nothing), `rsvp.functions.ts:338` (`requireSupabaseAuth`) | the strip degrades silently; the prayer call's rendered fallback could not be checked because R1 killed the page |
| R3 | The dev error console prints raw `%o %s %s` format specifiers into the message | dev-only `BackendErrors` overlay | cosmetic, dev-only |

## What the rendered run does prove

- 375×812×3 with reduced motion is a real, measurable target in this app, and the public routes
  measured (`/`, `/sessions`, `/store`, `/blog`, `/profile`, session detail) do not scroll
  horizontally.
- The restricted state for `/profile` is a real sign-in gate with explanatory copy, not a blank page.
- The recap route no longer renders "Turn into article" anywhere in the DOM.
- Failure states are legible and centred at 375px ("We couldn't load this session",
  "Something went wrong" with Try again / Go home).

## What it does not prove

- A populated recap with reviews, write-up and story — the recap loader never completed.
- Any of the five `RecapStoryLink` states with real data (they remain component-DOM-proven only).
- Story-link tap on a deployed build.
- Prayer times / nearest mosque with real coordinates (the call 401s for a signed-out visitor).
- Device compass live mode (no device).
- Any deployed-build claim: nothing was pushed or deployed.

## Screenshots

Two viewport screenshots were captured and inspected inline: the session-detail failure state and
the recap "Something went wrong" state. File output was denied by the chrome-devtools MCP
workspace-root policy (`path … is not within any of the configured workspace roots`), so no image
file is committed. No populated screenshot exists — the populated frame was replaced before a
capture could be taken, and the DOM read above is the record of it.

## Verdict

**T045 stays unchecked.** The rendered sweep and the 375px measurements are real, but the populated
journey the task requires cannot run until `SUPABASE_SERVICE_ROLE_KEY` is present (blocker #11) and
a session with reviews plus a story exists.
