# T053 — Right-to-left audit at 375px (FR-036)

Measured 2026-10-30 in Chrome via the DevTools protocol, device emulation
**375 × 812 × 3, mobile + touch**, locale forced to Arabic
(`document.cookie = ilwir_locale=ar`, `localStorage["ilwir.locale"]`), dev server
`vite dev` on `http://localhost:8080`.

A plain `resize_page(375, …)` was **not** enough — the browser window enforces a
500px minimum and `clientWidth` stayed 500. The numbers below come from
`emulate({viewport: "375x812x3,mobile,touch"})`, where `documentElement.clientWidth`
is genuinely 375.

## Method

Per route: `document.documentElement.dir`, `lang`,
`scrollWidth` vs `clientWidth` on `documentElement`, plus any descendant whose
`scrollWidth − clientWidth > 2` and whose `overflow-x` is not
`hidden`/`auto`/`scroll` (i.e. a box that actually leaks rather than clips).

## Results

| Route | dir | lang | clientWidth | scrollWidth | `scrollWidth > clientWidth` | Leaking boxes |
|---|---|---|---|---|---|---|
| `/` | rtl | ar | 375 | 375 | **no** | none |
| `/deen` | rtl | ar | 375 | 375 | **no** | none |
| `/sessions` | rtl | ar | 375 | 375 | **no** | none |
| `/clubs` | rtl | ar | 375 | 375 | **no** | none |
| `/store` | rtl | ar | 375 | 375 | **no** | none |
| `/chats` | rtl | ar | 375 | 375 | **no** | none — **but see the redirect gap** |
| `/profile` | rtl | ar | 375 | 375 | **no** | none — **but see the redirect gap** |

`dir="rtl"` and `lang="ar"` are set on `<html>` on every route measured, so the
document direction is not being lost on navigation.

## Reading order — mirrored correctly

On `/`, the bottom navigation lays out right-to-left. Measured `getBoundingClientRect().x`
of the six nav targets:

| Item | x (px) |
|---|---|
| Home | 321 |
| Sessions | 268 |
| Chats | 215 |
| Clubs | 163 |
| Deen | 110 |
| Store | 57 |

The first item sits at the **right** edge and the last at the **left**, which is
the correct RTL reading order. In LTR the same markup puts Home at the left. This
is a real mirror, not a `direction: rtl` that leaves flex order unchanged.

## Focus order

On `/` the first eight tab stops are: brand link ("No Ego. Just ILWIR."), "Toggle
Barakah mode", "Notifications", "Discover sessions", "Browse clubs", "The Store",
"Sports guides", "About". DOM order matches visual order — the skip target and the
header controls come before the content, and nothing is reachable only by a
reverse tab.

## Findings

### 1. `/chats` and `/profile` are auth-gated — their RTL layout is NOT measured

Both redirect to `/login` when signed out (confirmed: `location.pathname` becomes
`/login`). The 375px figures above are the **login page**, not the chat list or
the profile. Measuring those two needs an authenticated session, which this
environment does not have. **This is a real gap, not a pass.**

### 2. `/login` renders English under `dir="rtl"`

With `lang="ar"` and `dir="rtl"`, the login page shows:

```
Welcome back.
Sign in to continue your journey.
SIGN IN   SIGN UP   FORGOT PASSWORD?
OR   CONTINUE WITH GOOGLE   CONTINUE WITH APPLE
JOIN ILWIR SPORTS
```

`document.title` is `Sign in — ILWIR Sports`. The direction flips but the copy
does not translate, so an Arabic reader gets mirrored layout around English text.
This is an i18n defect on the auth surface, not a layout defect. It is outside the
seven tabs, so it is recorded here rather than fixed.

### 3. Navigation accessible names remain English

The six nav items report `aria-label`/text of `Home`, `Sessions`, `Chats`,
`Clubs`, `Deen`, `Store` while `lang="ar"`. That belongs to T051's accessible-name
half; recorded here because it surfaced during this audit.

### 4. Small contained overflows (not document overflow)

Four header controls measure 4–13px wider than their box on every tab
(`sw 88 / cw 84`, `sw 37 / cw 30`, `sw 40 / cw 36`, `sw 39 / cw 34`). They are
icon buttons and a small cluster inside a `min-w-0` flex row. None pushes the
document wider, so there is no horizontal scrollbar; the risk is clipped glyphs at
larger text sizes, which this pass did not test.

## Status

**PARTIAL.** Five of seven routes are measured and clean; two are auth-gated and
their layout is unmeasured. T053 stays open.
